/**
 * Tanıtım sayfasının arka planındaki parçacık küresi.
 *
 * Kütüphane kullanılmıyor: efekt tek bir çizim çağrısı ve tek bir shader
 * çifti. three.js bu iş için paket bütçesinin üç katı yer kaplardı ve
 * sunduğu sahne, ışık, model yükleme gibi kolaylıkların hiçbiri burada
 * kullanılmayacaktı.
 *
 * Nokta konumları GPU'ya bir kez gönderilir ve bir daha değişmez. Dönme ve
 * imleç itmesi vertex shader içinde, her kare yeniden hesaplanır; böylece
 * JavaScript tarafında kare başına iş kalmaz.
 */

export interface KureAyarlari {
  /** Nokta sayısı. Dar ekranda düşürülür. */
  nokta: number
  /** İmlecin ittiği yarıçap (NDC birimi). */
  etkiYaricapi: number
  /** Kürenin ekrandaki merkezi (NDC). Sağa kaydırınca metnin altından çıkar. */
  merkez: [number, number]
  /** İtme gücü. */
  itmeGucu: number
}

export const VARSAYILAN: KureAyarlari = {
  nokta: 2600,
  etkiYaricapi: 0.42,
  itmeGucu: 0.085,
  merkez: [0.34, 0.02],
}

/** Dar ekranda sütunlar alt alta dizildiği için küre ortada kalmalı. */
export function kureMerkezi(genislik: number, taban = VARSAYILAN.merkez): [number, number] {
  return genislik < 760 ? [0, 0] : taban
}

/**
 * Noktaları küre yüzeyine eşit aralıklı dağıtır (Fibonacci spirali).
 *
 * Rastgele dağıtım kutuplarda yığılma yapar ve küre dönerken bu yığılma
 * gözle görülür; bu yöntem düzgün bir yüzey verir.
 */
export function kureNoktalari(adet: number): Float32Array {
  const veri = new Float32Array(adet * 4)
  const altinAci = Math.PI * (3 - Math.sqrt(5))
  for (let i = 0; i < adet; i += 1) {
    const y = 1 - (i / Math.max(adet - 1, 1)) * 2
    const halka = Math.sqrt(Math.max(1 - y * y, 0))
    const aci = altinAci * i
    veri[i * 4] = Math.cos(aci) * halka
    veri[i * 4 + 1] = y
    veri[i * 4 + 2] = Math.sin(aci) * halka
    // Dördüncü bileşen tohum: nokta boyutu ve parlaklık biraz değişsin,
    // yoksa yüzey ölü bir ızgara gibi görünüyor.
    const ham = Math.sin(i * 12.9898) * 43758.5453
    veri[i * 4 + 3] = ham - Math.floor(ham)
  }
  return veri
}

/** Dar ekranda nokta sayısı düşürülür: aynı yoğunluk telefonda ısıtıyor. */
export function noktaSayisi(genislik: number, taban = VARSAYILAN.nokta): number {
  if (genislik < 640) return Math.round(taban * 0.35)
  if (genislik < 1024) return Math.round(taban * 0.6)
  return taban
}

