/** Web'deki "Bugün" sayfasıyla aynı saat aralıkları. */
export function greeting(date = new Date()): string {
  const hour = date.getHours()
  if (hour < 6) return 'İyi geceler'
  if (hour < 12) return 'Günaydın'
  if (hour < 18) return 'Selam'
  return 'İyi akşamlar'
}

export function firstName(displayName: string | undefined): string {
  return (displayName ?? '').trim().split(/\s+/)[0]
}
