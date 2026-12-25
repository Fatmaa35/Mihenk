/**
 * Odak ortamları: web'deki fotoğraflı ortamlar ve sesleri
 * (`frontend/src/features/reading/ambience.ts`). Web sesi tarayıcıda üretir;
 * telefonda aynı filtrelerle önceden üretilmiş kısa döngüler çalınır.
 */
export type Scene = {
  id: string
  label: string
  image: number | null
  sound: number | null
}

const room = require('../../../assets/ortam/oda.wav')
const library = require('../../../assets/ortam/kutuphane.wav')
const rain = require('../../../assets/ortam/yagmur.wav')
const forest = require('../../../assets/ortam/orman.wav')
const morning = require('../../../assets/ortam/sabah.wav')
const ocean = require('../../../assets/ortam/deniz.wav')

export const SCENES: Scene[] = [
  { id: 'plain', label: 'Sade', image: null, sound: null },
  { id: 'cozy', label: 'Rahat oda', image: require('../../../assets/ortam/cozy-study.webp'), sound: room },
  { id: 'library', label: 'Sessiz kütüphane', image: require('../../../assets/ortam/quiet-library.webp'), sound: library },
  { id: 'rain', label: 'Yağmurlu pencere', image: require('../../../assets/ortam/rainy-window.webp'), sound: rain },
  { id: 'forest', label: 'Orman', image: require('../../../assets/ortam/forest-retreat.webp'), sound: forest },
  { id: 'sunny', label: 'Güneşli masa', image: require('../../../assets/ortam/sunny-desk.webp'), sound: morning },
  { id: 'sea-sunset', label: 'Gün batımı', image: require('../../../assets/ortam/sea-sunset.webp'), sound: ocean },
  { id: 'cove', label: 'Turkuaz koy', image: require('../../../assets/ortam/turquoise-cove.webp'), sound: ocean },
  { id: 'moon-sea', label: 'Ay ışığı', image: require('../../../assets/ortam/moonlit-sea.webp'), sound: ocean },
]

export function findScene(id: string | null): Scene {
  return SCENES.find((scene) => scene.id === id) ?? SCENES[0]
}
