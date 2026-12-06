import { describe, expect, it } from 'vitest'
import { AMBIENT_THEMES, SAHNELER, sonrakiAralik, type SoundProfile } from './ambience'

describe('odak ortamları', () => {
  it('her temanın tanımlı bir sahnesi vardır', () => {
    for (const theme of AMBIENT_THEMES) {
      if (theme.sound === 'silent') continue
      expect(SAHNELER[theme.sound], theme.id).toBeDefined()
    }
  })

  it('tema kimlikleri benzersizdir', () => {
    const kimlikler = AMBIENT_THEMES.map((theme) => theme.id)
    expect(new Set(kimlikler).size).toBe(kimlikler.length)
  })

  it('ders sahneleri listenin başında durur', () => {
    const ilkDersDisi = AMBIENT_THEMES.findIndex((theme) => !theme.study)
    const sonDers = AMBIENT_THEMES.map((theme) => Boolean(theme.study)).lastIndexOf(true)
    expect(sonDers).toBeLessThan(ilkDersDisi)
  })

  it('kütüphane masası kalabalık duyulur: sayfa, fısıltı, sandalye', () => {
    const olaylar = SAHNELER['study-hall'].events.map((olay) => olay.kind)
    expect(olaylar).toContain('page')
    expect(olaylar).toContain('murmur')
    expect(olaylar).toContain('chair')
  })

  it('olay aralığı verilen sınırların içinde kalır', () => {
    const olay = { kind: 'page' as const, minGap: 7, maxGap: 22, volume: 0.05 }
    expect(sonrakiAralik(olay, () => 0)).toBe(7)
    expect(sonrakiAralik(olay, () => 1)).toBe(22)
    expect(sonrakiAralik(olay, () => 0.5)).toBe(14.5)
  })

  it('her sahnenin yatağı duyulur ama bastırmaz', () => {
    for (const [ad, sahne] of Object.entries(SAHNELER)) {
      expect(sahne.bed.volume, ad).toBeGreaterThan(0)
      expect(sahne.bed.volume, ad).toBeLessThan(0.2)
      for (const olay of sahne.events) {
        expect(olay.minGap, `${ad}/${olay.kind}`).toBeLessThanOrEqual(olay.maxGap)
        expect(olay.volume, `${ad}/${olay.kind}`).toBeLessThan(0.2)
      }
    }
  })

  it('fotoğrafsız sahneler bilinen listede durur', () => {
    // Fotoğrafı olmayan her sahnenin product-ui.css içinde kendi
    // .focus-theme-<id> kuralı olmalı. Liste burada sabit: yeni bir sahne
    // eklenince test düşer ve CSS'in de yazılması gerektiği hatırlatılır.
    const cssIle = AMBIENT_THEMES
      .filter((theme) => !theme.image)
      .map((theme) => theme.id)
      .sort()
    expect(cssIle).toEqual(['cafe', 'minimal', 'night-desk', 'study-hall', 'train'])
  })

  it('sessiz tema ses motoruna hiç gitmez', () => {
    const sessiz: SoundProfile = 'silent'
    expect(Object.keys(SAHNELER)).not.toContain(sessiz)
  })
})
