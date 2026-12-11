/**
 * Tanıtım sayfasının arka planındaki parçacık kitabı.
 *
 * Açık duran bir kitap: iki sayfa yüzeyi, sayfa kenarlarında tabaka yığını ve
 * sırttan yükselen parçacıklar. Hepsi tek bir nokta bulutu, tek çizim çağrısı.
 *
 * Kütüphane kullanılmıyor. three.js bu iş için paket bütçesinin üç katı yer
 * kaplardı ve sunduğu sahne, ışık, model yükleme kolaylıklarının hiçbiri
 * burada kullanılmayacaktı.
 *
 * Nokta konumları GPU'ya bir kez gönderilir ve bir daha değişmez. Salınım,
 * yükselme ve imleç itmesi vertex shader içinde her kare yeniden hesaplanır;
 * böylece JavaScript tarafında kare başına iş kalmaz.
 */

/** Nokta türleri: vertex shader davranışı buna göre ayrışıyor. */
export const TUR_SIRT = 0
export const TUR_BANT = 1
export const TUR_UCUSAN = 2

/** Nokta başına bileşen sayısı: x, y, z, tohum, tür. */
export const BILESEN = 5

export interface KitapAyarlari {
  /** Nokta sayısı. Dar ekranda düşürülür. */
  nokta: number
  /** İmlecin ittiği yarıçap (NDC birimi). */
  etkiYaricapi: number
  /** Rafın ekrandaki merkezi (NDC). Raf tabanı hero'nun alt kenarına oturur. */
  merkez: [number, number]
  /** İtme gücü. */
  itmeGucu: number
}

export const VARSAYILAN: KitapAyarlari = {
  nokta: 4200,
  etkiYaricapi: 0.3,
  itmeGucu: 0.06,
  merkez: [0, -0.95],
}

/**
 * Efekt dar ekranda hiç çizilmez.
 *
 * Telefonda hero iki katına çıkıyor ve raf katlamanın çok altında kalıyor:
 * kimsenin görmediği bir şey için GPU çalıştırmanın anlamı yok.
 */
export function kitapGosterilsin(genislik: number): boolean {
  return genislik >= 760
}

/** Rafın yerel koordinatlardaki yarı genişliği. */
const RAF_YARI_EN = 4.6

export interface Sirt {
  /** Sırtın yatay merkezi. */
  x: number
  /** Sırt genişliği. */
  en: number
  /** Sırt yüksekliği; raf tabanından ölçülür. */
  boy: number
  /** Üste doğru yatıklık: birkaç kitap rafa yaslanmış duruyor. */
  yatiklik: number
  /** Derinlik: arka sıradaki kitaplar biraz soluk kalsın. */
  z: number
}

/**
 * Halton dizisi: rastgele sayı yerine düşük tutarsızlıklı dizi kullanıyoruz.
 * Math.random kümelenme ve boşluk bırakıyor, bu dizi rafı düzgün dolduruyor
 * ve her açılışta aynı görüntüyü veriyor.
 */
function halton(indis: number, taban: number): number {
  let sonuc = 0
  let kesir = 1 / taban
  let i = indis + 1
  while (i > 0) {
    sonuc += (i % taban) * kesir
    i = Math.floor(i / taban)
    kesir /= taban
  }
  return sonuc
}

function tohumla(i: number): number {
  const ham = Math.sin(i * 12.9898) * 43758.5453
  return ham - Math.floor(ham)
}

/**
 * Raftaki kitap sırtlarını üretir.
 *
 * Genişlik, yükseklik ve yatıklık kitaptan kitaba değişiyor: eşit sırtlar
 * raf değil, tarak gibi duruyor.
 */
