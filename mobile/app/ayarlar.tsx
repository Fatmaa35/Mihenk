import { useState } from 'react'
import { Linking, Pressable, ScrollView, Text, View } from 'react-native'
import { Feather } from '@expo/vector-icons'
import { useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { api, API_URL } from '../src/api/client'
import { useBootstrap } from '../src/api/library'
import { clearFocusLog } from '../src/features/focus/useFocusLog'
import { useSession } from '../src/session/SessionProvider'
import { BackLink, Button, Card, Heading, Notice, Pill } from '../src/ui/components'
import { makeStyles, useTheme, useThemePreference } from '../src/ui/ThemeProvider'
import { ThemePreference, contentWidth, fonts, space } from '../src/ui/theme'

const THEMES: { value: ThemePreference; label: string }[] = [
  { value: 'auto', label: 'Otomatik' }, { value: 'light', label: 'Açık' }, { value: 'dark', label: 'Koyu' },
]

/**
 * Görünüm, gizlilik ve hesap. Play Store, uygulama içinden hesap silme yolu
 * sunulmasını şart koşuyor; silme iki aşamalı onayla yapılır ve sunucudaki
 * `DELETE /me/account` ucunu çağırır.
 */
export default function AyarlarScreen() {
  const styles = useStyles()
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { signOut } = useSession()
  const userId = useBootstrap().data?.user.id
  const { preference, setPreference } = useThemePreference()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const deleteAccount = async () => {
    setError(null)
    setBusy(true)
    try {
      await api<void>('/me/account', { method: 'DELETE' })
      // Telefondaki çalışma günlüğü de gider; silinemese bile hesap silinmiştir.
      if (userId) await clearFocusLog(userId).catch(() => {})
      await signOut()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Hesap silinemedi.')
    } finally {
      setBusy(false)
      setConfirming(false)
    }
  }

  return (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={[
        styles.page, { paddingTop: insets.top + space[2], paddingBottom: insets.bottom + space[6] },
      ]}
    >
      <BackLink label="Profil" onPress={() => router.back()} />
      <Heading title="Ayarlar" />

      <Card>
        <Text style={styles.cardTitle}>Görünüm</Text>
        <View style={styles.row}>
          {THEMES.map(({ value, label }) => (
            <Pressable key={value} accessibilityRole="radio" accessibilityState={{ selected: preference === value }}
              onPress={() => setPreference(value)}>
              <Pill label={label} tone={preference === value ? 'active' : 'plain'} />
            </Pressable>
          ))}
        </View>
        <Text style={styles.cardText}>Otomatik seçiliyken telefonunun temasına uyar.</Text>
      </Card>

      <Button label="Gizlilik metni" variant="secondary"
        icon={<Feather name="external-link" size={17} color={theme.ink} />}
        onPress={() => void Linking.openURL(`${API_URL}/privacy`)} />
      <Button label="Çıkış yap" variant="secondary"
        icon={<Feather name="log-out" size={17} color={theme.ink} />}
        onPress={() => void signOut()} />

      <View style={styles.danger}>
        {error ? <Notice message={error} /> : null}
        {confirming ? (
          <Card tone="danger">
            <Text style={styles.cardTitle}>Hesabın silinsin mi?</Text>
            <Text style={styles.cardText}>
              Hesabın, kitaplığın, notların ve alıntıların kalıcı olarak silinir. Bu işlem geri alınamaz.
            </Text>
            <Button label="Kalıcı olarak sil" variant="danger" loading={busy} onPress={() => void deleteAccount()} />
            <Button label="Vazgeç" variant="secondary" disabled={busy} onPress={() => setConfirming(false)} />
          </Card>
        ) : (
          <Button label="Hesabımı sil" variant="danger" onPress={() => { setError(null); setConfirming(true) }} />
        )}
      </View>
    </ScrollView>
  )
}

const useStyles = makeStyles((theme) => ({
  flex: { flex: 1, backgroundColor: theme.bg },
  page: { ...contentWidth, paddingHorizontal: space[4], gap: space[3] },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  cardTitle: { fontFamily: fonts.display, fontSize: 17, color: theme.ink },
  cardText: { fontFamily: fonts.body, fontSize: 14, color: theme.ink2, lineHeight: 20 },
  danger: { marginTop: space[5], gap: space[2] },
}))
