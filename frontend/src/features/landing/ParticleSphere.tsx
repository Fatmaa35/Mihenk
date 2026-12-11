import { useEffect, useRef } from 'react'
import { kureyiBaslat, type Kure } from './particleSphere'

/**
 * Hero'nun arkasındaki dekoratif küre.
 *
 * Sayfanın yerleşimine karışmaz: kendi katmanında, içeriğin altında durur ve
 * imleç olaylarını yutmaz. WebGL yoksa hiçbir şey çizilmez, sayfa aynı kalır.
 */
export function ParticleSphere() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let kure: Kure | null = null
    // Kuruluşu ilk boyamadan sonraya bırakıyoruz: dekoratif bir katman,
    // sayfanın açılışını geciktirmemeli.
    const kimlik = window.requestAnimationFrame(() => { kure = kureyiBaslat(canvas) })
    return () => {
      window.cancelAnimationFrame(kimlik)
      kure?.durdur()
    }
  }, [])

  return <canvas ref={canvasRef} className="lp-hero__sphere" aria-hidden="true" />
}