export function sirtlar(): Sirt[] {
  const liste: Sirt[] = []
  let x = -RAF_YARI_EN
  for (let i = 0; x < RAF_YARI_EN; i += 1) {
    const en = 0.2 + halton(i, 2) * 0.22
    // Raf soldan sağa yükseliyor: sol üstte madde işaretli metin var, orada
    // uzun sırtlar yazının arkasına giriyordu.
    const yukselme = 0.2 + 0.8 * Math.pow((x + RAF_YARI_EN) / (2 * RAF_YARI_EN), 1.4)
    const boy = (0.42 + halton(i, 3) * 0.58) * yukselme
    // Her kitap yaslanmıyor: çoğu dik, arada biri yana devrilmiş.
    const yatiklik = halton(i, 7) > 0.78 ? (halton(i, 5) - 0.5) * 0.5 : 0
    const z = (halton(i, 5) - 0.5) * 0.22
    if (x + en > RAF_YARI_EN) break
    liste.push({ x: x + en / 2, en, boy, yatiklik, z })
    x += en + 0.02 + halton(i, 11) * 0.05
  }
  return liste
}

/**
 * Kitaplık rafını noktalara dağıtır.
 *
 * Noktalar sırtların alanına orantılı dağılır; bir kısmı sırtın üzerindeki
 * bant şeridine toplanır (sırtı kitap yapan ayrıntı bu), küçük bir kısmı da
 * rafın üzerinde uçuşur.
 */
