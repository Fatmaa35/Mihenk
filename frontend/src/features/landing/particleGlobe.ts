/**
 * Tanıtım sayfasının arka planındaki parçacık küresi.
 *
 * Küre üç katmandan oluşuyor: yüzeye eşit dağılmış ince nokta tozu, bu tozun
 * üzerinde düğümleri birbirine bağlayan büyük çember yayları ve aralara
 * serpiştirilmiş iri noktalar. Renkler tek tek noktalara dağıtılıyor.
 *
 * Kütüphane kullanılmıyor. three.js bu iş için paket bütçesinin üç katı yer
 * kaplardı ve sunduğu sahne, ışık, model yükleme kolaylıklarının hiçbiri
 * burada kullanılmayacaktı.
 *
 * Nokta konumları GPU'ya bir kez gönderilir ve bir daha değişmez. Dönme ve
 * imleç itmesi vertex shader içinde her kare yeniden hesaplanır; böylece
 * JavaScript tarafında kare başına iş kalmaz.
 */

/** Nokta türleri: boyut ve renk seçimi buna göre ayrışıyor. */
export const TUR_TOZ = 0
export const TUR_YAY = 1
export const TUR_IRI = 2

/** Nokta başına bileşen sayısı: x, y, z, tohum, tür. */
export const BILESEN = 5

/** Paletteki renk sayısı; shader'da her renk ayrı bir uniform. */
export const RENK_SAYISI = 5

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
  nokta: 5200,
  etkiYaricapi: 0.4,
  itmeGucu: 0.075,
  merkez: [0.37, 0.02],
}

/**
 * Efekt dar ekranda hiç çizilmez.
 *
 * Telefonda sütunlar alt alta diziliyor, hero iki katına çıkıyor ve küre
 * içeriğin arasında kalıyor: kimsenin bakmadığı bir şey için GPU çalıştırmanın
 * anlamı yok.
 */
export function kureGosterilsin(genislik: number): boolean {
  return genislik >= 760
}

/** Yayların bağladığı düğüm sayısı. */
const DUGUM_SAYISI = 16
/** Çizilen yay sayısı. */
const YAY_SAYISI = 20

function tohumla(i: number): number {
  const ham = Math.sin(i * 12.9898) * 43758.5453
  return ham - Math.floor(ham)
}

/**
 * Birim kürenin yüzeyine eşit aralıklı nokta yerleştirir (Fibonacci sarmalı).
 *
 * Rastgele yön üretmek kutuplarda kümelenme ve ekvatorda boşluk bırakıyor;
 * bu dağılım yüzeyi düzgün dolduruyor ve her açılışta aynı görüntüyü veriyor.
 *
 * @param kayma Aynı formülden farklı ama yine düzgün ikinci bir küme almak için.
 */
export function kureYuzeyi(indis: number, adet: number, kayma = 0.5): [number, number, number] {
  const altin = Math.PI * (3 - Math.sqrt(5))
  const y = 1 - ((indis + kayma) / adet) * 2
  const cap = Math.sqrt(Math.max(1 - y * y, 0))
  const aci = altin * indis
  return [Math.cos(aci) * cap, y, Math.sin(aci) * cap]
}

type Nokta3 = [number, number, number]

/**
 * Küre yüzeyinde iki nokta arasını kısa yaydan yürür (slerp).
 *
 * Düz doğrusal ara değer kürenin içinden geçiyor ve yay yüzeyden kopuyor;
 * bu, noktaları yüzeyde tutuyor.
 */
export function yayNoktasi(a: Nokta3, b: Nokta3, t: number): Nokta3 {
  const nokta = Math.min(Math.max(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1), 1)
  const aci = Math.acos(nokta)
  if (aci < 1e-4) return [...a]
  const s = Math.sin(aci)
  const ka = Math.sin((1 - t) * aci) / s
  const kb = Math.sin(t * aci) / s
  return [a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb]
}

/** Yayların uçlarını oluşturan düğümler. */
export function dugumler(): Nokta3[] {
  return Array.from({ length: DUGUM_SAYISI }, (_, i) => kureYuzeyi(i, DUGUM_SAYISI))
}

/**
 * Küreyi noktalara dağıtır.
 *
 * Noktaların çoğu yüzeye yayılan ince toz; bir bölümü düğümler arası yayları
 * çiziyor, küçük bir bölümü de iri tekil noktalar olarak serpiştiriliyor.
 */
