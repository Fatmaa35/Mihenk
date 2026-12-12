import { useEffect, useRef } from 'react'
import { kureyiBaslat, kureGosterilsin, type Kure } from './particleGlobe'

/**
 * Hero'nun arkasındaki dekoratif parçacık küresi.
 *
 * Sayfanın yerleşimine karışmaz: kendi katmanında, içeriğin altında durur ve
 * imleç olaylarını yutmaz. WebGL yoksa hiçbir şey çizilmez, sayfa aynı kalır.
 */
export function ParticleGlobe() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !kureGosterilsin(window.innerWidth)) return
    let kure: Kure | null = null
    // Kuruluşu ilk boyamadan sonraya bırakıyoruz: dekoratif bir katman,
    // sayfanın açılışını geciktirmemeli.
    const kimlik = window.requestAnimationFrame(() => { kure = kureyiBaslat(canvas) })
    return () => {
      window.cancelAnimationFrame(kimlik)
      kure?.durdur()
    }
  }, [])

  return <canvas ref={canvasRef} className="lp-hero__kure" aria-hidden="true" />
}
