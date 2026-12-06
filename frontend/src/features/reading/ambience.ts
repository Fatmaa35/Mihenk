/**
 * Odak modundaki ortam sesleri.
 *
 * Eskiden her ortam tek bir gürültü yatağıydı: filtrelenmiş beyaz gürültü,
 * sabit ses seviyesi. Yağmur bu şekilde inandırıcı, ama "kütüphane masası"
 * değil. Bir kütüphaneyi kütüphane yapan şey sürekli uğultu değil, arada
 * duyulan sayfa, sandalye, uzaktan fısıltı.
 *
 * Bu yüzden her sahne iki katmandan oluşuyor: sürekli bir yatak ve üstüne
 * rastgele aralıklarla düşen kısa olaylar. Hepsi Web Audio ile üretiliyor;
 * ses dosyası indirilmiyor, paket büyümüyor, lisans sorunu çıkmıyor.
 */

export type SoundProfile =
  | 'silent' | 'room' | 'rain' | 'library' | 'forest' | 'morning' | 'ocean'
  | 'study-hall' | 'cafe' | 'train' | 'night-desk'

type OlayTuru = 'page' | 'murmur' | 'chair' | 'step' | 'cup' | 'spoon' | 'steam' | 'clack' | 'tick'

interface Yatak {
  /** Gürültü karakteri: beyaz daha tiz, kahverengi daha derin durur. */
  noise: 'white' | 'brown'
  type: BiquadFilterType
  frequency: number
  volume: number
  /** Yavaş dalgalanma: deniz ve tren gibi ritmi olan sahnelerde kullanılır. */
  modulation?: number
  modulationHz?: number
}

interface Olay {
  kind: OlayTuru
  /** İki olay arasındaki en kısa ve en uzun süre (saniye). */
  minGap: number
  maxGap: number
  volume: number
}

export interface Sahne {
  bed: Yatak
  events: Olay[]
}

const SESSIZ_YATAK: Yatak = { noise: 'brown', type: 'lowpass', frequency: 400, volume: 0.03 }

export const SAHNELER: Record<Exclude<SoundProfile, 'silent'>, Sahne> = {
  rain: { bed: { noise: 'white', type: 'bandpass', frequency: 2600, volume: 0.115 }, events: [] },
  forest: {
    bed: { noise: 'brown', type: 'lowpass', frequency: 950, volume: 0.075 },
    events: [{ kind: 'step', minGap: 14, maxGap: 40, volume: 0.03 }],
  },
  library: { bed: { noise: 'brown', type: 'lowpass', frequency: 380, volume: 0.035 }, events: [] },
  room: { bed: { noise: 'brown', type: 'lowpass', frequency: 720, volume: 0.048 }, events: [] },
  morning: { bed: { noise: 'brown', type: 'lowpass', frequency: 1100, volume: 0.042 }, events: [] },
  ocean: {
    bed: { noise: 'brown', type: 'lowpass', frequency: 680, volume: 0.075, modulation: 0.032, modulationHz: 0.11 },
    events: [],
  },
  // Kalabalık bir okuma salonu: uğultu alçak, hayat olaylarda.
  'study-hall': {
    bed: { ...SESSIZ_YATAK, frequency: 420, volume: 0.034 },
    events: [
      { kind: 'page', minGap: 7, maxGap: 22, volume: 0.05 },
      { kind: 'murmur', minGap: 11, maxGap: 34, volume: 0.03 },
      { kind: 'chair', minGap: 25, maxGap: 70, volume: 0.035 },
      { kind: 'step', minGap: 18, maxGap: 55, volume: 0.028 },
    ],
  },
  cafe: {
    bed: { noise: 'brown', type: 'lowpass', frequency: 900, volume: 0.055 },
    events: [
      { kind: 'murmur', minGap: 5, maxGap: 14, volume: 0.045 },
      { kind: 'cup', minGap: 12, maxGap: 32, volume: 0.03 },
      { kind: 'spoon', minGap: 16, maxGap: 48, volume: 0.022 },
      { kind: 'steam', minGap: 40, maxGap: 110, volume: 0.035 },
    ],
  },
  train: {
    bed: { noise: 'brown', type: 'lowpass', frequency: 320, volume: 0.085, modulation: 0.02, modulationHz: 0.5 },
    events: [{ kind: 'clack', minGap: 1.6, maxGap: 2.1, volume: 0.05 }],
  },
  'night-desk': {
    bed: { ...SESSIZ_YATAK, frequency: 300, volume: 0.026 },
    events: [
      { kind: 'tick', minGap: 1, maxGap: 1, volume: 0.016 },
      { kind: 'page', minGap: 25, maxGap: 80, volume: 0.035 },
    ],
  },
}

