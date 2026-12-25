import { useEffect, useMemo, useRef, useState } from 'react'
import { AppState, Image, Pressable, ScrollView, Text, View } from 'react-native'
import { Feather } from '@expo/vector-icons'
import * as Haptics from 'expo-haptics'
import { useKeepAwake } from 'expo-keep-awake'
import { booksOnShelf, useBootstrap } from '../../src/api/library'
import { useFinishSession } from '../../src/api/reading'
import type { LibraryBook } from '../../src/api/types'
import {
  Button, Card, Cover, Empty, Field, Heading, LoadError, Loading, Notice, Pill, KeyboardSafe,
} from '../../src/ui/components'
import {
  Timer, createTimer, elapsed, finish, formatClock, hasStarted, isRunning,
  pause, remaining, reset, setMode, start, tick,
} from '../../src/features/focus/timer'
import { DailyGoal } from '../../src/features/focus/DailyGoal'
import { KINDS, KIND_LABEL, Kind, TOPIC_MAX, record } from '../../src/features/focus/log'
import { useFocusLog } from '../../src/features/focus/useFocusLog'
import { FullScreenTimer } from '../../src/features/focus/FullScreenTimer'
import { SCENES, Scene } from '../../src/features/focus/scenes'
import { useScene } from '../../src/features/focus/useScene'
import { makeStyles, useTheme } from '../../src/ui/ThemeProvider'
import { BORDER, contentWidth, fonts, radius, space } from '../../src/ui/theme'

const SCENE_WIDTH = 84

const TOPIC_QUESTION: Record<Exclude<Kind, 'reading'>, string> = {
  study: 'Ne çalışıyorsun?', project: 'Hangi proje?', other: 'Ne yapıyorsun?',
}

