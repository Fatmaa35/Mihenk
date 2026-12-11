import { describe, expect, it } from 'vitest'

import { VARSAYILAN, kureMerkezi, kureNoktalari, noktaSayisi } from './particleSphere'

describe('kureNoktalari', () => {
  it('istenen sayıda nokta üretir', () => {
    expect(kureNoktalari(500)).toHaveLength(500 * 4)
  })

  it('noktaları birim kürenin yüzeyine dağıtır', () => {
    const veri = kureNoktalari(400)
    for (let i = 0; i < 400; i += 1) {
      const x = veri[i * 4]
      const y = veri[i * 4 + 1]
      const z = veri[i * 4 + 2]
      expect(Math.hypot(x, y, z)).toBeCloseTo(1, 5)
    }
  })

  it('tohumu [0,1) aralığında tutar', () => {
    // Negatif tohum vertex shader'da negatif gl_PointSize demek; o noktalar
    // hiç çizilmiyordu.
    const veri = kureNoktalari(400)
    for (let i = 0; i < 400; i += 1) {
      const tohum = veri[i * 4 + 3]
      expect(tohum).toBeGreaterThanOrEqual(0)
      expect(tohum).toBeLessThan(1)
    }
  })

  it('noktaları tek bir kuşakta toplamaz', () => {
    const veri = kureNoktalari(600)
    let ustYari = 0
    for (let i = 0; i < 600; i += 1) if (veri[i * 4 + 1] > 0) ustYari += 1
    expect(ustYari).toBeGreaterThan(250)
    expect(ustYari).toBeLessThan(350)
  })
})

describe('noktaSayisi', () => {
  it('dar ekranda yükü azaltır', () => {
    expect(noktaSayisi(390)).toBeLessThan(noktaSayisi(900))
    expect(noktaSayisi(900)).toBeLessThan(noktaSayisi(1440))
  })

  it('geniş ekranda tabanı korur', () => {
    expect(noktaSayisi(1440)).toBe(VARSAYILAN.nokta)
  })
})

describe('kureMerkezi', () => {
  it('sütunlar alt alta dizilince küreyi ortalar', () => {
    expect(kureMerkezi(600)).toEqual([0, 0])
  })

  it('geniş ekranda küreyi metnin dışına kaydırır', () => {
    expect(kureMerkezi(1360)[0]).toBeGreaterThan(0)
  })
})
