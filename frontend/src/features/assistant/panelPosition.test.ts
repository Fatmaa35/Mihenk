import { describe, expect, it } from 'vitest'
import { konumuSinirla } from './panelPosition'

const olcu = { width: 440, height: 640 }
const ekran = { width: 1280, height: 800 }

describe('asistan penceresinin konumu', () => {
  it('serbest bir noktayı olduğu gibi bırakır', () => {
    expect(konumuSinirla({ x: 300, y: 120 }, olcu, ekran)).toEqual({ x: 300, y: 120 })
  })

  it('sol ve üst kenardan dışarı çıkmaz', () => {
    expect(konumuSinirla({ x: -500, y: -500 }, olcu, ekran)).toEqual({ x: 8, y: 8 })
  })

  it('sağ kenarda pencerenin tamamı içeride kalır', () => {
    const { x } = konumuSinirla({ x: 9999, y: 100 }, olcu, ekran)
    expect(x + olcu.width).toBeLessThanOrEqual(ekran.width)
  })

  it('altta başlık görünür kalır; pencere ekrandan uzun olsa bile', () => {
    const uzun = { width: 440, height: 2000 }
    const { y } = konumuSinirla({ x: 100, y: 9999 }, uzun, ekran)
    expect(y).toBeLessThan(ekran.height)
    expect(ekran.height - y).toBeGreaterThanOrEqual(44)
  })

  it('ekran pencereden darsa yine de tutulabilir bir nokta verir', () => {
    const dar = { width: 320, height: 500 }
    const konum = konumuSinirla({ x: 200, y: 200 }, olcu, dar)
    expect(konum.x).toBeGreaterThanOrEqual(8)
    expect(konum.y).toBeGreaterThanOrEqual(8)
    expect(konum.y).toBeLessThan(dar.height)
  })
})
