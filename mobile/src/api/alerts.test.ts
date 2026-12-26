import { bestPrice, parseTargetPrice, reachedTargets, targetInput } from './alerts'
import type { AppNotification } from './alerts'
import type { LivePriceStep, RetailOffer } from './offers'

const drop = (patch: Partial<AppNotification> = {}): AppNotification => ({
  id: 'n1', kind: 'price_drop', book_id: 'b1', title: 'Fiyat hedefinize ulaştı',
  body: 'Suç ve Ceza için yeni bir fiyat bulundu.', read_at: null, created_at: '2026-12-26T04:20:00Z',
  payload: { price_minor: 18900, target_price_minor: 20000, currency: 'TRY' }, ...patch,
})

const offer = (priceMinor: number | null, patch: Partial<RetailOffer> = {}): RetailOffer => ({
  isbn: null, canonical_title: null, retailer_name: 'D&R', price_minor: priceMinor, currency: 'TRY',
  stock_status: 'in_stock', product_url: 'https://dr.test', checked_at: null, ...patch,
})

const step = (priceMinor: number | null, patch: Partial<LivePriceStep> = {}): LivePriceStep => ({
  retailer_id: 'bkm', retailer_name: 'BKM Kitap', state: 'found', message: null, price_minor: priceMinor,
  currency: 'TRY', product_url: 'https://bkm.test', stock_status: 'in_stock', ...patch,
})

describe('parseTargetPrice', () => {
  it.each([
    ['189', 18900], ['189,90', 18990], ['189.9', 18990], [' 189,90 ₺ ', 18990],
    ['1.250', 125000], ['1.250,50', 125050], ['19,99', 1999],
  ])('%s yazısını kuruşa çevirir', (text, minor) => {
    expect(parseTargetPrice(text)).toBe(minor)
  })

  it.each(['', '0', '0,00', '-5', 'ucuz', '12,345', '1.2.3', '10000000'])('%s yazısını kabul etmez', (text) => {
    expect(parseTargetPrice(text)).toBeNull()
  })

  it('kaydedilen hedefi aynı değere geri okur', () => {
    for (const minor of [100, 1999, 18900, 125050]) expect(parseTargetPrice(targetInput(minor))).toBe(minor)
  })
})

describe('bestPrice', () => {
  it('stokta olan en ucuz fiyatı seçer', () => {
    expect(bestPrice([offer(25900), offer(null)], [step(22900)])).toBe(22900)
    expect(bestPrice([offer(9900, { stock_status: 'out_of_stock' })], [step(22900)])).toBe(22900)
    expect(bestPrice([offer(500, { currency: 'USD' })], [])).toBeNull()
    expect(bestPrice(undefined, [])).toBeNull()
  })

  it('canlı aranan mağazanın eski kayıtlı fiyatını saymaz', () => {
    expect(bestPrice([offer(9900, { retailer_name: 'BKM Kitap' })], [step(22900)])).toBe(22900)
  })
})

describe('reachedTargets', () => {
  it('yalnızca okunmamış fiyat bildirimlerini alır', () => {
    const items = [drop(), drop({ id: 'n2', book_id: 'b2', read_at: '2026-12-26T05:00:00Z' }),
      drop({ id: 'n3', book_id: 'b3', kind: 'badge_earned' })]
    expect(reachedTargets(items).map((item) => item.bookId)).toEqual(['b1'])
    expect(reachedTargets(undefined)).toEqual([])
  })

  it('aynı kitabın bildirimlerini en yenisiyle tek kartta toplar', () => {
    const items = [
      drop({ id: 'eski', created_at: '2026-12-24T04:20:00Z', payload: { price_minor: 19900, currency: 'TRY' } }),
      drop({ id: 'yeni' }),
    ]
    expect(reachedTargets(items)).toEqual([
      { bookId: 'b1', ids: ['yeni', 'eski'], priceMinor: 18900, currency: 'TRY', body: items[1].body },
    ])
  })
})
