import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './client'
import type { LivePriceStep, RetailOffer } from './offers'

export type PriceAlert = {
  book_id: string
  target_price_minor: number
  currency: string
  is_active: boolean
}

export type AppNotification = {
  id: string
  kind: string
  book_id: string | null
  title: string
  body: string
  created_at: string
  read_at: string | null
  payload?: { price_minor?: number; target_price_minor?: number; currency?: string } | null
}

/** Hedef fiyatına inen bir kitap; aynı kitabın bütün okunmamış bildirimlerini taşır. */
export type ReachedTarget = {
  bookId: string
  ids: string[]
  priceMinor: number | null
  currency: string | null
  body: string
}

export const alertKeys = {
  alerts: ['price-alerts'] as const,
  notifications: ['notifications'] as const,
}

/** Sunucunun kabul ettiği en yüksek hedef: 1.000.000 TL. */
const MAX_TARGET_MINOR = 100_000_000

export function usePriceAlert(bookId: string) {
  return useQuery({
    queryKey: alertKeys.alerts,
    queryFn: () => api<PriceAlert[]>('/me/price-alerts'),
    select: (alerts) => alerts.find((alert) => alert.book_id === bookId && alert.is_active) ?? null,
  })
}

export function useSaveAlert() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ bookId, targetMinor }: { bookId: string; targetMinor: number }) =>
      api<unknown>('/me/price-alerts', {
        method: 'PUT',
        body: JSON.stringify({ book_id: bookId, target_price_minor: targetMinor, currency: 'TRY', is_active: true }),
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: alertKeys.alerts }),
  })
}

export function useRemoveAlert() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (bookId: string) =>
      api<void>(`/me/price-alerts/${encodeURIComponent(bookId)}`, { method: 'DELETE' }),
    onSuccess: () => client.invalidateQueries({ queryKey: alertKeys.alerts }),
  })
}

export function useNotifications() {
  return useQuery({
    queryKey: alertKeys.notifications,
    queryFn: () => api<AppNotification[]>('/me/notifications'),
    staleTime: 60_000,
  })
}

export function useMarkRead() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (ids: string[]) =>
      Promise.all(ids.map((id) => api<unknown>(`/me/notifications/${encodeURIComponent(id)}/read`, { method: 'PUT' }))),
    onSettled: () => client.invalidateQueries({ queryKey: alertKeys.notifications }),
  })
}

/** "189,90", "189.9" ya da "1.250,50" yazısını kuruşa çevirir; anlaşılmıyorsa null. */
export function parseTargetPrice(text: string): number | null {
  const value = text.replace(/[\s₺]/g, '')
  const grouped = /^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(value)
  if (!grouped && !/^\d+([.,]\d{1,2})?$/.test(value)) return null
  const plain = grouped ? value.replace(/\./g, '') : value
  const minor = Math.round(Number(plain.replace(',', '.')) * 100)
  return minor > 0 && minor <= MAX_TARGET_MINOR ? minor : null
}

/** Kayıtlı hedefin yazı alanındaki hali. */
export function targetInput(minor: number): string {
  return minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2).replace('.', ',')
}

/** Stokta olan en ucuz TL fiyatı; canlı aranan mağazada güncel sonuç esas alınır. */
export function bestPrice(offers: RetailOffer[] | undefined, steps: LivePriceStep[]): number | null {
  const live = new Set(steps.map((step) => step.retailer_name))
  const prices = [...steps, ...(offers ?? []).filter((offer) => !live.has(offer.retailer_name))]
    .filter((item) => item.stock_status === 'in_stock' && item.currency === 'TRY')
    .flatMap((item) => (item.price_minor === null ? [] : [item.price_minor]))
  return prices.length > 0 ? Math.min(...prices) : null
}

/** Bugün ekranındaki kartlar: okunmamış fiyat bildirimleri, kitap başına en yenisi. */
export function reachedTargets(notifications: AppNotification[] | undefined): ReachedTarget[] {
  const byBook = new Map<string, ReachedTarget>()
  const unread = (notifications ?? [])
    .filter((item) => item.kind === 'price_drop' && !item.read_at)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
  for (const item of unread) {
    if (!item.book_id) continue
    const known = byBook.get(item.book_id)
    if (known) known.ids.push(item.id)
    else {
      byBook.set(item.book_id, {
        bookId: item.book_id, ids: [item.id], body: item.body,
        priceMinor: item.payload?.price_minor ?? null, currency: item.payload?.currency ?? null,
      })
    }
  }
  return [...byBook.values()]
}