export function hareketAzaltilsin(): boolean {
  return typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

const VERTEX = `
attribute vec4 konum;
uniform float zaman;
uniform vec2 imlec;
uniform float imlecGucu;
uniform float enBoy;
uniform float olcek;
uniform float pikselOrani;
uniform float etkiYaricapi;
uniform float itmeGucu;
uniform vec2 merkez;
varying float vDerinlik;
varying float vTohum;

void main() {
  float a = zaman * 0.08;
  float s = sin(a), c = cos(a);
  // Y ekseni etrafında yavaş dönüş, sonra hafif eğim: küre düz bir daire
  // gibi değil, hacimli görünsün.
  vec3 p = vec3(konum.x * c - konum.z * s, konum.y, konum.x * s + konum.z * c);
  p = vec3(p.x, p.y * 0.94 - p.z * 0.17, p.z * 0.94 + p.y * 0.17);

  p.z += 3.0;
  float perspektif = 1.0 / p.z;
  vec2 ndc = vec2(p.x / enBoy, p.y) * perspektif * olcek + merkez;

  // İmleç itmesi: yalnızca ekran düzleminde ve yarıçapla sınırlı. Noktanın
  // kendi durumu tutulmuyor; imleç uzaklaştıkça etki kendiliğinden sıfıra
  // iniyor, dönüş için ayrıca yay hesabı gerekmiyor.
  vec2 fark = ndc - imlec;
  float uzaklik = length(fark);
  float etki = (1.0 - smoothstep(0.0, etkiYaricapi, uzaklik)) * imlecGucu;
  ndc += normalize(fark + vec2(1e-5)) * etki * itmeGucu;

  gl_Position = vec4(ndc, 0.0, 1.0);
  gl_PointSize = (2.2 + konum.w * 1.7) * perspektif * 4.6 * pikselOrani;
  vDerinlik = perspektif;
  vTohum = konum.w;
}
`

const FRAGMENT = `
precision mediump float;
uniform vec3 renkYakin;
uniform vec3 renkUzak;
uniform float gorunurluk;
varying float vDerinlik;
varying float vTohum;

void main() {
  // Kare nokta yerine yumuşak daire: kenarları sert nokta ızgara gibi duruyor.
  float d = length(gl_PointCoord - vec2(0.5));
  float alfa = 1.0 - smoothstep(0.12, 0.5, d);
  if (alfa <= 0.001) discard;
  float yakinlik = clamp((vDerinlik - 0.25) * 2.2, 0.0, 1.0);
  vec3 renk = mix(renkUzak, renkYakin, yakinlik);
  gl_FragColor = vec4(renk, alfa * gorunurluk * (0.62 + yakinlik * 0.38) * (0.78 + vTohum * 0.22));
}
`

function shaderDerle(gl: WebGLRenderingContext, tur: number, kaynak: string): WebGLShader | null {
  const shader = gl.createShader(tur)
  if (!shader) return null
  gl.shaderSource(shader, kaynak)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    // Sessizce vazgeçmek, efektin neden görünmediğini bulmayı imkânsız
    // kılıyordu: sebebi en azından konsola yazalım.
    console.warn('[kure] shader derlenmedi:', gl.getShaderInfoLog(shader))
    gl.deleteShader(shader)
    return null
  }
  return shader
}

export interface Kure {
  durdur: () => void
}

/**
 * Küreyi verilen canvas üzerinde başlatır.
 *
 * WebGL yoksa ya da shader derlenmezse null döner: efekt dekoratif, yokluğu
 * sayfayı etkilememeli.
 */
