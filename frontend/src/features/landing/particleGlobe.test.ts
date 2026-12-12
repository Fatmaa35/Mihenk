import { describe, expect, it } from 'vitest'

import {
  BILESEN,
  TUR_IRI,
  TUR_TOZ,
  TUR_YAY,
  VARSAYILAN,
  dugumler,
  kureGosterilsin,
  kureNoktalari,
  kureYuzeyi,
  noktaSayisi,
  yayNoktasi,
} from './particleGlobe'

function uzunluk(p: readonly number[]) {
  return Math.hypot(p[0], p[1], p[2])
}

function noktalar(adet: number) {
  const veri = kureNoktalari(adet)
  return Array.from({ length: adet }, (_, i) => ({
    x: veri[i * BILESEN],
    y: veri[i * BILESEN + 1],
    z: veri[i * BILESEN + 2],
    tohum: veri[i * BILESEN + 3],
    tur: veri[i * BILESEN + 4],
  }))
}

describe('kureYuzeyi', () => {
  it('noktaları birim kürenin yüzeyine koyar', () => {
    for (let i = 0; i < 300; i += 1) {
      expect(uzunluk(kureYuzeyi(i, 300))).toBeCloseTo(1, 5)
    }
  })

  it('tek bir kuşakta toplamaz', () => {
    let ust = 0
    for (let i = 0; i < 600; i += 1) if (kureYuzeyi(i, 600)[1] > 0) ust += 1
    expect(ust).toBeGreaterThan(260)
    expect(ust).toBeLessThan(340)
  })

  it('kaymayla ikinci bir küme verir', () => {
    expect(kureYuzeyi(5, 50, 0.17)).not.toEqual(kureYuzeyi(5, 50, 0.5))
  })
})

describe('yayNoktasi', () => {
  it('uçlarda düğümlerin kendisini verir', () => {
    const a = kureYuzeyi(1, 16)
    const b = kureYuzeyi(9, 16)
    expect(yayNoktasi(a, b, 0)).toEqual(a)
    for (let e = 0; e < 3; e += 1) expect(yayNoktasi(a, b, 1)[e]).toBeCloseTo(b[e], 6)
  })

  it('ara noktaları yüzeyde tutar', () => {
    // Doğrusal ara değer kürenin içinden geçiyor; yay yüzeyden kopmamalı.
    const a = kureYuzeyi(2, 16)
    const b = kureYuzeyi(11, 16)
    for (const t of [0.1, 0.25, 0.5, 0.75, 0.9]) {
      expect(uzunluk(yayNoktasi(a, b, t))).toBeCloseTo(1, 5)
    }
  })

  it('çakışık düğümlerde bölmeye düşmez', () => {
    const a = kureYuzeyi(3, 16)
    expect(yayNoktasi(a, a, 0.5).every(Number.isFinite)).toBe(true)
  })
})

describe('kureNoktalari', () => {
  it('istenen sayıda nokta üretir', () => {
    expect(kureNoktalari(800)).toHaveLength(800 * BILESEN)
  })

  it('her noktaya geçerli bir tür verir', () => {
    expect(new Set(noktalar(2000).map((n) => n.tur))).toEqual(new Set([TUR_TOZ, TUR_YAY, TUR_IRI]))
  })

  it('bütün noktaları kürenin yüzeyinde tutar', () => {
    // Yaylara eklenen dağılma sonrası yeniden birimleştirme yapılmazsa
    // noktalar yüzeyden kopup küre bulanıklaşıyor.
    for (const n of noktalar(2000)) expect(uzunluk([n.x, n.y, n.z])).toBeCloseTo(1, 4)
  })

  it('her diziyi baştan sona doldurur', () => {
    // Yay sayısı noktaları tam bölmediğinde dizinin sonu sıfır kalıyordu;
    // o noktalar kürenin merkezinde tek bir leke oluşturuyor.
    const son = noktalar(1234).at(-1)!
    expect(uzunluk([son.x, son.y, son.z])).toBeCloseTo(1, 4)
  })

  it('noktaların çoğunu toza ayırır', () => {
    const liste = noktalar(2000)
    const toz = liste.filter((n) => n.tur === TUR_TOZ).length
    expect(toz / liste.length).toBeGreaterThan(0.55)
  })

  it('tohumu [0,1) aralığında tutar', () => {
    // Tohum hem nokta boyutunu hem palet indisini belirliyor; aralık dışına
    // çıkarsa noktalar kaybolur ya da hep aynı rengi alır.
    for (const n of noktalar(1500)) {
      expect(n.tohum).toBeGreaterThanOrEqual(0)
      expect(n.tohum).toBeLessThan(1)
    }
  })

  it('paletin beş rengini de kullanır', () => {
    const kod = new Set(noktalar(2000).map((n) => Math.floor(n.tohum * 5)))
    expect(kod).toEqual(new Set([0, 1, 2, 3, 4]))
  })
})

describe('dugumler', () => {
  it('düğümleri yüzeye dağıtır', () => {
    const liste = dugumler()
    expect(liste.length).toBeGreaterThan(8)
    for (const d of liste) expect(uzunluk(d)).toBeCloseTo(1, 5)
  })
})

describe('noktaSayisi', () => {
  it('dar ekranda yükü azaltır', () => {
    expect(noktaSayisi(900)).toBeLessThan(noktaSayisi(1200))
    expect(noktaSayisi(1200)).toBeLessThan(noktaSayisi(1600))
  })

  it('geniş ekranda tabanı korur', () => {
    expect(noktaSayisi(1600)).toBe(VARSAYILAN.nokta)
  })
})

describe('kureGosterilsin', () => {
  it('dar ekranda efekti hiç başlatmaz', () => {
    expect(kureGosterilsin(390)).toBe(false)
    expect(kureGosterilsin(759)).toBe(false)
  })

  it('geniş ekranda çizer', () => {
    expect(kureGosterilsin(1360)).toBe(true)
  })
})
