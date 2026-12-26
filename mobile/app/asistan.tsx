import { ComponentRef, useRef, useState } from 'react'
import {
  Pressable, ScrollView, Text, TextInput, View,
} from 'react-native'
import { Feather } from '@expo/vector-icons'
import { useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import {
  PendingAction, actionDone, newActionKey, typedDecision, useExecuteAction,
} from '../src/api/assistant-action'
import { ChatMessage, useAssistant } from '../src/api/discover'
import { useReportAnswer } from '../src/api/report'
import { Button, Notice, Pill, KeyboardSafe } from '../src/ui/components'
import { makeStyles, useTheme } from '../src/ui/ThemeProvider'
import { BORDER, contentWidth, fonts, radius, space } from '../src/ui/theme'

const OPENERS = [
  'Kitaplığımda ne var?',
  'Bu ay kaç sayfa okudum?',
  'Yarım bıraktıklarımdan hangisine döneyim?',
]

/** Play Store, yapay zekâ yanıtlarının uygulama içinden bildirilebilmesini istiyor. */
function ReportButton({ question, answer, sessionId }: { question: string; answer: string; sessionId: string | null }) {
  const styles = useStyles()
  const theme = useTheme()
  const report = useReportAnswer()
  const [asking, setAsking] = useState(false)

  if (report.isSuccess) {
    return <Text style={styles.reportText} accessibilityRole="alert">Teşekkürler, yanıt bize ulaştı.</Text>
  }
  if (!asking) {
    return (
      <Pressable accessibilityRole="button" accessibilityLabel="Bu yanıtı bildir"
        onPress={() => setAsking(true)} style={styles.reportAction}>
        <Feather name="flag" size={14} color={theme.ink2} />
        <Text style={styles.reportText}>Bildir</Text>
      </Pressable>
    )
  }
  return (
    <View>
      <Text style={styles.reportText}>
        {report.isError ? report.error.message : 'Bu yanıt ve sorun, incelemek üzere bize gönderilsin mi?'}
      </Text>
      <View style={styles.reportRow}>
        <Pressable accessibilityRole="button" disabled={report.isPending} style={styles.reportAction}
          onPress={() => report.mutate({ question, answer, sessionId })}>
          <Text style={styles.reportStrong}>{report.isPending ? 'Gönderiliyor…' : report.isError ? 'Tekrar dene' : 'Gönder'}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" disabled={report.isPending} style={styles.reportAction}
          onPress={() => { report.reset(); setAsking(false) }}>
          <Text style={styles.reportText}>Vazgeç</Text>
        </Pressable>
      </View>
    </View>
  )
}

function Bubble({ message }: { message: ChatMessage }) {
  const styles = useStyles()
  const mine = message.role === 'user'
  return (
    <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
      <Text style={[styles.bubbleText, mine && styles.bubbleTextMine]}>{message.content}</Text>
    </View>
  )
}

/** Kitap asistanı: kitaplık soruları, okuma istatistikleri ve öneriler. */
export default function AsistanScreen() {
  const styles = useStyles()
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const assistant = useAssistant()
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState('')
  const [suggestions, setSuggestions] = useState<string[]>(OPENERS)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<PendingAction | null>(null)
  const execute = useExecuteAction()
  const busy = assistant.isPending || execute.isPending
  const sessionId = useRef<string | null>(null)
  const list = useRef<ComponentRef<typeof ScrollView>>(null)

  /** Kararı ve sonucunu konuşmaya yazar, bekleyen işlemi kapatır. */
  const settle = (decision: string, answer: string) => {
    setMessages((current) => [
      ...current, { role: 'user', content: decision }, { role: 'assistant', content: answer },
    ])
    setPending(null)
  }

  const confirm = () => {
    if (!pending || execute.isPending) return
    setError(null)
    execute.mutate(pending, {
      onSuccess: () => settle('Onayla', actionDone(pending.action)),
      onError: (caught) => setError(caught instanceof Error ? caught.message : 'İşlem yapılamadı.'),
    })
  }

  const cancel = () => {
    setError(null)
    settle('Vazgeç', 'Tamam, hiçbir şeyi değiştirmedim.')
  }

  const send = (text: string) => {
    const message = text.trim()
    if (message.length < 2 || busy) return
    const decision = pending ? typedDecision(message) : null
    if (decision) {
      setDraft('')
      return decision === 'confirm' ? confirm() : cancel()
    }
    setPending(null)
    setError(null)
    setDraft('')
    const history = [...messages, { role: 'user' as const, content: message }]
    setMessages(history)
    setSuggestions([])
    assistant.mutate(
      { message, history: messages, sessionId: sessionId.current },
      {
        onSuccess: (reply) => {
          sessionId.current = reply.session_id ?? sessionId.current
          setMessages([...history, { role: 'assistant', content: reply.answer }])
          const action = reply.pending_action
          setPending(action ? { action, key: newActionKey() } : null)
          setSuggestions(action ? [] : reply.suggestions ?? [])
        },
        onError: (caught) => setError(caught instanceof Error ? caught.message : 'Asistana ulaşılamadı.'),
      },
    )
  }

  return (
    <KeyboardSafe>
      <View style={[styles.header, { paddingTop: insets.top + space[2] }]}>
        <View style={styles.headerContent}>
        <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.back}>
          <Feather name="chevron-left" size={20} color={theme.accentSoftInk} />
          <Text style={styles.backLabel}>Geri</Text>
        </Pressable>
        <Text style={styles.title}>Kitap asistanı</Text>
        </View>
      </View>

      <ScrollView
        ref={list}
        style={styles.flex}
        contentContainerStyle={styles.thread}
        onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
        keyboardShouldPersistTaps="handled"
      >
        {messages.length === 0 ? (
          <View style={styles.intro}>
            <Text style={styles.introTitle}>Ne sormak istersin?</Text>
            <Text style={styles.introText}>
              Kitaplığını, okuma istatistiklerini ve önerileri sorabilirsin. Kendi eklediğin
              kitapları da bilir.
            </Text>
          </View>
        ) : null}

        {messages.map((message, index) => (
          <View key={index} style={styles.message}>
            <Bubble message={message} />
            {message.role === 'assistant' ? (
              <ReportButton question={messages[index - 1]?.content ?? ''} answer={message.content}
                sessionId={sessionId.current} />
            ) : null}
          </View>
        ))}

        {assistant.isPending ? (
          <View style={[styles.bubble, styles.theirs]}>
            <Text style={styles.bubbleText}>Düşünüyor…</Text>
          </View>
        ) : null}

        {pending ? (
          <View style={styles.actionRow}>
            <View style={styles.actionButton}>
              <Button label="Onayla" onPress={confirm} loading={execute.isPending} />
            </View>
            <View style={styles.actionButton}>
              <Button label="Vazgeç" variant="secondary" onPress={cancel} disabled={execute.isPending} />
            </View>
          </View>
        ) : null}

        {error ? <Notice message={error} /> : null}

        {suggestions.length > 0 && !assistant.isPending ? (
          <View style={styles.suggestions}>
            {suggestions.slice(0, 4).map((item) => (
              <Pressable key={item} accessibilityRole="button" onPress={() => send(item)}>
                <Pill label={item} />
              </Pressable>
            ))}
          </View>
        ) : null}
      </ScrollView>

      <View style={[styles.composerBar, { paddingBottom: insets.bottom + space[2] }]}>
        <View style={styles.composer}>
        <TextInput
          style={styles.input}
          value={draft}
          onChangeText={setDraft}
          placeholder="Bir şey sor…"
          placeholderTextColor={theme.ink3}
          accessibilityLabel="Asistana mesaj"
          onSubmitEditing={() => send(draft)}
          returnKeyType="send"
          maxLength={1000}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Gönder"
          onPress={() => send(draft)}
          disabled={busy || draft.trim().length < 2}
          style={[styles.sendButton, (busy || draft.trim().length < 2) && styles.sendDisabled]}
        >
          <Feather name="send" size={18} color={theme.accentInk} />
        </Pressable>
        </View>
      </View>
    </KeyboardSafe>
  )
}

