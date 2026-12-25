import { firstName, greeting } from './greeting'

const at = (hour: number) => new Date(2026, 0, 1, hour)

test('selamlama günün saatine göre değişir', () => {
  expect(greeting(at(3))).toBe('İyi geceler')
  expect(greeting(at(6))).toBe('Günaydın')
  expect(greeting(at(12))).toBe('Selam')
  expect(greeting(at(18))).toBe('İyi akşamlar')
})

test('yalnızca ilk ad kullanılır', () => {
  expect(firstName('  Ayşe Nur Yılmaz ')).toBe('Ayşe')
  expect(firstName(undefined)).toBe('')
})
