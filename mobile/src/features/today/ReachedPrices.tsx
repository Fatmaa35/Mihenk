import { Text, View } from 'react-native'
import { useRouter } from 'expo-router'
import { ReachedTarget, reachedTargets, useMarkRead, useNotifications } from '../../api/alerts'
import { formatPrice } from '../../api/offers'
import type { LibraryBook } from '../../api/types'
import { Button, Cover, Notice, Tile } from '../../ui/components'
import { makeStyles } from '../../ui/ThemeProvider'
import { fonts, space } from '../../ui/theme'

/** Hedef fiyatına inen kitaplar. Kart, kişi kitaba bakınca ya da kapatınca kaybolur. */
export function ReachedPrices({ books }: { books: LibraryBook[] }) {
  const notifications = useNotifications()
  return reachedTargets(notifications.data).map((target) => (
    <ReachedPrice key={target.bookId} target={target} book={books.find((book) => book.id === target.bookId)} />
  ))
}

function ReachedPrice({ target, book }: { target: ReachedTarget; book: LibraryBook | undefined }) {
  const styles = useStyles()
  const router = useRouter()
  const read = useMarkRead()
  const price = target.priceMinor === null ? null : formatPrice(target.priceMinor, target.currency)

  const open = () => {
    read.mutate(target.ids)
    router.push({ pathname: '/kitap/[id]', params: { id: target.bookId } })
  }

  return (
    <Tile tone="peach" eyebrow="Hedef fiyatına indi">
      <View style={styles.row}>
        {book ? <Cover title={book.title} url={book.cover_url} isbn={book.isbn} /> : null}
        <View style={styles.flexItem}>
          <Text style={styles.title} numberOfLines={2}>{book?.title ?? target.body}</Text>
          {price ? <Text style={styles.price}>{price}</Text> : null}
        </View>
      </View>
      {read.error ? <Notice message={read.error.message} /> : null}
      <View style={styles.row}>
        {/* Kitap sayfası yalnızca kitaplıktaki kitapları gösterir. */}
        {book ? (
          <View style={styles.flexItem}><Button label="Fiyatlara bak" variant="secondary" onPress={open} /></View>
        ) : null}
        <View style={styles.flexItem}>
          <Button label="Tamam" variant="secondary" onPress={() => read.mutate(target.ids)} loading={read.isPending} />
        </View>
      </View>
    </Tile>
  )
}

const useStyles = makeStyles((theme) => ({
  row: { flexDirection: 'row', gap: space[3], alignItems: 'center' },
  flexItem: { flex: 1 },
  title: { fontFamily: fonts.display, fontSize: 18, color: theme.ink },
  price: { fontFamily: fonts.displayExtra, fontSize: 24, color: theme.ink },
}))
