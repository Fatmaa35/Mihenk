import { useState } from 'react'
import { Text, View } from 'react-native'
import {
  bestPrice, parseTargetPrice, targetInput, usePriceAlert, useRemoveAlert, useSaveAlert,
} from '../../api/alerts'
import { formatPrice, useLiveOffers, useStoredOffers } from '../../api/offers'
import { Button, Card, Field, Notice } from '../../ui/components'
import { makeStyles } from '../../ui/ThemeProvider'
import { fonts, space } from '../../ui/theme'

/** Kitap sayfasında hedef fiyat: kişi bir fiyat yazar, inince Bugün ekranında görür. */
export function TargetPrice({ bookId }: { bookId: string }) {
  const styles = useStyles()
  const alert = usePriceAlert(bookId)
  const save = useSaveAlert()
  const remove = useRemoveAlert()
  const stored = useStoredOffers(bookId)
  // Aramayı fiyat kartı başlatır; burada yalnızca sonucu okunur.
  const { lookup } = useLiveOffers(bookId, false)
  const [text, setText] = useState<string | null>(null)
  const [invalid, setInvalid] = useState(false)

  const target = alert.data?.target_price_minor ?? null
  const best = bestPrice(stored.data, lookup?.retailers ?? [])
  const reached = target !== null && best !== null && best <= target
  const failure = save.error ?? remove.error ?? alert.error

  const submit = () => {
    const minor = parseTargetPrice(text ?? (target === null ? '' : targetInput(target)))
    setInvalid(minor === null)
    if (minor === null) return
    remove.reset()
    save.mutate({ bookId, targetMinor: minor }, { onSuccess: () => setText(null) })
  }

  const clear = () => {
    setInvalid(false)
    save.reset()
    remove.mutate(bookId, { onSuccess: () => setText(null) })
  }

  return (
    <Card>
      <Text style={styles.title}>Hedef fiyat</Text>
      <Text style={styles.text} accessibilityLiveRegion="polite">
        {target === null
          ? 'Fiyat yazdığın tutara inince Bugün ekranında haber veririz.'
          : reached
            ? `Hedefin ${formatPrice(target, 'TRY')}. Şu an ${formatPrice(best, 'TRY')} fiyatla alabilirsin.`
            : `${formatPrice(target, 'TRY')} ve altına inince Bugün ekranında haber veririz.`}
      </Text>
      {invalid ? <Notice message="Fiyatı 189,90 gibi yaz." /> : null}
      {failure ? <Notice message={failure.message} /> : null}
      <Field
        label="Hedef fiyat (TL)"
        value={text ?? (target === null ? '' : targetInput(target))}
        onChangeText={(value) => { setText(value); setInvalid(false) }}
        placeholder={best === null ? 'Örneğin 189,90' : `Şu an en ucuz ${formatPrice(best, 'TRY')}`}
        keyboardType="decimal-pad"
        maxLength={12}
      />
      <View style={styles.actions}>
        <Button label={target === null ? 'Hedefi kaydet' : 'Hedefi güncelle'} variant="secondary"
          onPress={submit} loading={save.isPending} disabled={alert.isPending || remove.isPending} />
        {target !== null ? (
          <Button label="Hedefi kaldır" variant="quiet" onPress={clear}
            loading={remove.isPending} disabled={save.isPending} />
        ) : null}
      </View>
    </Card>
  )
}

const useStyles = makeStyles((theme) => ({
  title: { fontFamily: fonts.display, fontSize: 17, color: theme.ink },
  text: { fontFamily: fonts.body, fontSize: 14, color: theme.ink2, lineHeight: 20 },
  actions: { gap: space[2], marginTop: space[1] },
}))