/** Olayın filtre ve zarf ayarları: her biri kısa bir gürültü patlaması. */
const OLAY_SESI: Record<OlayTuru, { type: BiquadFilterType; frequency: number; attack: number; decay: number; noise: 'white' | 'brown' }> = {
  page: { type: 'highpass', frequency: 1800, attack: 0.01, decay: 0.22, noise: 'white' },
  murmur: { type: 'bandpass', frequency: 520, attack: 0.5, decay: 1.6, noise: 'brown' },
  chair: { type: 'lowpass', frequency: 420, attack: 0.02, decay: 0.5, noise: 'brown' },
  step: { type: 'lowpass', frequency: 260, attack: 0.01, decay: 0.18, noise: 'brown' },
  cup: { type: 'highpass', frequency: 2400, attack: 0.004, decay: 0.3, noise: 'white' },
  spoon: { type: 'highpass', frequency: 3600, attack: 0.003, decay: 0.16, noise: 'white' },
  steam: { type: 'bandpass', frequency: 3200, attack: 0.08, decay: 0.9, noise: 'white' },
  clack: { type: 'lowpass', frequency: 700, attack: 0.004, decay: 0.12, noise: 'brown' },
  tick: { type: 'bandpass', frequency: 2000, attack: 0.002, decay: 0.05, noise: 'white' },
}

/** Bir sonraki olaya kaç saniye kaldığı. Ayrı durur ki test edilebilsin. */
export function sonrakiAralik(olay: Olay, rastgele: () => number = Math.random): number {
  return olay.minGap + rastgele() * (olay.maxGap - olay.minGap)
}

function gurultuDoldur(samples: Float32Array, noise: 'white' | 'brown'): void {
  let last = 0
  for (let index = 0; index < samples.length; index += 1) {
    const white = Math.random() * 2 - 1
    last = noise === 'white' ? white : (last + 0.025 * white) / 1.025
    samples[index] = last
  }
}

export interface Ortam {
  stop: () => void
}

/**
 * Sahneyi çalmaya başlar ve durdurma işlevini döndürür.
 *
 * Tarayıcı Web Audio desteklemiyorsa sessizce vazgeçer: ortam sesi olmadan da
 * sayaç çalışmalı.
 */
