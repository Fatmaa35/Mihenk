import { useEffect, useRef } from 'react'
import { kitabiBaslat, kitapGosterilsin, type Kitap } from './particleBook'

/**
 * Hero'nun arkasındaki dekoratif parçacık kitabı.
 *
 * Sayfanın yerleşimine karışmaz: kendi katmanında, içeriğin altında durur ve
 * imleç olaylarını yutmaz. WebGL yoksa hiçbir şey çizilmez, sayfa aynı kalır.
 */
export function ParticleBook() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !kitapGosterilsin(window.innerWidth)) return
    let kitap: Kitap | null = null
    // Kuruluşu ilk boyamadan sonraya bırakıyoruz: dekoratif bir katman,
    // sayfanın açılışını geciktirmemeli.
    const kimlik = window.requestAnimationFrame(() => { kitap = kitabiBaslat(canvas) })
    return () => {
      window.cancelAnimationFrame(kimlik)
      kitap?.durdur()
    }
  }, [])

  return <canvas ref={canvasRef} className="lp-hero__kitap" aria-hidden="true" />
}
