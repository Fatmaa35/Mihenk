import { reportPayload } from './report'

test('bildirim soruyu ve yanıtı içerik kategorisiyle taşır', () => {
  const payload = reportPayload('Bana kitap öner', 'Uygunsuz yanıt', 'oturum-1')
  expect(payload.category).toBe('content')
  expect(payload.message).toContain('Uygunsuz yanıt')
  expect(payload.context).toEqual({ source: 'mobile_assistant', question: 'Bana kitap öner', session_id: 'oturum-1' })
})

test('uzun yanıt ve soru sunucu sınırlarına sığar', () => {
  const payload = reportPayload('s'.repeat(5000), 'y'.repeat(5000), null)
  expect(payload.message.length).toBeLessThanOrEqual(2000)
  expect(JSON.stringify(payload.context).length).toBeLessThan(8000)
})
