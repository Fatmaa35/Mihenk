import { actionDone, actionRequest, newActionKey, typedDecision } from './assistant-action'
import type { ChatAction } from './assistant-action'

const action: ChatAction = {
  action_type: 'add_to_library', book_id: 'martin-eden', book_title: 'Martin Eden',
  arguments: { shelf: 'to_read' }, confirmation: 'Martin Eden okuyacaklarına eklensin. Onaylıyor musun?',
}

test('onay, işlemi olduğu gibi ve anahtarıyla gönderir', () => {
  expect(actionRequest(action, 'mobil-anahtar-0001')).toEqual({ action, idempotency_key: 'mobil-anahtar-0001' })
})

test('her işlem sunucunun kabul ettiği uzunlukta ayrı bir anahtar alır', () => {
  const keys = Array.from({ length: 200 }, newActionKey)
  expect(new Set(keys).size).toBe(200)
  for (const key of keys) {
    expect(key.length).toBeGreaterThanOrEqual(16)
    expect(key.length).toBeLessThanOrEqual(100)
  }
})

test.each(['Onayla', ' evet ', 'Onaylıyorum.', 'EVET!', 'tamam'])('%s yazmak onaylar', (text) => {
  expect(typedDecision(text)).toBe('confirm')
})

test.each(['Vazgeç', 'hayır', 'HAYIR', 'iptal'])('%s yazmak vazgeçer', (text) => {
  expect(typedDecision(text)).toBe('cancel')
})

test.each(['Evet ama önce konusunu anlat', 'Onaylanmış bir çeviri var mı?', ''])('%s karar sayılmaz', (text) => {
  expect(typedDecision(text)).toBeNull()
})

test('sonuç cümlesi yapılan işi söyler', () => {
  expect(actionDone(action)).toBe('Tamam, “Martin Eden” okuyacakların arasında.')
  expect(actionDone({ ...action, arguments: { shelf: 'reading' } })).toContain('okudukların')
  expect(actionDone({ ...action, action_type: 'update_progress', arguments: { current_page: 40 } })).toContain('40. sayfa')
  expect(actionDone({ ...action, action_type: 'set_price_alert', arguments: { target_price_minor: 18950 } }))
    .toContain('189,50 ₺')
  expect(actionDone({ ...action, action_type: 'favorite', arguments: {} })).toContain('favorilerinde')
  expect(actionDone({ ...action, action_type: 'finish_book', arguments: {} })).toContain('okundu')
})