export function ortamiBaslat(profile: SoundProfile): Ortam | null {
  if (profile === 'silent') return null
  const AudioContextClass = window.AudioContext
    || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AudioContextClass) return null

  const sahne = SAHNELER[profile]
  const context = new AudioContextClass()
  const sampleRate = context.sampleRate

  const yatakBuffer = context.createBuffer(1, sampleRate * 3, sampleRate)
  gurultuDoldur(yatakBuffer.getChannelData(0), sahne.bed.noise)

  const source = context.createBufferSource()
  const filter = context.createBiquadFilter()
  const gain = context.createGain()
  source.buffer = yatakBuffer
  source.loop = true
  filter.type = sahne.bed.type
  filter.frequency.value = sahne.bed.frequency
  gain.gain.value = sahne.bed.volume
  source.connect(filter).connect(gain).connect(context.destination)

  const lfo = sahne.bed.modulation ? context.createOscillator() : null
  const lfoDepth = sahne.bed.modulation ? context.createGain() : null
  if (lfo && lfoDepth && sahne.bed.modulation) {
    lfo.type = 'sine'
    lfo.frequency.value = sahne.bed.modulationHz ?? 0.11
    lfoDepth.gain.value = sahne.bed.modulation
    lfo.connect(lfoDepth).connect(gain.gain)
    lfo.start()
  }
  source.start()
  void context.resume()

  // Olaylar kendi zamanlayıcılarıyla düşer; her biri bitince kendini siler.
  const zamanlayicilar: number[] = []
  const olayCal = (olay: Olay) => {
    const ses = OLAY_SESI[olay.kind]
    const sure = ses.attack + ses.decay
    const buffer = context.createBuffer(1, Math.ceil(sampleRate * sure), sampleRate)
    gurultuDoldur(buffer.getChannelData(0), ses.noise)
    const olaySource = context.createBufferSource()
    const olayFilter = context.createBiquadFilter()
    const olayGain = context.createGain()
    olaySource.buffer = buffer
    olayFilter.type = ses.type
    olayFilter.frequency.value = ses.frequency
    const now = context.currentTime
    olayGain.gain.setValueAtTime(0.0001, now)
    olayGain.gain.exponentialRampToValueAtTime(Math.max(olay.volume, 0.0002), now + ses.attack)
    olayGain.gain.exponentialRampToValueAtTime(0.0001, now + sure)
    olaySource.connect(olayFilter).connect(olayGain).connect(context.destination)
    olaySource.start()
    olaySource.stop(now + sure)
  }

  for (const olay of sahne.events) {
    const planla = () => {
      const kimlik = window.setTimeout(() => {
        try { olayCal(olay) } catch { /* bağlam kapanmış olabilir */ }
        planla()
      }, sonrakiAralik(olay) * 1000)
      zamanlayicilar.push(kimlik)
    }
    planla()
  }

  return {
    stop: () => {
      for (const kimlik of zamanlayicilar) window.clearTimeout(kimlik)
      try { lfo?.stop() } catch { /* zaten durdu */ }
      try { source.stop() } catch { /* zaten durdu */ }
      void context.close()
    },
  }
}

export type ThemeId =
  | 'cozy' | 'rain' | 'library' | 'forest' | 'minimal' | 'sunny'
  | 'sea-sunset' | 'cove' | 'moon-sea'
  | 'study-hall' | 'cafe' | 'train' | 'night-desk'

export interface AmbientTheme {
  id: ThemeId
  label: string
  icon: string
  /** Fotoğrafı olmayan sahneler CSS ile çizilir; ikisi de desteklenir. */
  image?: string
  sound: SoundProfile
  /** Ders çalışma için düşünülmüş sahneler listede önce gruplanır. */
  study?: boolean
}

export const AMBIENT_THEMES: AmbientTheme[] = [
  { id: 'cozy', label: 'Rahat çalışma odası', icon: '🪴', image: '/static/themes/cozy-study.webp', sound: 'room', study: true },
  { id: 'study-hall', label: 'Kütüphane masası', icon: '📖', sound: 'study-hall', study: true },
  { id: 'cafe', label: 'Kafe köşesi', icon: '☕', sound: 'cafe', study: true },
  { id: 'night-desk', label: 'Gece masası', icon: '🌃', sound: 'night-desk', study: true },
  { id: 'train', label: 'Tren penceresi', icon: '🚆', sound: 'train', study: true },
  { id: 'library', label: 'Sessiz kütüphane', icon: '📚', image: '/static/themes/quiet-library.webp', sound: 'library', study: true },
  { id: 'rain', label: 'Yağmurlu pencere', icon: '🌧️', image: '/static/themes/rainy-window.webp', sound: 'rain' },
  { id: 'forest', label: 'Doğa ve orman', icon: '🌲', image: '/static/themes/forest-retreat.webp', sound: 'forest' },
  { id: 'minimal', label: 'Minimal koyu', icon: '◐', sound: 'silent' },
  { id: 'sunny', label: 'Güneşli masa', icon: '☀️', image: '/static/themes/sunny-desk.webp', sound: 'morning' },
  { id: 'sea-sunset', label: 'Gün batımı sahili', icon: '🌅', image: '/static/themes/sea-sunset.webp', sound: 'ocean' },
  { id: 'cove', label: 'Turkuaz koy', icon: '🏝️', image: '/static/themes/turquoise-cove.webp', sound: 'ocean' },
  { id: 'moon-sea', label: 'Ay ışıklı deniz', icon: '🌙', image: '/static/themes/moonlit-sea.webp', sound: 'ocean' },
]
