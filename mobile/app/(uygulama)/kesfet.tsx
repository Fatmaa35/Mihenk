import { useEffect, useRef, useState } from 'react'
import { Image, Pressable, ScrollView, Text, View } from 'react-native'
import { Feather } from '@expo/vector-icons'
import { useLocalSearchParams, useRouter } from 'expo-router'
import {
  DiscoveredBook, RecommendedBook, useAddRecommendation, useRecommendations,
} from '../../src/api/discover'
import { SHELVES, booksOnShelf, useBootstrap } from '../../src/api/library'
import { plainReason } from '../../src/features/discover/reason'
import { Button, Card, Cover, Field, Heading, Notice, Pill, KeyboardSafe } from '../../src/ui/components'
import { makeStyles, useTheme } from '../../src/ui/ThemeProvider'
import { BORDER, contentWidth, fonts, radius, space } from '../../src/ui/theme'

const WISHES = [
  'Yağmurlu bir akşam için kısa ve gizemli',
  'Karakteri zamanla değişen sürükleyici bir roman',
  'Melankolik ama umut veren bir klasik',
  'Zekice diyalogları olan hafif bir şey',
]

function Match({ book, best, shelfLabel, onAdd, adding }: {
  book: RecommendedBook
  best: boolean
  shelfLabel: string | null
  onAdd: () => void
  adding: boolean
}) {
  const styles = useStyles()
  const reason = plainReason(book.reasoning)
  return (
    <Card>
      <View style={styles.matchHead}>
        <Cover title={book.book_title} />
        <View style={styles.matchText}>
          {best ? <Pill label="En yakın eşleşme" /> : null}
          <Text style={styles.matchTitle}>{book.book_title}</Text>
          <Text style={styles.matchMeta}>{book.author} · {book.genre}</Text>
        </View>
      </View>
      {reason ? <Text style={styles.reason}>{reason}</Text> : null}
      {shelfLabel ? (
        <Text style={styles.already}>Kitaplığında: {shelfLabel}</Text>
      ) : book.book_id ? (
        <Button label="Okuyacağım" variant="secondary" onPress={onAdd} loading={adding} />
      ) : null}
    </Card>
  )
}

function Discovery({ book }: { book: DiscoveredBook }) {
  const styles = useStyles()
  return (
    <Card>
      <Text style={styles.matchTitle}>{book.book_title}</Text>
      <Text style={styles.matchMeta}>{book.author} · {book.genre}</Text>
      <Text style={styles.reason}>{plainReason(book.reasoning)}</Text>
      <Text style={styles.already}>Katalogda yok; Kitaplık'taki + düğmesiyle elle ekleyebilirsin.</Text>
    </Card>
  )
}

