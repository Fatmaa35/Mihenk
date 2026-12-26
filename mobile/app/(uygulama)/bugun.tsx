import { useState } from 'react'
import { Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native'
import { Feather, Ionicons } from '@expo/vector-icons'
import { useRouter } from 'expo-router'
import { useNotifications } from '../../src/api/alerts'
import { useAddRecommendation } from '../../src/api/discover'
import { SHELVES, booksOnShelf, useBootstrap } from '../../src/api/library'
import { SuggestedBook, useReadingDashboard, useWeeklySummary } from '../../src/api/profile'
import type { LibraryBook } from '../../src/api/types'
import { firstName, greeting } from '../../src/features/today/greeting'
import { ReachedPrices } from '../../src/features/today/ReachedPrices'
import { makeStyles, useTheme } from '../../src/ui/ThemeProvider'
import { Bar, Button, Cover, LoadError, Loading, Notice, Progress, Tile } from '../../src/ui/components'
import { BORDER, contentWidth, fonts, radius, space } from '../../src/ui/theme'

function ContinueReading({ book }: { book: LibraryBook | undefined }) {
  const styles = useStyles()
  const router = useRouter()
  if (!book) {
    return (
      <Tile tone="mint" eyebrow="Okuma köşen">
        <Text style={styles.bookTitle}>Şu an okuduğun bir kitap yok</Text>
        <Text style={styles.muted}>Keşfet'ten bir kitap seç ya da elindekini kitaplığına ekle.</Text>
        <View style={styles.row}>
          <View style={styles.flexItem}><Button label="Keşfet" onPress={() => router.navigate('/(uygulama)/kesfet')} /></View>
          <View style={styles.flexItem}><Button label="Kitap ekle" variant="secondary" onPress={() => router.push('/ekle')} /></View>
        </View>
      </Tile>
    )
  }
  return (
    <Tile tone="mint" eyebrow="Devam ediyorsun">
      <View style={styles.bookRow}>
        <Cover title={book.title} url={book.cover_url} isbn={book.isbn} />
        <View style={styles.flexItem}>
          <Text style={styles.bookTitle} numberOfLines={2}>{book.title}</Text>
          <Text style={styles.muted} numberOfLines={1}>{book.author}</Text>
          {book.total_pages ? <Progress page={book.current_page ?? 0} total={book.total_pages} /> : null}
        </View>
      </View>
      <View style={styles.row}>
        <View style={styles.flexItem}><Button label="Seans başlat" onPress={() => router.navigate('/(uygulama)/odak')} /></View>
        <View style={styles.flexItem}>
          <Button label="İlerleme gir" variant="secondary"
            onPress={() => router.push({ pathname: '/kitap/[id]', params: { id: book.id } })} />
        </View>
      </View>
    </Tile>
  )
}

function Suggestion({ book, onShelf, onAdd, adding }: {
  book: SuggestedBook
  onShelf: boolean
  onAdd: () => void
  adding: boolean
}) {
  const styles = useStyles()
  return (
    <View style={styles.suggestion}>
      <Cover title={book.title} url={book.cover_url} isbn={book.isbn} size="l" />
      <Text style={styles.suggestionTitle} numberOfLines={2}>{book.title}</Text>
      <Text style={styles.suggestionAuthor} numberOfLines={1}>{book.author}</Text>
      {onShelf
        ? <Text style={styles.onShelf}>Rafında</Text>
        : <Button label="Ekle" variant="quiet" onPress={onAdd} loading={adding} />}
    </View>
  )
}

/** Açılış ekranı: web'deki "Bugün" sayfasının sade hali. */
export default function BugunScreen() {
  const styles = useStyles()
  const theme = useTheme()
  const router = useRouter()
  const bootstrap = useBootstrap()
  const weekly = useWeeklySummary()
  const dashboard = useReadingDashboard()
  const notifications = useNotifications()
  const add = useAddRecommendation()
  const [wish, setWish] = useState('')
  const [refreshing, setRefreshing] = useState(false)

  if (bootstrap.isPending) return <Loading label="Bugünün hazırlanıyor…" />

  if (!bootstrap.data) {
    return (
      <LoadError message={bootstrap.error?.message ?? 'Kitaplığın alınamadı.'} busy={bootstrap.isFetching}
        onRetry={() => { void bootstrap.refetch(); void weekly.refetch(); void dashboard.refetch() }} />
    )
  }

  const name = firstName(bootstrap.data.user.display_name)
  const streak = dashboard.data?.current_streak ?? 0
  const goal = dashboard.data?.goal
  const suggestions = weekly.data?.recommendations.slice(0, 6) ?? []
  const books = SHELVES.flatMap((shelf) => booksOnShelf(bootstrap.data, shelf))
  const shelved = new Set(books.map((book) => book.id))
  const failure = bootstrap.error ?? weekly.error ?? dashboard.error ?? notifications.error ?? add.error

  const ask = () => {
    const istek = wish.trim()
    if (!istek) return router.navigate('/(uygulama)/kesfet')
    setWish('')
    router.navigate({ pathname: '/(uygulama)/kesfet', params: { istek, an: String(Date.now()) } })
  }

  const refresh = async () => {
    setRefreshing(true)
    await Promise.all([bootstrap.refetch(), weekly.refetch(), dashboard.refetch(), notifications.refetch()])
    setRefreshing(false)
  }

  return (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={[styles.page, { paddingTop: space[3] }]}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={theme.accent} />}
    >
      <View style={styles.header}>
        <Text style={styles.title}>{greeting()}{name ? ` ${name}` : ''}, bugün ne okuyoruz?</Text>
        {streak > 0 ? (
          <View style={styles.streak}>
            <Ionicons name="flame" size={16} color={theme.gold} />
            <Text style={styles.streakText}>{streak} gün seri</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.prompt}>
        <TextInput
          style={styles.promptInput}
          value={wish}
          onChangeText={setWish}
          placeholder="Ne okumak istiyorsun?"
          placeholderTextColor={theme.ink3}
          accessibilityLabel="Ne okumak istediğini anlat"
          returnKeyType="search"
          onSubmitEditing={ask}
          maxLength={500}
        />
        <Pressable accessibilityRole="button" accessibilityLabel="Kitap eşleştir" onPress={ask}
          style={({ pressed }) => [styles.promptButton, pressed && styles.pressed]}>
          <Feather name="search" size={20} color={theme.accentInk} />
        </Pressable>
      </View>

      {failure ? <Notice message={failure.message} /> : null}

      <ReachedPrices books={books} />

      <ContinueReading book={booksOnShelf(bootstrap.data, 'reading')[0]} />

      <View style={styles.row}>
        <Tile tone="lilac" eyebrow="Bu hafta" style={styles.flexItem}>
          <Text style={styles.big}>{weekly.data?.minutes_read ?? '—'}<Text style={styles.unit}> dk</Text></Text>
          <Text style={styles.muted}>{weekly.data?.pages_read ?? 0} sayfa</Text>
        </Tile>
        <Tile tone="butter" eyebrow={`${new Date().getFullYear()} hedefi`} style={styles.flexItem}>
          <Text style={styles.big}>
            {goal?.completed_books ?? '—'}<Text style={styles.unit}> / {goal?.target_books ?? '—'}</Text>
          </Text>
          <Bar percent={goal?.progress_percent ?? 0} label="Yıllık hedef ilerlemesi" />
        </Tile>
      </View>

      {suggestions.length > 0 ? (
        <>
          <Text style={styles.section}>Rafına yakışacaklar</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.rail} contentContainerStyle={styles.suggestions}>
            {suggestions.map((book) => (
              <Suggestion key={book.id} book={book} onShelf={shelved.has(book.id)}
                adding={add.isPending && add.variables?.bookId === book.id}
                onAdd={() => add.mutate({ bookId: book.id, shelf: 'to_read' })} />
            ))}
          </ScrollView>
        </>
      ) : null}
    </ScrollView>
  )
}