export function kureyiBaslat(canvas: HTMLCanvasElement, ayar: KureAyarlari = VARSAYILAN): Kure | null {
  const gl = (canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: false })
    || canvas.getContext('experimental-webgl')) as WebGLRenderingContext | null
  if (!gl) return null

  const vs = shaderDerle(gl, gl.VERTEX_SHADER, VERTEX)
  const fs = shaderDerle(gl, gl.FRAGMENT_SHADER, FRAGMENT)
  const program = gl.createProgram()
  if (!vs || !fs || !program) return null
  gl.attachShader(program, vs); gl.attachShader(program, fs); gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('[kure] program bağlanmadı:', gl.getProgramInfoLog(program))
    return null
  }
  gl.useProgram(program)

  const adet = noktaSayisi(window.innerWidth, ayar.nokta)
  const veri = kureNoktalari(adet)
  const tampon = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, tampon)
  gl.bufferData(gl.ARRAY_BUFFER, veri, gl.STATIC_DRAW)
  const konum = gl.getAttribLocation(program, 'konum')
  gl.enableVertexAttribArray(konum)
  gl.vertexAttribPointer(konum, 4, gl.FLOAT, false, 0, 0)

  const u = (ad: string) => gl.getUniformLocation(program, ad)
  const uZaman = u('zaman'), uImlec = u('imlec'), uImlecGucu = u('imlecGucu')
  const uEnBoy = u('enBoy'), uOlcek = u('olcek'), uPiksel = u('pikselOrani')
  const uYaricap = u('etkiYaricapi'), uItme = u('itmeGucu'), uMerkez = u('merkez')
  const uYakin = u('renkYakin'), uUzak = u('renkUzak'), uGorunur = u('gorunurluk')

  gl.enable(gl.BLEND)
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
  gl.uniform1f(uYaricap, ayar.etkiYaricapi)
  gl.uniform1f(uItme, ayar.itmeGucu)
  gl.uniform1f(uOlcek, 2.1)

  const renkleriOku = () => {
    const stil = getComputedStyle(document.documentElement)
    const oku = (ad: string, yedek: [number, number, number]) => {
      const ham = stil.getPropertyValue(ad).trim()
      const m = ham.match(/^#([0-9a-f]{6})$/i)
      if (!m) return yedek
      const n = parseInt(m[1], 16)
      return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255] as [number, number, number]
    }
    const yakin = oku('--accent', [0.42, 0.37, 0.92])
    const uzak = oku('--ink-2', [0.45, 0.47, 0.55])
    gl.uniform3fv(uYakin, yakin)
    gl.uniform3fv(uUzak, uzak)
  }
  renkleriOku()
  const temaIzleyici = new MutationObserver(renkleriOku)
  temaIzleyici.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] })

  let genislik = 0, yukseklik = 0
  const olcule = () => {
    const oran = Math.min(window.devicePixelRatio || 1, 2)
    const kutu = canvas.getBoundingClientRect()
    genislik = Math.max(Math.round(kutu.width * oran), 1)
    yukseklik = Math.max(Math.round(kutu.height * oran), 1)
    canvas.width = genislik; canvas.height = yukseklik
    gl.viewport(0, 0, genislik, yukseklik)
    gl.uniform1f(uEnBoy, kutu.width / Math.max(kutu.height, 1))
    gl.uniform1f(uPiksel, oran)
    const [mx, my] = kureMerkezi(kutu.width, ayar.merkez)
    gl.uniform2f(uMerkez, mx, my)
  }
  olcule()

  // İmleç doğrudan değil, yumuşatılarak uygulanıyor: ham konum sıçramalı
  // geliyor ve noktalar seğiriyor.
  let hedefX = 0, hedefY = 0, imlecX = 0, imlecY = 0, guc = 0, hedefGuc = 0
  const imlecIzle = (olay: PointerEvent) => {
    const kutu = canvas.getBoundingClientRect()
    hedefX = ((olay.clientX - kutu.left) / kutu.width) * 2 - 1
    hedefY = -(((olay.clientY - kutu.top) / kutu.height) * 2 - 1)
    hedefGuc = 1
  }
  const imlecCikti = () => { hedefGuc = 0 }

  const azalt = hareketAzaltilsin()
  let calisiyor = true
  let kare = 0

  const ciz = (zamanMs: number) => {
    if (!calisiyor) return
    imlecX += (hedefX - imlecX) * 0.08
    imlecY += (hedefY - imlecY) * 0.08
    guc += (hedefGuc - guc) * 0.06
    gl.uniform2f(uImlec, imlecX, imlecY)
    gl.uniform1f(uImlecGucu, guc)
    gl.uniform1f(uZaman, azalt ? 0 : zamanMs / 1000)
    gl.uniform1f(uGorunur, 0.85)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.drawArrays(gl.POINTS, 0, adet)
    // Hareket azaltma tercihinde tek kare çizilip durulur: küre görünür
    // kalır ama dönmez ve imlece tepki vermez.
    if (!azalt) kare = requestAnimationFrame(ciz)
  }
  kare = requestAnimationFrame(ciz)

  if (!azalt) {
    window.addEventListener('pointermove', imlecIzle, { passive: true })
    window.addEventListener('pointerleave', imlecCikti, { passive: true })
  }
  window.addEventListener('resize', olcule, { passive: true })

  // Sekme arkadayken çizmeye devam etmek pil yakar.
  const gorunurlukDegisti = () => {
    if (document.hidden) { calisiyor = false; cancelAnimationFrame(kare) }
    else if (!calisiyor && !azalt) { calisiyor = true; kare = requestAnimationFrame(ciz) }
  }
  document.addEventListener('visibilitychange', gorunurlukDegisti)

  return {
    durdur: () => {
      calisiyor = false
      cancelAnimationFrame(kare)
      temaIzleyici.disconnect()
      window.removeEventListener('pointermove', imlecIzle)
      window.removeEventListener('pointerleave', imlecCikti)
      window.removeEventListener('resize', olcule)
      document.removeEventListener('visibilitychange', gorunurlukDegisti)
      gl.deleteBuffer(tampon); gl.deleteProgram(program)
      gl.deleteShader(vs); gl.deleteShader(fs)
    },
  }
}