export function kureNoktalari(adet: number): Float32Array {
  const veri = new Float32Array(adet * BILESEN)
  const iriAdet = Math.round(adet * 0.07)
  const yayAdet = Math.round(adet * 0.3)
  const tozAdet = adet - iriAdet - yayAdet
  const dugum = dugumler()
  let n = 0

  const yaz = (p: Nokta3, tohum: number, tur: number) => {
    veri[n * BILESEN] = p[0]
    veri[n * BILESEN + 1] = p[1]
    veri[n * BILESEN + 2] = p[2]
    veri[n * BILESEN + 3] = tohum
    veri[n * BILESEN + 4] = tur
    n += 1
  }

  for (let i = 0; i < tozAdet; i += 1) yaz(kureYuzeyi(i, tozAdet), tohumla(i), TUR_TOZ)

  const yayBasina = Math.floor(yayAdet / YAY_SAYISI)
  for (let y = 0; y < YAY_SAYISI; y += 1) {
    // Düğüm çiftleri asal adımla seçiliyor: ardışık seçim yayları tek bir
    // kuşakta topluyordu.
    const a = dugum[y % DUGUM_SAYISI]
    const b = dugum[(y * 7 + 3) % DUGUM_SAYISI]
    for (let i = 0; i < yayBasina; i += 1) {
      const t = i / Math.max(yayBasina - 1, 1)
      const p = yayNoktasi(a, b, t)
      // Yay tek piksellik bir çizgi değil, hafif dağınık bir şerit olsun.
      const s = tohumla(y * 977 + i)
      const dagilma = (s - 0.5) * 0.035
      const q: Nokta3 = [p[0] + dagilma, p[1] + dagilma * 0.6, p[2] - dagilma]
      const boy = Math.hypot(q[0], q[1], q[2]) || 1
      yaz([q[0] / boy, q[1] / boy, q[2] / boy], s, TUR_YAY)
    }
  }

  // Yay sayısı noktaları tam bölmediğinde kalanlar da toz olsun.
  while (n < adet - iriAdet) yaz(kureYuzeyi(n, adet), tohumla(n + 31), TUR_TOZ)
  for (let i = 0; i < iriAdet; i += 1) {
    yaz(kureYuzeyi(i, iriAdet, 0.17), tohumla(i + 104729), TUR_IRI)
  }

  return veri
}

/** Dar ekranda nokta sayısı düşürülür: aynı yoğunluk telefonda ısıtıyor. */
export function noktaSayisi(genislik: number, taban = VARSAYILAN.nokta): number {
  if (genislik < 1024) return Math.round(taban * 0.6)
  if (genislik < 1360) return Math.round(taban * 0.8)
  return taban
}

