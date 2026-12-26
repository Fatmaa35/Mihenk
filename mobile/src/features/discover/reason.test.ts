import { plainReason } from './reason'

test('hesap yüzdeleri atılır, kitabı anlatan cümle kalır', () => {
  expect(plainReason('Karmaşık bir gizemi merkezine alır. Karakter uyumu %63, okuma geçmişi uyumu %9 olarak hesaplandı.'))
    .toBe('Karmaşık bir gizemi merkezine alır.')
})

test('yüzde yoksa metin değişmez', () => {
  expect(plainReason('Kısa ve gizemli. Bir oturuşta biter!')).toBe('Kısa ve gizemli. Bir oturuşta biter!')
})

test('geriye bir şey kalmazsa boş döner', () => {
  expect(plainReason('Uyum %40.')).toBe('')
})
