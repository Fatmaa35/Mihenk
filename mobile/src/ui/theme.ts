/**
 * Web uygulamasının tasarım belirteçlerinin birebir karşılığı
 * (`frontend/src/spa/theme/tokens.css`). Mihenk'in görünüşü kalın siyah
 * çerçeve, sert gölge ve çivit mavisi vurgu üzerine kurulu; mobil de aynı
 * dili konuşsun diye renkler tahmin edilmez, oradan alınır.
 *
 * Bileşenler paleti doğrudan içe aktarmaz; `useTheme` / `makeStyles` kullanır.
 */
export const lightTheme = {
  dark: false as boolean,
  bg: '#FBFAF7',
  surface: '#FFFFFF',
  surface2: '#F3F1EC',
  ink: '#15151A',
  ink2: '#55545E',
  ink3: '#6E6D78',
  /** Sert gölge. */
  line: '#15151A',
  /** Çerçeve; koyu temada gölgeden ayrışır. */
  lineStrong: '#15151A',
  lineSoft: '#E7E4DC',
  accent: '#3D3AC9',
  /** Üstünde beyaz yazı duran vurgu zemini. */
  accentStrong: '#3D3AC9',
  accentInk: '#FFFFFF',
  accentSoft: '#E7E5FF',
  accentSoftInk: '#2B28A0',
  tileMint: '#D9F2E3',
  tileLilac: '#E7E5FF',
  tileButter: '#FFE9C7',
  tilePeach: '#FFDCD2',
  /** Odak sayacının zemini; iki temada da koyu, yazısı beyaz. */
  clock: '#15151A',
  danger: '#B42318',
  dangerSoft: '#FDE8E6',
  success: '#1E7A4C',
  gold: '#E0A91A',
}

export type Theme = typeof lightTheme

export const darkTheme: Theme = {
  dark: true,
  bg: '#121218',
  surface: '#1B1B24',
  surface2: '#24242F',
  ink: '#F3F2EE',
  ink2: '#B9B8C3',
  ink3: '#9998A5',
  line: '#050507',
  lineStrong: '#4A4A5E',
  lineSoft: '#2E2E3B',
  accent: '#8E8BFF',
  accentStrong: '#5B58E0',
  accentInk: '#121218',
  accentSoft: '#2A2852',
  accentSoftInk: '#D3D2FF',
  tileMint: '#183527',
  tileLilac: '#26244A',
  tileButter: '#372C16',
  tilePeach: '#3D2420',
  clock: '#24242F',
  danger: '#FF8A80',
  dangerSoft: '#3A1F1D',
  success: '#6FD3A0',
  gold: '#E0A91A',
}

export type ThemePreference = 'auto' | 'light' | 'dark'

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'auto' || value === 'light' || value === 'dark'
}

export function resolveTheme(preference: ThemePreference, system: string | null | undefined): Theme {
  const wanted = preference === 'auto' ? system : preference
  return wanted === 'dark' ? darkTheme : lightTheme
}

/** Kitap kapağı yerine geçen renkli karo için; başlıktan seçilir, hep aynı kalır. */
export const COVER_COLORS = ['#2F5D4A', '#8A5A2B', '#2B28A0', '#7A2E3F', '#3F5068', '#5B4A2E'] as const

export const radius = { xs: 8, s: 12, m: 18, l: 26, pill: 999 } as const
export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 24, 6: 32 } as const

export const fonts = {
  display: 'BricolageGrotesque_700Bold',
  displayExtra: 'BricolageGrotesque_800ExtraBold',
  body: 'DMSans_400Regular',
  bodyMedium: 'DMSans_500Medium',
  bodyBold: 'DMSans_700Bold',
} as const

/** Sert gölgenin kalınlığı: web'deki `4px 4px 0` ile aynı. */
export const SHADOW_OFFSET = 4
export const BORDER = 2

/** Tablet ve katlanabilir ekranda içerik boydan boya uzamaz, ortada okunur genişlikte durur. */
export const contentWidth = { width: '100%', maxWidth: 640, alignSelf: 'center' } as const
