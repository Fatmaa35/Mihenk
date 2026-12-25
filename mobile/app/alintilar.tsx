import { useState } from 'react'
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native'
import { useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { SHELVES, booksOnShelf, useBootstrap } from '../src/api/library'
import { useQuotes, useSaveQuote } from '../src/api/profile'
import { makeStyles } from '../src/ui/ThemeProvider'
import {
  BackLink, Button, Card, Empty, Field, Heading, Loading, Notice, Pill, Tile,
} from '../src/ui/components'
import { fonts, space } from '../src/ui/theme'

/** Alıntı listesi ve ekleme. Paylaşılabilir görsel kart yalnızca web'de. */
export default function AlintilarScreen() {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const bootstrap = useBootstrap()
  const quotes = useQuotes()
  const save = useSaveQuote()
  const [writing, setWriting] = useState(false)
  const [bookId, setBookId] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [page, setPage] = useState('')
  const [error, setError] = useState<string | null>(null)

  const books = SHELVES.flatMap((shelf) => booksOnShelf(bootstrap.data, shelf))
  const book = books.find((item) => item.id === bookId) ?? books[0]

  const submit = () => {
    if (!book) return setError('Alıntı eklemek için önce kitaplığına bir kitap ekle.')
    if (text.trim().length < 2) return setError('Alıntıyı yaz.')
    if (page.trim() && !/^\d+$/.test(page.trim())) return setError('Sayfa numarası bir sayı olmalı.')
    setError(null)
    save.mutate({ book, text, page: page.trim() ? Number(page) : null }, {
      onSuccess: () => { setText(''); setPage(''); setWriting(false) },
      onError: (caught) => setError(caught.message),
    })
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={[
          styles.page, { paddingTop: insets.top + space[2], paddingBottom: insets.bottom + space[6] },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <BackLink label="Profil" onPress={() => router.back()} />
        <Heading title="Alıntılarım" subtitle="Beğendiğin cümleler, kitabıyla birlikte." />

        {writing ? (
          <Card>
            <Text style={styles.label}>Hangi kitaptan?</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.books}>
              {books.map((item) => (
                <Pressable key={item.id} accessibilityRole="radio"
                  accessibilityState={{ selected: item.id === book?.id }} onPress={() => setBookId(item.id)}>
                  <Pill label={item.title} tone={item.id === book?.id ? 'active' : 'plain'} />
                </Pressable>
              ))}
            </ScrollView>
            <Field label="Alıntı" value={text} onChangeText={setText} multiline maxLength={5000} />
            <Field label="Sayfa (isteğe bağlı)" value={page} onChangeText={setPage} keyboardType="number-pad" />
            {error ? <Notice message={error} /> : null}
            <View style={styles.row}>
              <View style={styles.item}><Button label="Vazgeç" variant="secondary" onPress={() => { setWriting(false); setError(null) }} /></View>
              <View style={styles.item}><Button label="Kaydet" onPress={submit} loading={save.isPending} /></View>
            </View>
          </Card>
        ) : (
          <Button label="Alıntı ekle" onPress={() => setWriting(true)} disabled={bootstrap.isPending} />
        )}

        {quotes.isPending ? <Loading /> : null}
        {quotes.isError ? <Notice message={quotes.error.message} /> : null}
        {quotes.data?.length === 0 && !writing ? (
          <Empty title="Henüz alıntın yok" description="Okurken altını çizdiğin ilk cümleyi buraya ekle." />
        ) : null}
        {quotes.data?.map((quote) => (
          <Tile key={quote.id} tone="lilac">
            <Text style={styles.quote}>“{quote.quote_text}”</Text>
            <Text style={styles.source}>
              {quote.book_title ?? 'Kitap'}{quote.page_number ? ` · s. ${quote.page_number}` : ''}
            </Text>
          </Tile>
        ))}
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const useStyles = makeStyles((theme) => ({
  flex: { flex: 1, backgroundColor: theme.bg },
  page: { paddingHorizontal: space[4], gap: space[3] },
  label: { fontFamily: fonts.bodyBold, fontSize: 14, color: theme.ink },
  books: { gap: space[1] },
  row: { flexDirection: 'row', gap: space[2], marginTop: space[1] },
  item: { flex: 1 },
  quote: { fontFamily: fonts.bodyMedium, fontSize: 17, lineHeight: 25, color: theme.ink },
  source: { fontFamily: fonts.body, fontSize: 14, color: theme.ink2 },
}))