/** Okuma dışındaki seansların konusu; yazmak zorunlu değil, son konular tek dokunuşla seçilir. */
function TopicPicker({ kind, topic, recent, onChange }: {
  kind: Exclude<Kind, 'reading'>
  topic: string
  recent: string[]
  onChange: (topic: string) => void
}) {
  const styles = useStyles()
  return (
    <View style={styles.topic}>
      <Field label={TOPIC_QUESTION[kind]} value={topic} onChangeText={onChange} maxLength={TOPIC_MAX}
        placeholder="İsteğe bağlı" />
      {recent.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
          style={styles.pickerScroll} contentContainerStyle={styles.recent}>
          {recent.map((item) => (
            <Pressable key={item} accessibilityRole="radio" accessibilityState={{ selected: item === topic }}
              onPress={() => onChange(item)}>
              <Pill label={item} tone={item === topic ? 'active' : 'plain'} />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </View>
  )
}

function BookPicker({ books, selected, onSelect }: {
  books: LibraryBook[]
  selected: LibraryBook | undefined
  onSelect: (book: LibraryBook) => void
}) {
  const styles = useStyles()
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}
      style={styles.pickerScroll} contentContainerStyle={styles.picker}>
      {books.map((book) => {
        const active = book.id === selected?.id
        return (
          <Pressable
            key={book.id}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            accessibilityLabel={book.title}
            onPress={() => onSelect(book)}
            style={[styles.pickerItem, active && styles.pickerItemActive]}
          >
            <Cover title={book.title} url={book.cover_url} isbn={book.isbn} size="s" />
            <Text style={styles.pickerTitle} numberOfLines={2}>{book.title}</Text>
          </Pressable>
        )
      })}
    </ScrollView>
  )
}

function ScenePicker({ selected, onSelect }: { selected: Scene; onSelect: (id: string) => void }) {
  const styles = useStyles()
  // Liste, seçili ortam görünür hâlde açılır; sonraki seçimlerde yerinden oynamaz.
  const [offset] = useState(() => ({ x: Math.max(0, SCENES.indexOf(selected) - 1) * (SCENE_WIDTH + space[2]), y: 0 }))
  return (
    <View style={styles.sceneSection}>
      <Text style={styles.cardTitle}>Ortam</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentOffset={offset}
        style={styles.pickerScroll} contentContainerStyle={styles.picker}>
        {SCENES.map((scene) => {
          const active = scene.id === selected.id
          return (
            <Pressable key={scene.id} accessibilityRole="radio" accessibilityState={{ selected: active }}
              accessibilityLabel={scene.label} onPress={() => onSelect(scene.id)} style={styles.scene}>
              <View style={[styles.sceneThumb, active && styles.sceneThumbActive]}>
                {scene.image ? <Image source={scene.image} style={styles.sceneImage} /> : null}
              </View>
              <Text style={[styles.sceneLabel, active && styles.sceneLabelActive]} numberOfLines={2}>{scene.label}</Text>
            </Pressable>
          )
        })}
      </ScrollView>
    </View>
  )
}

export default function OdakScreen() {
  const styles = useStyles()
  const theme = useTheme()
  const bootstrap = useBootstrap()
  const save = useFinishSession()
  const [timer, setTimer] = useState<Timer>(() => createTimer())
  const [bookId, setBookId] = useState<string | null>(null)
  const [kind, setKind] = useState<Kind>('reading')
  const [topic, setTopic] = useState('')
  const { log, update: updateLog } = useFocusLog(bootstrap.data?.user.id)
  const [now, setNow] = useState(() => Date.now())
  const [finishing, setFinishing] = useState<{ minutes: number } | null>(null)
  const [endPage, setEndPage] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [fullScreen, setFullScreen] = useState(false)
  const phase = useRef(timer.phase)

  useKeepAwake()

  // Molada ses susar; böylece mola ekrana bakmadan da anlaşılır.
  const { scene, ready: sceneReady, selectScene, soundOn, toggleSound } = useScene(isRunning(timer) && timer.phase !== 'break')

  const books = booksOnShelf(bootstrap.data, 'reading')
  const book = useMemo(
    () => books.find((item) => item.id === bookId) ?? books[0],
    [books, bookId],
  )

  // Saniyede bir yeniden çizilir; süre her zaman zaman damgasından hesaplanır.
  useEffect(() => {
    if (!isRunning(timer)) return
    const id = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(id)
  }, [timer])

  // Uygulama arka plandan dönünce sayaç bir anda doğru yere gelir.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setNow(Date.now())
    })
    return () => subscription.remove()
  }, [])

  useEffect(() => {
    setTimer((current) => tick(current, now))
  }, [now])

  // Evre değiştiğinde (okuma → mola) kısa bir titreşimle haber verilir.
  useEffect(() => {
    if (phase.current !== timer.phase) {
      phase.current = timer.phase
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    }
  }, [timer.phase])

  if (bootstrap.isPending) return <Loading label="Kitapların geliyor…" />

  if (!bootstrap.data) {
    return (
      <LoadError message={bootstrap.error?.message ?? 'Kitapların alınamadı.'} busy={bootstrap.isFetching}
        onRetry={() => void bootstrap.refetch()} />
    )
  }

  const reading = kind === 'reading'
  const subject = reading ? book?.title : topic.trim() || KIND_LABEL[kind]
  const phaseLabel = timer.phase === 'break' ? 'Mola' : reading ? 'Okuma' : 'Çalışma'
  const running = isRunning(timer)
  const started = hasStarted(timer)
  const onBreak = timer.phase === 'break'
  const display = timer.mode === 'pomodoro' ? remaining(timer, now) : elapsed(timer, now)

  const toggleTimer = () => {
    const at = Date.now()
    setDone(null)
    setNow(at)
    setTimer(running ? pause(timer, at) : start(timer, at))
  }

  /** Süre telefondaki günlüğe yazılır; depo yazılamazsa kişiye söylenir. */
  const logMinutes = (minutes: number) => {
    updateLog((current) => record(current, kind, minutes, topic, new Date()))
      .catch(() => setError('Süre telefona kaydedilemedi.'))
  }

  const finishSession = () => {
    const { minutes } = finish(timer, now)
    if (minutes < 1) return setError(`Kaydetmek için en az bir dakika ${reading ? 'okumalısın' : 'çalışmalısın'}.`)
    if (!reading) {
      setError(null)
      logMinutes(minutes)
      setDone(`${subject}: ${minutes} dakika kaydedildi.`)
      setTimer(reset(timer))
      return
    }
    if (!book) return setError('Önce bir kitap seç.')
    setError(null)
    setEndPage(String(book.current_page ?? 0))
    setFinishing({ minutes })
    setTimer(pause(timer, now))
  }

  const saveSession = () => {
    if (!book || !finishing) return
    const startPage = book.current_page ?? 0
    const end = Number.parseInt(endPage, 10)
    if (Number.isNaN(end) || end < startPage) {
      return setError(`Sayfa ${startPage} ya da daha büyük olmalı.`)
    }
    if (book.total_pages && end > book.total_pages) {
      return setError(`Bu kitap ${book.total_pages} sayfa.`)
    }
    setError(null)
    save.mutate(
      { book, startPage, endPage: end, minutes: finishing.minutes },
      {
        onSuccess: () => {
          setDone(`${finishing.minutes} dakika, ${end - startPage} sayfa kaydedildi.`)
          logMinutes(finishing.minutes)
          setFinishing(null)
          setTimer(reset(timer))
        },
        onError: (caught) => setError(caught instanceof Error ? caught.message : 'Kaydedilemedi.'),
      },
    )
  }

  return (
    <KeyboardSafe>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.page,
          { paddingTop: space[3], paddingBottom: space[6] },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <Heading title="Odak" subtitle={started ? undefined : 'Ne yapacağını seç, gerisini sayaca bırak.'} />

        {started ? null : (
          <View style={styles.modes}>
            {KINDS.map((item) => (
              <Pressable key={item} accessibilityRole="radio" accessibilityState={{ selected: item === kind }}
                onPress={() => { setError(null); setDone(null); setKind(item) }}>
                <Pill label={KIND_LABEL[item]} tone={item === kind ? 'active' : 'plain'} />
              </Pressable>
            ))}
          </View>
        )}

        {reading && books.length === 0 ? (
          <Card>
            <Empty
              title="Okuduğun bir kitap yok"
              description="Bir kitabı “okuyorum” rafına al ya da yukarıdan Ders veya Proje seç."
            />
          </Card>
        ) : (
          <>
            {started ? null : (
            <>
            {kind === 'reading'
              ? <BookPicker books={books} selected={book} onSelect={(item) => setBookId(item.id)} />
              : <TopicPicker kind={kind} topic={topic} recent={log.topics} onChange={setTopic} />}

            <DailyGoal log={log} onChange={(change) => {
              updateLog(change).catch(() => setError('Hedef telefona kaydedilemedi.'))
            }} />

            <View style={styles.modes}>
              {(['pomodoro', 'stopwatch'] as const).map((mode) => (
                <Pressable
                  key={mode}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: timer.mode === mode }}
                  onPress={() => setTimer(setMode(timer, mode))}
                >
                  <Pill
                    label={mode === 'pomodoro' ? 'Pomodoro 25/5' : 'Kronometre'}
                    tone={timer.mode === mode ? 'active' : 'plain'}
                  />
                </Pressable>
              ))}
            </View>
            </>
            )}

            <View style={[styles.clockCard, onBreak && styles.clockCardBreak]}>
              {scene.image ? (
                <View style={styles.clockBackdrop}>
                  <Image source={scene.image} style={styles.sceneImage} resizeMode="cover" accessible={false} />
                  <View style={[styles.clockBackdrop, styles.clockShade]} />
                </View>
              ) : null}
              {scene.sound ? (
                <Pressable accessibilityRole="switch" accessibilityState={{ checked: soundOn }}
                  accessibilityLabel="Ortam sesi" onPress={toggleSound} style={styles.sound}>
                  <Feather name={soundOn ? 'volume-2' : 'volume-x'} size={20} color="#FFFFFF" />
                </Pressable>
              ) : null}
              <Pressable accessibilityRole="button" accessibilityLabel="Tam ekran" onPress={() => setFullScreen(true)}
                style={styles.expand}>
                <Feather name="maximize-2" size={20} color="#FFFFFF" />
              </Pressable>
              <Text style={styles.phase}>{phaseLabel}</Text>
              <Text style={styles.clock} maxFontSizeMultiplier={1.2}>{formatClock(display)}</Text>
              <Text style={styles.clockBook} numberOfLines={1}>{subject}</Text>
              {timer.cycles > 0 ? (
                <Text style={styles.cycles}>{timer.cycles} tur tamamlandı</Text>
              ) : null}
            </View>

            <FullScreenTimer visible={fullScreen} scene={scene} clock={formatClock(display)}
              phase={phaseLabel} onBreak={onBreak} title={subject} running={running} started={started}
              soundOn={soundOn} onToggle={toggleTimer} onToggleSound={toggleSound} onClose={() => setFullScreen(false)} />

            {error ? <Notice message={error} /> : null}
            {done ? <Notice message={done} tone="info" /> : null}

            {finishing ? (
              <Card>
                <Text style={styles.cardTitle}>Nerede kaldın?</Text>
                <Text style={styles.cardText}>
                  {finishing.minutes} dakika okudun. Kaldığın sayfayı yaz, ilerlemeni kaydedeyim.
                </Text>
                <Field
                  label={book?.total_pages ? `Sayfa (toplam ${book.total_pages})` : 'Sayfa'}
                  value={endPage}
                  onChangeText={setEndPage}
                  keyboardType="number-pad"
                />
                <View style={styles.row}>
                  <View style={styles.rowItem}>
                    <Button label="Vazgeç" variant="secondary" onPress={() => setFinishing(null)} />
                  </View>
                  <View style={styles.rowItem}>
                    <Button label="Kaydet" onPress={saveSession} loading={save.isPending} />
                  </View>
                </View>
              </Card>
            ) : (
              <View style={styles.actions}>
                <Button
                  label={running ? 'Duraklat' : started ? 'Devam et' : 'Başlat'}
                  icon={<Feather name={running ? 'pause' : 'play'} size={18} color={theme.accentInk} />}
                  onPress={toggleTimer}
                />
                {started ? <Button label={reading ? 'Okumayı bitir' : 'Çalışmayı bitir'} variant="secondary" onPress={finishSession} /> : null}
                {started && !running ? (
                  <Button label="Sıfırla" variant="quiet" onPress={() => { setError(null); setTimer(reset(timer)) }} />
                ) : null}
              </View>
            )}

            {started || !sceneReady ? null : <ScenePicker selected={scene} onSelect={selectScene} />}

          </>
        )}

      </ScrollView>
    </KeyboardSafe>
  )
}