export function hareketAzaltilsin(): boolean {
  return typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

const VERTEX = `
attribute vec3 konum;
attribute float tohum;
attribute float tur;
uniform float zaman;
uniform vec2 imlec;
uniform float imlecGucu;
uniform float enBoy;
uniform float olcek;
uniform float pikselOrani;
uniform float etkiYaricapi;
uniform float itmeGucu;
uniform vec2 merkez;
uniform vec3 renk0;
uniform vec3 renk1;
uniform vec3 renk2;
uniform vec3 renk3;
uniform vec3 renk4;
varying float vDerinlik;
varying float vTohum;
varying vec3 vRenk;
varying float vVurgu;

void main() {
  vec3 p = konum;

  // Küre kendi ekseninde yavaşça dönüyor.
  float a = zaman * 0.075;
  float s = sin(a), c = cos(a);
  p = vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c);

  // Sabit eğim: kutup biraz görünsün, küre düz bir daire gibi durmasın.
  float t = 0.32;
  p = vec3(p.x, p.y * cos(t) - p.z * sin(t), p.y * sin(t) + p.z * cos(t));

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

  // Toz ince, yay orta, iri noktalar belirgin.
  float boyut = mix(2.0 + tohum * 1.1, 3.7 + tohum * 1.4, step(0.5, tur));
  boyut = mix(boyut, 5.2 + tohum * 3.2, step(1.5, tur));
  gl_PointSize = boyut * perspektif * 4.6 * pikselOrani;
  // Toz geri çekiliyor: eşit vurguda yaylar gürültüye karışıyor.
  vVurgu = mix(0.62, 1.0, step(0.5, tur));

  // Renk seçimi: dizi indislemek yerine basamaklı karışım. WebGL 1'de
  // değişken indisle dizi okumak her sürücüde çalışmıyor.
  float kod = floor(tohum * 5.0);
  vec3 renk = renk0;
  renk = mix(renk, renk1, step(0.5, kod));
  renk = mix(renk, renk2, step(1.5, kod));
  renk = mix(renk, renk3, step(2.5, kod));
  renk = mix(renk, renk4, step(3.5, kod));
  vRenk = renk;

  vDerinlik = perspektif;
  vTohum = tohum;
}
`

const FRAGMENT = `
precision mediump float;
uniform float gorunurluk;
uniform vec3 arkaRenk;
varying float vDerinlik;
varying float vTohum;
varying vec3 vRenk;
varying float vVurgu;

void main() {
  // Kare nokta yerine yumuşak daire: kenarları sert nokta ızgara gibi duruyor.
  float d = length(gl_PointCoord - vec2(0.5));
  float alfa = 1.0 - smoothstep(0.12, 0.5, d);
  if (alfa <= 0.001) discard;
  // Kürenin arka yüzü: hem soluk hem arka plana doğru karışıyor, yoksa ön ve
  // arka yüz üst üste binip düz bir leke oluyor.
  float yakinlik = clamp((vDerinlik - 0.25) * 4.0, 0.0, 1.0);
  vec3 renk = mix(arkaRenk, vRenk, 0.22 + yakinlik * 0.78);
  gl_FragColor = vec4(renk, alfa * vVurgu * gorunurluk * (0.42 + yakinlik * 0.58) * (0.82 + vTohum * 0.18));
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
  const adim = BILESEN * 4
  const bagla = (ad: string, boyut: number, kayma: number) => {
    const yer = gl.getAttribLocation(program, ad)
    if (yer < 0) return
    gl.enableVertexAttribArray(yer)
    gl.vertexAttribPointer(yer, boyut, gl.FLOAT, false, adim, kayma)
  }
  bagla('konum', 3, 0)
  bagla('tohum', 1, 12)
  bagla('tur', 1, 16)

  const u = (ad: string) => gl.getUniformLocation(program, ad)
  const uZaman = u('zaman'), uImlec = u('imlec'), uImlecGucu = u('imlecGucu')
  const uEnBoy = u('enBoy'), uOlcek = u('olcek'), uPiksel = u('pikselOrani')
  const uYaricap = u('etkiYaricapi'), uItme = u('itmeGucu'), uMerkez = u('merkez')
  const uGorunur = u('gorunurluk'), uArka = u('arkaRenk')
  const uRenk = [u('renk0'), u('renk1'), u('renk2'), u('renk3'), u('renk4')]

  gl.enable(gl.BLEND)
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
  gl.uniform1f(uYaricap, ayar.etkiYaricapi)
  gl.uniform1f(uItme, ayar.itmeGucu)
  gl.uniform1f(uOlcek, 2.15)

  // Palet CSS'te duruyor: açık ve koyu temanın renkleri orada yan yana
  // okunabiliyor ve burada tema başına ikinci bir liste tutmak gerekmiyor.
  const YEDEK: [number, number, number][] = [
    [0.24, 0.23, 0.79], [0.12, 0.48, 0.30], [0.76, 0.19, 0.50],
    [0.69, 0.42, 0.00], [0.11, 0.44, 0.61],
  ]
  const renkleriOku = () => {
    const stil = getComputedStyle(canvas)
    const oku = (ad: string, yedek: [number, number, number]): [number, number, number] => {
      const m = stil.getPropertyValue(ad).trim().match(/^#([0-9a-f]{6})$/i)
      if (!m) return yedek
      const n = parseInt(m[1], 16)
      return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]
    }
    for (let i = 0; i < RENK_SAYISI; i += 1) {
      gl.uniform3fv(uRenk[i], oku(`--kure-${i + 1}`, YEDEK[i]))
    }
    gl.uniform3fv(uArka, oku('--kure-arka', [0.98, 0.98, 0.97]))
  }
  renkleriOku()
  const temaIzleyici = new MutationObserver(renkleriOku)
  temaIzleyici.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] })

  const olcule = () => {
    const oran = Math.min(window.devicePixelRatio || 1, 2)
    const kutu = canvas.getBoundingClientRect()
    canvas.width = Math.max(Math.round(kutu.width * oran), 1)
    canvas.height = Math.max(Math.round(kutu.height * oran), 1)
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.uniform1f(uEnBoy, kutu.width / Math.max(kutu.height, 1))
    gl.uniform1f(uPiksel, oran)
    gl.uniform2f(uMerkez, ayar.merkez[0], ayar.merkez[1])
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
    gl.uniform1f(uGorunur, 1.0)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.drawArrays(gl.POINTS, 0, adet)
    // Hareket azaltma tercihinde tek kare çizilip durulur: küre görünür kalır
    // ama dönmez ve imlece tepki vermez.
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