const useStyles = makeStyles((theme) => ({
  flex: { flex: 1, backgroundColor: theme.bg },
  header: {
    paddingBottom: space[2],
    backgroundColor: theme.surface, borderBottomWidth: BORDER, borderBottomColor: theme.lineStrong,
  },
  back: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  backLabel: { fontFamily: fonts.bodyBold, fontSize: 15, color: theme.accentSoftInk },
  title: { fontFamily: fonts.displayExtra, fontSize: 24, color: theme.ink },
  headerContent: { ...contentWidth, paddingHorizontal: space[4], gap: space[1] },
  thread: { ...contentWidth, padding: space[4], gap: space[3] },
  intro: { gap: space[2], paddingVertical: space[4] },
  introTitle: { fontFamily: fonts.display, fontSize: 20, color: theme.ink },
  introText: { fontFamily: fonts.body, fontSize: 15, color: theme.ink2, lineHeight: 21 },
  bubble: {
    maxWidth: '88%', borderRadius: radius.m, borderWidth: BORDER, borderColor: theme.lineStrong,
    paddingHorizontal: space[3], paddingVertical: space[3],
  },
  mine: { alignSelf: 'flex-end', backgroundColor: theme.accent },
  theirs: { alignSelf: 'flex-start', backgroundColor: theme.surface },
  bubbleText: { fontFamily: fonts.body, fontSize: 15, color: theme.ink, lineHeight: 21 },
  bubbleTextMine: { color: theme.accentInk },
  message: { gap: space[1] },
  actionRow: { flexDirection: 'row', gap: space[3] },
  actionButton: { flex: 1 },
  reportRow: { flexDirection: 'row', gap: space[4] },
  reportAction: { flexDirection: 'row', alignItems: 'center', gap: space[1], minHeight: 44, alignSelf: 'flex-start' },
  reportText: { fontFamily: fonts.bodyMedium, fontSize: 13, color: theme.ink2 },
  reportStrong: { fontFamily: fonts.bodyBold, fontSize: 13, color: theme.accentSoftInk },
  suggestions: { gap: space[2], alignItems: 'flex-start' },
  composer: { ...contentWidth, flexDirection: 'row', alignItems: 'center', gap: space[2], paddingHorizontal: space[4] },
  composerBar: {
    paddingTop: space[2],
    backgroundColor: theme.surface, borderTopWidth: BORDER, borderTopColor: theme.lineStrong,
  },
  input: {
    flex: 1, minHeight: 48, borderRadius: radius.s, borderWidth: BORDER, borderColor: theme.lineStrong,
    paddingHorizontal: space[3], fontFamily: fonts.body, fontSize: 16, color: theme.ink,
    backgroundColor: theme.bg,
  },
  sendButton: {
    width: 48, height: 48, borderRadius: radius.s, borderWidth: BORDER, borderColor: theme.lineStrong,
    backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center',
  },
  sendDisabled: { opacity: 0.5 },
}))
