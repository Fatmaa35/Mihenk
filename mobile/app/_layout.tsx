import { useEffect, useMemo } from 'react'
import { DefaultTheme, Stack, ThemeProvider as NavigationTheme, useRouter, useSegments } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { SessionProvider, useSession } from '../src/session/SessionProvider'
import { Loading } from '../src/ui/components'
import { useBrandFonts } from '../src/ui/fonts'
import { useReducedMotion } from '../src/ui/useReducedMotion'
import { ThemeProvider, useTheme } from '../src/ui/ThemeProvider'

const client = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
})

/** Oturum durumuna göre kişiyi giriş ekranına ya da uygulamaya götürür. */
function Gate({ children }: { children: React.ReactNode }) {
  const { status } = useSession()
  const segments = useSegments()
  const router = useRouter()
  // Giriş ekranı dışındaki her sayfa oturum ister; kitap ayrıntısı sekmelerin
  // üstünde açıldığı için grup adına değil, giriş ekranında olup olmadığımıza bakılır.
  const onAuthScreen = segments[0] === 'giris' || segments[0] === undefined

  useEffect(() => {
    if (status === 'loading') return
    if (status === 'signed-out' && !onAuthScreen) router.replace('/giris')
    if (status === 'signed-in' && onAuthScreen) router.replace('/(uygulama)/bugun')
  }, [status, onAuthScreen, router])

  if (status === 'loading') return <Loading label="Mihenk açılıyor…" />
  return <>{children}</>
}

function Screens() {
  const theme = useTheme()
  const still = useReducedMotion()
  // Geçişte iki sayfanın arasından görünen zemin de temadan gelir; koyu temada beyaz parlamaz.
  const navigation = useMemo(() => ({
    ...DefaultTheme, dark: theme.dark, colors: { ...DefaultTheme.colors, background: theme.bg, card: theme.bg },
  }), [theme])
  return (
    <NavigationTheme value={navigation}>
      <StatusBar style={theme.dark ? 'light' : 'dark'} />
      <Gate>
        <Stack screenOptions={{
          headerShown: false, contentStyle: { backgroundColor: theme.bg },
          animation: still ? 'none' : 'ios_from_right',
        }}>
          <Stack.Screen name="giris" options={{ animation: still ? 'none' : 'fade' }} />
          <Stack.Screen name="(uygulama)" options={{ animation: still ? 'none' : 'fade' }} />
        </Stack>
      </Gate>
    </NavigationTheme>
  )
}

export default function RootLayout() {
  const fontsReady = useBrandFonts()
  if (!fontsReady) return null

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <QueryClientProvider client={client}>
          <SessionProvider>
            <Screens />
          </SessionProvider>
        </QueryClientProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  )
}