export default function KesfetScreen() {
  const styles = useStyles()
  const theme = useTheme()
  const router = useRouter()
  const bootstrap = useBootstrap()
  const ask = useRecommendations()
  const add = useAddRecommendation()
  const [wish, setWish] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [added, setAdded] = useState<string | null>(null)

  /** Kitabın hangi rafta olduğunu gösterir; aynı kitabı iki kez eklemeyelim. */
  const shelfOf = (bookId: string | null): string | null => {
    if (!bookId) return null
    for (const shelf of SHELVES) {
      if (booksOnShelf(bootstrap.data, shelf).some((item) => item.id === bookId)) {
        return { reading: 'okuyorsun', to_read: 'okuyacaksın', read: 'okudun', abandoned: 'bıraktın' }[shelf]
      }
    }
    return null
  }

  const search = (text: string) => {
    const query = text.trim()
    if (query.length < 3) return setError('Birkaç kelimeyle ne okumak istediğini anlat.')
    setError(null)
    setAdded(null)
    setWish(query)
    ask.mutate(query, {
      onError: (caught) => setError(caught instanceof Error ? caught.message : 'Öneri alınamadı.'),
    })
  }

  // Bugün ekranındaki kutudan gelen istek; `an` aynı isteğin yeniden aranabilmesini sağlar.
  const { istek, an } = useLocalSearchParams<{ istek?: string; an?: string }>()
  const handled = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (!istek || handled.current === an) return
    handled.current = an
    search(istek)
  })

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
        <Heading title="Keşfet" subtitle="Nasıl bir şey okumak istediğini anlat, Mihenk eşleştirsin." />

        <Card>
          <Field
            label="Ne okumak istiyorsun?"
            value={wish}
            onChangeText={setWish}
            placeholder="Örn. Gece bitmesin dedirten bir polisiye"
            multiline
            onSubmitEditing={() => search(wish)}
          />
          <Button
            label="Öneri getir"
            icon={<Feather name="search" size={17} color={theme.accentInk} />}
            onPress={() => search(wish)}
            loading={ask.isPending}
          />
        </Card>

        {ask.isPending || ask.data ? null : (
        <View style={styles.wishes}>
          {WISHES.map((item) => (
            <Pressable key={item} accessibilityRole="button" onPress={() => search(item)} style={styles.wish}>
              <Pill label={item} />
            </Pressable>
          ))}
        </View>
        )}

        {error ? <Notice message={error} /> : null}
        {added ? <Notice message={added} tone="info" /> : null}

        {ask.isPending ? (
          <Card>
            <Text style={styles.matchTitle}>Kitaplar seçiliyor…</Text>
            <Text style={styles.reason}>
              Mihenk kitaplığını ve anlattığın ruh hâlini birlikte değerlendiriyor; birkaç saniye sürebilir.
            </Text>
          </Card>
        ) : null}

        {ask.data ? (
          <>
            <Text style={styles.sectionTitle}>Sana önerilerim</Text>
            {ask.data.recommended_books.length + ask.data.ai_discoveries.length === 0 ? (
              <Text style={styles.reason}>Bu isteğe uyan bir kitap çıkmadı. Başka kelimelerle anlatmayı dene.</Text>
            ) : null}

            {ask.data.recommended_books.map((book, index) => (
              <Match
                best={index === 0}
                key={book.book_id ?? book.book_title}
                book={book}
                shelfLabel={shelfOf(book.book_id)}
                adding={add.isPending && add.variables?.bookId === book.book_id}
                onAdd={() => book.book_id && add.mutate(
                  { bookId: book.book_id, shelf: 'to_read' },
                  {
                    onSuccess: () => setAdded(`“${book.book_title}” okuyacağım rafına eklendi.`),
                    onError: (caught) => setError(caught instanceof Error ? caught.message : 'Eklenemedi.'),
                  },
                )}
              />
            ))}

            {ask.data.ai_discoveries.length > 0 ? (
              <>
                <Text style={styles.sectionTitle}>Katalog dışı öneriler</Text>
                {ask.data.ai_discoveries.map((book) => <Discovery key={book.book_title} book={book} />)}
              </>
            ) : null}
          </>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Kitap asistanını aç"
          onPress={() => router.push('/asistan')}
          style={styles.assistant}
        >
          <Image source={require('../../assets/baykus.png')} style={styles.assistantIcon} accessibilityIgnoresInvertColors />
          <Text style={styles.assistantLabel}>Kitap asistanına sor</Text>
        </Pressable>
      </ScrollView>
    </KeyboardSafe>
  )
}

const useStyles = makeStyles((theme) => ({
  flex: { flex: 1, backgroundColor: theme.bg },
  page: { ...contentWidth, paddingHorizontal: space[4], gap: space[3] },
  wishes: { marginVertical: -space[1] },
  // Aradaki boşluk da dokunma alanına dâhil.
  wish: { paddingVertical: 6 },
  matchHead: { flexDirection: 'row', gap: space[3], alignItems: 'flex-start' },
  matchText: { flex: 1, gap: space[1], alignItems: 'flex-start' },
  matchTitle: { fontFamily: fonts.display, fontSize: 17, color: theme.ink },
  matchMeta: { fontFamily: fonts.body, fontSize: 14, color: theme.ink2 },
  reason: { fontFamily: fonts.body, fontSize: 14, color: theme.ink2, lineHeight: 20 },
  already: { fontFamily: fonts.bodyMedium, fontSize: 13, color: theme.accentSoftInk },
  sectionTitle: { fontFamily: fonts.display, fontSize: 18, color: theme.ink, marginTop: space[2] },
  assistant: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[2],
    backgroundColor: theme.surface, borderRadius: radius.pill, borderWidth: BORDER,
    borderColor: theme.lineStrong, paddingVertical: space[3], marginTop: space[2],
  },
  assistantLabel: { fontFamily: fonts.bodyBold, fontSize: 16, color: theme.ink },
  // Baykuş koyu temada kaybolmasın diye açık bir dairenin içinde duruyor.
  assistantIcon: {
    width: 32, height: 32, resizeMode: 'contain',
    backgroundColor: '#FFFFFF', borderRadius: 16,
  },
}))
