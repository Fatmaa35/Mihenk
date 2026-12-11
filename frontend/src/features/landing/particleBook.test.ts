import { describe, expect, it } from 'vitest'

import {
  BILESEN,
  TUR_BANT,
  TUR_SIRT,
  TUR_UCUSAN,
  VARSAYILAN,
  kitapGosterilsin,
  kitapNoktalari,
  noktaSayisi,
  sirtlar,
} from './particleBook'

function noktalar(adet: number) {
  const veri = kitapNoktalari(adet)
  return Array.from({ length: adet }, (_, i) => ({
    x: veri[i * BILESEN],
    y: veri[i * BILESEN + 1],
    z: veri[i * BILESEN + 2],
    tohum: veri[i * BILESEN + 3],
    tur: veri[i * BILESEN + 4],
  }))
}

describe('sirtlar', () => {
  it('rafı baştan sona doldurur', () => {
    const raf = sirtlar()
    expect(raf.length).toBeGreaterThan(10)
    for (let i = 1; i < raf.length; i += 1) {
      // Sırtlar üst üste binmemeli: aradaki boşluk iki yarı genişlikten fazla.
      const aralik = raf[i].x - raf[i - 1].x
      expect(aralik).toBeGreaterThan((raf[i].en + raf[i - 1].en) / 2)
    }
  })

  it('soldan sağa yükselir', () => {
    // Sol altta madde işaretli metin var; raf orada alçak kalmazsa sırtlar
    // yazının arkasına giriyor.
    const raf = sirtlar()
    const orta = Math.floor(raf.length / 2)
    const sol = raf.slice(0, orta).reduce((t, k) => t + k.boy, 0) / orta
    const sag = raf.slice(orta).reduce((t, k) => t + k.boy, 0) / (raf.length - orta)
    expect(sag).toBeGreaterThan(sol * 1.5)
  })

  it('her sırtı tek bir ölçü aralığında tutar', () => {
    for (const k of sirtlar()) {
      expect(k.en).toBeGreaterThan(0)
      expect(k.boy).toBeGreaterThan(0)
      expect(k.boy).toBeLessThanOrEqual(1)
    }
  })
})

describe('kitapNoktalari', () => {
  it('istenen sayıda nokta üretir', () => {
    expect(kitapNoktalari(500)).toHaveLength(500 * BILESEN)
  })

  it('her noktaya geçerli bir tür verir', () => {
    const turler = new Set(noktalar(1200).map((n) => n.tur))
    expect(turler).toEqual(new Set([TUR_SIRT, TUR_BANT, TUR_UCUSAN]))
  })

  it('noktaların çoğunu sırtlara ayırır', () => {
    const liste = noktalar(1200)
    const ucusan = liste.filter((n) => n.tur === TUR_UCUSAN).length
    expect(ucusan / liste.length).toBeLessThan(0.12)
  })

  it('sırtları raf tabanının üzerinde tutar', () => {
    // Negatif y rafın altına taşmak demek; maske orayı kesiyor ve kitaplar
    // zemine gömülmüş görünüyor.
    for (const n of noktalar(1200)) {
      if (n.tur === TUR_UCUSAN) continue
      expect(n.y).toBeGreaterThanOrEqual(0)
      expect(n.y).toBeLessThanOrEqual(1)
    }
  })

  it('bant noktalarını sırtın ortasında toplamaz', () => {
    // Künye şeritleri sırtın üst ve alt üçte birinde; ortada toplanırlarsa
    // kitap sırtı değil, tek bir şerit görünüyor.
    const bant = noktalar(2000).filter((n) => n.tur === TUR_BANT)
    expect(bant.length).toBeGreaterThan(0)
    const ortada = bant.filter((n) => n.y > 0.42 && n.y < 0.52).length
    expect(ortada / bant.length).toBeLessThan(0.25)
  })

  it('uçuşanları sırtların üzerinden başlatır', () => {
    const liste = noktalar(1200)
    const enUzun = Math.max(...liste.filter((n) => n.tur !== TUR_UCUSAN).map((n) => n.y))
    for (const n of liste.filter((n) => n.tur === TUR_UCUSAN)) {
      expect(n.y).toBeGreaterThanOrEqual(enUzun)
    }
  })

  it('tohumu [0,1) aralığında tutar', () => {
    // Negatif tohum vertex shader'da negatif gl_PointSize demek; o noktalar
    // hiç çizilmez.
    for (const n of noktalar(800)) {
      expect(n.tohum).toBeGreaterThanOrEqual(0)
      expect(n.tohum).toBeLessThan(1)
    }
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

describe('kitapGosterilsin', () => {
  it('dar ekranda efekti hiç başlatmaz', () => {
    expect(kitapGosterilsin(390)).toBe(false)
    expect(kitapGosterilsin(759)).toBe(false)
  })

  it('geniş ekranda çizer', () => {
    expect(kitapGosterilsin(1360)).toBe(true)
  })
})