const useStyles = makeStyles((theme) => ({
  flex: { flex: 1, backgroundColor: theme.bg },
  page: { ...contentWidth, paddingHorizontal: space[4], paddingBottom: space[6], gap: space[4] },
  header: { gap: space[2], alignItems: 'flex-start' },
  title: { fontFamily: fonts.displayExtra, fontSize: 29, lineHeight: 34, color: theme.ink, letterSpacing: -0.5 },
  streak: {
    flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: theme.tileButter,
    borderRadius: radius.pill, paddingHorizontal: space[3], paddingVertical: 6,
  },
  streakText: { fontFamily: fonts.bodyBold, fontSize: 14, color: theme.ink },
  prompt: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: theme.surface,
    borderRadius: radius.m, borderWidth: BORDER, borderColor: theme.lineStrong, padding: 6,
  },
  promptInput: { flex: 1, minHeight: 44, paddingHorizontal: space[3], fontFamily: fonts.body, fontSize: 16, color: theme.ink },
  promptButton: {
    width: 44, height: 44, borderRadius: radius.s, backgroundColor: theme.accent,
    alignItems: 'center', justifyContent: 'center',
  },
  pressed: { opacity: 0.82 },
  row: { flexDirection: 'row', gap: space[3] },
  flexItem: { flex: 1 },
  bookRow: { flexDirection: 'row', gap: space[3], alignItems: 'center', marginBottom: space[1] },
  bookTitle: { fontFamily: fonts.display, fontSize: 20, color: theme.ink },
  muted: { fontFamily: fonts.body, fontSize: 14, color: theme.ink2 },
  big: { fontFamily: fonts.displayExtra, fontSize: 32, color: theme.ink },
  unit: { fontFamily: fonts.bodyMedium, fontSize: 16, color: theme.ink2 },
  section: { fontFamily: fonts.display, fontSize: 21, color: theme.ink, marginTop: space[1] },
  rail: { flexGrow: 0, marginHorizontal: -space[4] },
  suggestions: { gap: space[4], paddingHorizontal: space[4] },
  suggestion: { width: 112, gap: space[1] },
  suggestionTitle: { fontFamily: fonts.bodyBold, fontSize: 14, color: theme.ink, minHeight: 38 },
  suggestionAuthor: { fontFamily: fonts.body, fontSize: 13, color: theme.ink2, marginBottom: space[1] },
  onShelf: { fontFamily: fonts.bodyBold, fontSize: 14, color: theme.success, textAlign: 'center', paddingVertical: space[3] },
}))
