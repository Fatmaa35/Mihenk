/**
 * Asistan penceresinin ekrandaki yeri.
 *
 * Pencere sağ kenara sabitlenmişti ve altındaki içeriği kapatıyordu. Artık
 * kullanıcı başlığından tutup istediği yere taşıyabiliyor; yer tarayıcıda
 * saklanıyor, bir dahaki açılışta aynı noktada çıkıyor.
 *
 * Sınırlama mantığı burada ayrı duruyor çünkü asıl kırılgan kısım o: pencere
 * ekran dışına taşınırsa ya da ekran küçülürse başlığı tutulamaz hâle gelir
 * ve kullanıcı pencereyi geri getiremez.
 */

export interface Konum {
  x: number
  y: number
}

export interface Olcu {
  width: number
  height: number
}

const ANAHTAR = 'mihenk-assistant-position'
/** Pencerenin kenardan en az bu kadar içeride kalması sağlanır. */
const KENAR = 8
/** Başlık şeridinin yüksekliği: en azından bu kadarı ekranda kalmalı. */
const TUTAMAK = 44

/** Konumu görünür alanın içine çeker; taşan pencere geri getirilemez olurdu. */
export function konumuSinirla(konum: Konum, olcu: Olcu, ekran: Olcu): Konum {
  const enBuyukX = Math.max(KENAR, ekran.width - olcu.width - KENAR)
  // Altta tamamı değil, başlığı görünsün yeter: uzun pencere kısa ekranda da taşınabilir.
  const enBuyukY = Math.max(KENAR, ekran.height - TUTAMAK)
  return {
    x: Math.min(Math.max(konum.x, KENAR), enBuyukX),
    y: Math.min(Math.max(konum.y, KENAR), enBuyukY),
  }
}

/** Saklanan konumu okur. Bozuk ya da erişilemez depolama boş sayılır. */
export function konumuOku(): Konum | null {
  try {
    const ham = window.localStorage.getItem(ANAHTAR)
    if (!ham) return null
    const veri = JSON.parse(ham) as Partial<Konum>
    if (typeof veri?.x !== 'number' || typeof veri?.y !== 'number') return null
    if (!Number.isFinite(veri.x) || !Number.isFinite(veri.y)) return null
    return { x: veri.x, y: veri.y }
  } catch {
    return null
  }
}

export function konumuYaz(konum: Konum | null): void {
  try {
    if (konum) window.localStorage.setItem(ANAHTAR, JSON.stringify(konum))
    else window.localStorage.removeItem(ANAHTAR)
  } catch {
    /* Gizli sekmede depolama kapalı olabilir; taşıma yine çalışır, kalıcı olmaz. */
  }
}

/** Dar ekranda pencere zaten tam ekran açılıyor; orada taşıma kapalı. */
export function tasinabilirMi(): boolean {
  return typeof window.matchMedia === 'function'
    ? window.matchMedia('(min-width: 761px)').matches
    : true
}
