import { useState } from 'react'
import { Ionicons } from '@expo/vector-icons'
import { Image, KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useSession } from '../src/session/SessionProvider'
import { Button, Card, Field, Notice } from '../src/ui/components'
import { makeStyles, useTheme } from '../src/ui/ThemeProvider'
import { fonts, space } from '../src/ui/theme'

type Mode = 'signin' | 'signup'

export default function GirisScreen() {
  const styles = useStyles()
  const theme = useTheme()
  const { signIn, signUp } = useSession()
  const insets = useSafeAreaInsets()
  const [mode, setMode] = useState<Mode>('signin')
  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    setError(null)
    setInfo(null)
    if (mode === 'signup' && displayName.trim().length < 2) {
      return setError('Adını yazar mısın? En az iki harf olmalı.')
    }
    if (!email.includes('@')) return setError('E-posta adresini kontrol et.')
    if (password.length < 8) return setError('Parola en az sekiz karakter olmalı.')
    setBusy(true)
    try {
      if (mode === 'signin') await signIn(email, password)
      else await signUp(displayName, email, password)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Giriş yapılamadı.')
    } finally {
      setBusy(false)
    }
  }

  // TODO: Google girişi sunucuda tanımlanınca burada başlatılacak.
  const continueWithGoogle = () => {
    setError(null)
    setInfo('Google ile giriş henüz hazır değil. Şimdilik e-postanla devam edebilirsin.')
  }

  const switchMode = () => {
    setMode(mode === 'signin' ? 'signup' : 'signin')
    setError(null)
    setInfo(null)
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={[
          styles.page,
          { paddingTop: insets.top + space[6], paddingBottom: insets.bottom + space[5] },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <Image source={theme.dark ? require('../assets/logo-dark.webp') : require('../assets/logo.webp')} style={styles.logo} resizeMode="contain" accessible={false} />
          <Text style={styles.brand}>Mihenk</Text>
          <Text style={styles.tagline}>
            Okuduklarını takip et, ruh hâline göre öneri al, fiyatları izle.
          </Text>
        </View>

        <Card>
          <Text style={styles.cardTitle}>{mode === 'signin' ? 'Giriş yap' : 'Kayıt ol'}</Text>
          {mode === 'signup' && (
            <Field label="Adın" value={displayName} onChangeText={setDisplayName}
              autoCapitalize="words" autoComplete="name" textContentType="name" />
          )}
          <Field label="E-posta" value={email} onChangeText={setEmail} autoCapitalize="none"
            keyboardType="email-address" autoComplete="email" textContentType="emailAddress" />
          <Field label="Parola" value={password} onChangeText={setPassword} secureTextEntry
            hint={mode === 'signup' ? 'En az sekiz karakter.' : undefined}
            autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} />
          {error ? <Notice message={error} /> : null}
          <View style={styles.action}>
            <Button label={mode === 'signin' ? 'Giriş yap' : 'Kayıt ol'} onPress={() => void submit()} loading={busy} />
          </View>
          <View style={styles.divider}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerLabel}>veya</Text>
            <View style={styles.dividerLine} />
          </View>
          <Button label="Google ile devam et" variant="secondary" onPress={continueWithGoogle} disabled={busy}
            icon={<Ionicons name="logo-google" size={19} color={theme.ink} />} />
          {info ? <Notice message={info} tone="info" /> : null}
        </Card>

        <View style={styles.footer}>
          <Button variant="quiet" onPress={switchMode} disabled={busy}
            label={mode === 'signin' ? 'Hesabınız yok mu? Kayıt ol' : 'Hesabınız var mı? Giriş yap'} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const useStyles = makeStyles((theme) => ({
  flex: { flex: 1, backgroundColor: theme.bg },
  page: { flexGrow: 1, paddingHorizontal: space[4], gap: space[5] },
  header: { gap: space[1], alignItems: 'center' },
  logo: { width: 83, height: 96 },
  brand: { fontFamily: fonts.displayExtra, fontSize: 40, color: theme.ink, letterSpacing: -1 },
  tagline: { fontFamily: fonts.body, fontSize: 16, color: theme.ink2, lineHeight: 23, textAlign: 'center' },
  cardTitle: { fontFamily: fonts.display, fontSize: 20, color: theme.ink, marginBottom: space[1] },
  action: { marginTop: space[2] },
  divider: { flexDirection: 'row', alignItems: 'center', gap: space[3], marginVertical: space[2] },
  dividerLine: { flex: 1, height: 1, backgroundColor: theme.lineSoft },
  dividerLabel: { fontFamily: fonts.bodyMedium, fontSize: 14, color: theme.ink2 },
  footer: { marginTop: 'auto' },
}))
