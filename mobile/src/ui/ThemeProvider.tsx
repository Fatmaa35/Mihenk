import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { ImageStyle, StyleSheet, TextStyle, ViewStyle, useColorScheme } from 'react-native'
import * as SecureStore from 'expo-secure-store'
import { Theme, ThemePreference, isThemePreference, lightTheme, resolveTheme } from './theme'

const STORE_KEY = 'mihenk_theme'

type ThemeValue = {
  theme: Theme
  preference: ThemePreference
  setPreference: (preference: ThemePreference) => void
}

const ThemeContext = createContext<ThemeValue>({
  theme: lightTheme, preference: 'auto', setPreference: () => {},
})

/** Tema telefonun ayarına uyar; kişi Ayarlar'dan sabitlerse seçimi telefonda saklanır. */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme()
  const [preference, setStored] = useState<ThemePreference>('auto')

  useEffect(() => {
    SecureStore.getItemAsync(STORE_KEY)
      .then((value) => { if (isThemePreference(value)) setStored(value) })
      .catch(() => {}) // Okunamazsa telefonun ayarı geçerli kalır.
  }, [])

  const setPreference = useCallback((next: ThemePreference) => {
    setStored(next)
    SecureStore.setItemAsync(STORE_KEY, next).catch(() => {}) // Seçim bu açılışla sınırlı kalır.
  }, [])

  const theme = resolveTheme(preference, system)
  const value = useMemo(() => ({ theme, preference, setPreference }), [theme, preference, setPreference])
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): Theme {
  return useContext(ThemeContext).theme
}

export function useThemePreference() {
  const { preference, setPreference } = useContext(ThemeContext)
  return { preference, setPreference }
}

/** Temaya bağlı stil sayfası; her tema için bir kez üretilir. */
export function makeStyles<T extends Record<string, ViewStyle | TextStyle | ImageStyle>>(
  build: (theme: Theme) => T,
): () => T {
  const cache = new Map<Theme, T>()
  return function useStyles() {
    const theme = useTheme()
    let styles = cache.get(theme)
    if (!styles) {
      styles = StyleSheet.create(build(theme)) as T
      cache.set(theme, styles)
    }
    return styles
  }
}
