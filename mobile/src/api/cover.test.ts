import { coverSource } from './cover'

test('sunucunun kısa kapak adresi tam adrese çevrilir', () => {
  expect(coverSource('/static/kapak/don-kisot.jpg')).toBe('https://test.mihenk/static/kapak/don-kisot.jpg')
})

test('tam adres olduğu gibi kalır', () => {
  expect(coverSource('https://ornek.com/a.jpg', '9780140449136')).toBe('https://ornek.com/a.jpg')
})

test('kapak yoksa ISBN denenir, o da yoksa boş döner', () => {
  expect(coverSource(null, '978-0-14-044913-6'))
    .toBe('https://covers.openlibrary.org/b/isbn/9780140449136-M.jpg?default=false')
  expect(coverSource(undefined, undefined)).toBeNull()
})