export function kitapNoktalari(adet: number): Float32Array {
  const veri = new Float32Array(adet * BILESEN)
  const raf = sirtlar()
  const toplamAlan = raf.reduce((t, k) => t + k.en * k.boy, 0)
  const ucusanAdet = Math.round(adet * 0.07)
  const sirtAdet = adet - ucusanAdet
  let n = 0

  const yaz = (x: number, y: number, z: number, tohum: number, tur: number) => {
    veri[n * BILESEN] = x
    veri[n * BILESEN + 1] = y
    veri[n * BILESEN + 2] = z
    veri[n * BILESEN + 3] = tohum
    veri[n * BILESEN + 4] = tur
    n += 1
  }

  for (let i = 0; i < sirtAdet; i += 1) {
    // Kitap seçimi alana göre: geniş ve uzun sırtlar daha çok nokta alsın,
    // yoksa ince kitaplar diğerlerinden daha koyu çıkıyor.
    let pay = halton(i, 2) * toplamAlan
    let kitap = raf[raf.length - 1]
    for (const k of raf) {
      pay -= k.en * k.boy
      if (pay <= 0) { kitap = k; break }
    }
    // Noktaların çoğu sırtın konturuna gidiyor: içi eşit dolan bir
    // dikdörtgen bu yoğunlukta bulanık bir leke gibi duruyor, kontur ise
    // seyrekken bile kitap olarak okunuyor.
    const rol = halton(i, 13)
    let u: number
    let v: number
    let tur = TUR_SIRT
    if (rol < 0.24) {
      // Künye şeridi: sırtın enini baştan sona kaplıyor.
      u = halton(i, 3)
      v = (halton(i, 17) > 0.5 ? 0.76 : 0.22) + (halton(i, 19) - 0.5) * 0.06
      tur = TUR_BANT
    } else if (rol < 0.74) {
      // Kontur: dikdörtgenin çevresinde dolaşan tek parametre.
      const cevre = 2 * (kitap.en + kitap.boy)
      const t = halton(i, 3) * cevre
      if (t < kitap.en) { u = t / kitap.en; v = 0 }
      else if (t < kitap.en + kitap.boy) { u = 1; v = (t - kitap.en) / kitap.boy }
      else if (t < 2 * kitap.en + kitap.boy) { u = 1 - (t - kitap.en - kitap.boy) / kitap.en; v = 1 }
      else { u = 0; v = 1 - (t - 2 * kitap.en - kitap.boy) / kitap.boy }
    } else {
      u = halton(i, 3)
      v = halton(i, 5)
    }
    const y = v * kitap.boy
    const x = kitap.x + (u - 0.5) * kitap.en + kitap.yatiklik * y
    yaz(x, y, kitap.z, tohumla(i), tur)
  }

  for (let i = 0; i < ucusanAdet; i += 1) {
    const x = (halton(i, 2) - 0.5) * 2 * RAF_YARI_EN
    const z = (halton(i, 3) - 0.5) * 0.3
    // y burada yalnızca başlangıç yüksekliği; yükselmeyi shader yapıyor.
    // En uzun sırt 1.0'a kadar çıkıyor; uçuşanlar onun da üzerinden başlasın.
    yaz(x, 1, z, tohumla(i + 104729), TUR_UCUSAN)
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
varying float vDerinlik;
varying float vTohum;
varying float vSolma;

void main() {
  vec3 p = konum;
  float ucusan = step(1.5, tur);

  // Sırttan yükselen parçacıklar: her biri kendi tohumundan başlayıp
  // döngüsel olarak yukarı çıkıyor. Tek bir fract ile, nokta başına durum
  // tutmadan.
  float yukselis = fract(tohum + zaman * 0.05);
  p.y += ucusan * yukselis * 1.1;
  p.x += ucusan * sin(zaman * 0.35 + tohum * 6.2831) * 0.07;
  // Çıkarken beliriyor, tepede sönüyor.
  vSolma = mix(1.0, smoothstep(0.0, 0.12, yukselis) * (1.0 - smoothstep(0.55, 1.0, yukselis)), ucusan);

  // Raf dönmüyor: dönen bir kitaplık ters duruyor. Bunun yerine her sırt
  // kendi boyuyla orantılı, çok hafif sallanıyor; tabanı yerinde kalıyor.
  p.x += sin(zaman * 0.5 + konum.x * 2.0) * 0.02 * konum.y;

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
  // Bant noktaları biraz iri: künye şeridi sırttan ayrışsın.
  float boyut = 3.0 + tohum * 1.6 + step(0.5, tur) * (1.0 - ucusan) * 1.2;
  gl_PointSize = boyut * perspektif * 4.6 * pikselOrani;
  vDerinlik = perspektif;
  vTohum = tohum;
}
`

const FRAGMENT = `
precision mediump float;
uniform vec3 renkYakin;
uniform vec3 renkUzak;
uniform float gorunurluk;
varying float vDerinlik;
varying float vTohum;
varying float vSolma;

void main() {
  // Kare nokta yerine yumuşak daire: kenarları sert nokta ızgara gibi duruyor.
  float d = length(gl_PointCoord - vec2(0.5));
  float alfa = 1.0 - smoothstep(0.12, 0.5, d);
  if (alfa <= 0.001) discard;
  float yakinlik = clamp((vDerinlik - 0.25) * 2.2, 0.0, 1.0);
  vec3 renk = mix(renkUzak, renkYakin, yakinlik);
  gl_FragColor = vec4(renk, alfa * vSolma * gorunurluk * (0.78 + yakinlik * 0.22) * (0.86 + vTohum * 0.14));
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
    console.warn('[kitap] shader derlenmedi:', gl.getShaderInfoLog(shader))
    gl.deleteShader(shader)
    return null
  }
  return shader
}

export interface Kitap {
  durdur: () => void
}

/**
 * Kitabı verilen canvas üzerinde başlatır.
 *
 * WebGL yoksa ya da shader derlenmezse null döner: efekt dekoratif, yokluğu
 * sayfayı etkilememeli.
 */
export function kitabiBaslat(canvas: HTMLCanvasElement, ayar: KitapAyarlari = VARSAYILAN): Kitap | null {
  const gl = (canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: false })
    || canvas.getContext('experimental-webgl')) as WebGLRenderingContext | null
  if (!gl) return null

  const vs = shaderDerle(gl, gl.VERTEX_SHADER, VERTEX)
  const fs = shaderDerle(gl, gl.FRAGMENT_SHADER, FRAGMENT)
  const program = gl.createProgram()
  if (!vs || !fs || !program) return null
  gl.attachShader(program, vs); gl.attachShader(program, fs); gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('[kitap] program bağlanmadı:', gl.getProgramInfoLog(program))
    return null
  }
  gl.useProgram(program)

  const adet = noktaSayisi(window.innerWidth, ayar.nokta)
  const veri = kitapNoktalari(adet)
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
  const uYakin = u('renkYakin'), uUzak = u('renkUzak'), uGorunur = u('gorunurluk')

  gl.enable(gl.BLEND)
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
  gl.uniform1f(uYaricap, ayar.etkiYaricapi)
  gl.uniform1f(uItme, ayar.itmeGucu)
  gl.uniform1f(uOlcek, 1.15)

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
    // Hareket azaltma tercihinde tek kare çizilip durulur: kitap görünür
    // kalır ama salınmaz ve imlece tepki vermez.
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
