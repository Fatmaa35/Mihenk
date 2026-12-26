import { darkTheme, isThemePreference, lightTheme, resolveTheme } from './theme'

test('otomatik seçim telefonun ayarına uyar', () => {
  expect(resolveTheme('auto', 'dark')).toBe(darkTheme)
  expect(resolveTheme('auto', 'light')).toBe(lightTheme)
  expect(resolveTheme('auto', null)).toBe(lightTheme)
})

test('kişinin seçimi telefonun ayarından önce gelir', () => {
  expect(resolveTheme('light', 'dark')).toBe(lightTheme)
  expect(resolveTheme('dark', 'light')).toBe(darkTheme)
})

test('saklanan bozuk değer kabul edilmez', () => {
  expect(isThemePreference('dark')).toBe(true)
  expect(isThemePreference('mor')).toBe(false)
  expect(isThemePreference(null)).toBe(false)
})