const useStyles = makeStyles((theme) => ({
  flex: { flex: 1, backgroundColor: theme.bg },
  page: { ...contentWidth, paddingHorizontal: space[4], gap: space[3] },
  pickerScroll: { flexGrow: 0, flexShrink: 0 },
  picker: { gap: space[2], paddingVertical: space[1], paddingRight: space[4] },
  pickerItem: {
    width: 104, padding: space[2], gap: space[1], alignItems: 'center',
    borderRadius: radius.s, borderWidth: BORDER, borderColor: 'transparent',
  },
  pickerItemActive: { borderColor: theme.lineStrong, backgroundColor: theme.surface },
  pickerTitle: { fontFamily: fonts.bodyMedium, fontSize: 12, color: theme.ink, textAlign: 'center' },
  topic: { gap: space[1] },
  recent: { gap: space[1], paddingRight: space[4] },
  modes: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  clockCard: {
    backgroundColor: theme.clock, borderRadius: radius.l, borderWidth: BORDER, borderColor: theme.lineStrong,
    paddingVertical: space[6], paddingHorizontal: space[4], alignItems: 'center', gap: space[1],
    overflow: 'hidden',
  },
  clockCardBreak: { backgroundColor: theme.accentStrong },
  clockBackdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  // Fotoğraf ne kadar açık olursa olsun beyaz sayaç okunur kalsın.
  clockShade: { backgroundColor: '#0B0B1099' },
  sound: {
    position: 'absolute', top: space[2], left: space[2], width: 44, height: 44,
    alignItems: 'center', justifyContent: 'center', zIndex: 1,
  },
  expand: {
    position: 'absolute', top: space[2], right: space[2], width: 44, height: 44,
    alignItems: 'center', justifyContent: 'center', zIndex: 1,
  },
  sceneSection: { gap: space[1] },
  scene: { width: SCENE_WIDTH, gap: space[1], alignItems: 'center' },
  sceneThumb: {
    width: SCENE_WIDTH, height: 60, borderRadius: radius.s, borderWidth: BORDER, borderColor: theme.lineSoft,
    backgroundColor: theme.clock, overflow: 'hidden',
  },
  sceneThumbActive: { borderColor: theme.accent, borderWidth: 3 },
  sceneImage: { width: '100%', height: '100%' },
  sceneLabel: { fontFamily: fonts.bodyMedium, fontSize: 12, color: theme.ink2, textAlign: 'center' },
  sceneLabelActive: { fontFamily: fonts.bodyBold, color: theme.ink },
  phase: { fontFamily: fonts.bodyBold, fontSize: 13, color: '#FFFFFFB0', letterSpacing: 1.2, textTransform: 'uppercase' },
  clock: { fontFamily: fonts.displayExtra, fontSize: 64, color: '#FFFFFF', letterSpacing: -2 },
  clockBook: { fontFamily: fonts.bodyMedium, fontSize: 15, color: '#FFFFFFD0' },
  cycles: { fontFamily: fonts.body, fontSize: 13, color: '#FFFFFF99' },
  actions: { gap: space[2] },
  row: { flexDirection: 'row', gap: space[2] },
  rowItem: { flex: 1 },
  cardTitle: { fontFamily: fonts.display, fontSize: 17, color: theme.ink },
  cardText: { fontFamily: fonts.body, fontSize: 14, color: theme.ink2, lineHeight: 20 },
}))
