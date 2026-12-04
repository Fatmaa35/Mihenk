# Klasör rehberi

Depo kökünde beş klasör ve birkaç temel dosya bulunur. Bu rehber katkı
verirken nereye yazılacağını anlatır; iç yapının ayrıntıları ve çalışma
zamanı yapılandırması bilerek dışarıda bırakılmıştır.

```text
Mihenk/
├── backend/          # Python API, servisler, veritabanı ve testler
│   ├── app/          # Uygulama kodu
│   ├── database/     # SQL şemaları ve yükseltmeler
│   ├── data/         # Başlangıç ve değerlendirme verileri
│   ├── scripts/      # Bakım ve veri işleme komutları
│   └── tests/        # Backend testleri
├── frontend/         # React / TypeScript arayüzü
│   ├── src/          # Sayfalar, özellik bileşenleri, ortak modüller
│   ├── public/       # Derlemeye kopyalanan dosyalar
│   └── tests-e2e/    # Tarayıcı testleri
├── infra/            # Yerel geliştirme için Compose dosyaları
├── docs/             # Rehberler ve görseller
├── .github/workflows/
├── Dockerfile
└── README.md
```

## Çalıştırma konumları

Python komutlarını `backend/`, npm komutlarını `frontend/` klasöründen
çalıştırın. Python paket adı `app` olarak kalır: `uvicorn app.main:app`
depo kökünden değil, `backend/` içinden çalışır.

Docker imajı depo kökünden derlenir ve konteyner içinde aynı klasör düzeni
korunur, yani komutlar yerelde ve imajda aynıdır.

Ortam dosyaları Git'e eklenmez. Hangi değişkenlerin gerektiğini
`backend/.env.example` gösterir; değerler yalnızca çalıştıran ortamda durur.

## Yeni dosya ekleme

Backend iş mantığı `backend/app/services/` altındaki ilgili alt klasöre,
HTTP uç noktaları `backend/app/routers/` altına yazılır. Importlar paket
adıyla başlar: `from app.services.<alan>.<modül> import <sınıf>`.

### Veri katmanı

Veri erişimi bir sözleşmeye bağlıdır ve alanlara bölünmüştür. Aynı kod
yerelde SQLite, canlıda yönetilen Postgres ile çalışır. Yeni bir veri metodu
eklerken üç adım vardır:

1. İmzayı `backend/app/repositories/contracts.py` içinde ilgili sınıfa ekleyin.
2. Her iki uygulamada da yazın — biri geride kalırsa özellik yalnızca o
   depoda sessizce kaybolur.
3. `tests/test_repository_contract.py` iki uygulamanın ayrışmasını otomatik
   yakalar; yeni alanın kendi testini de ekleyin.

Katalogdan türeyen arama, öneri ve asistan nesneleri uygulama açılışında
kurulur. Router'larda bunları modül düzeyinde kopyalamayın; her istekte
paylaşılan nesne üzerinden okuyun, yoksa yeniden yüklenen katalog
görülmez.

### Arayüz

Yeni ekranlar `frontend/src/spa/pages/` altına yazılır ve hem frontend'deki
hem backend'deki rota listesine eklenir; ikisi ayrışırsa sayfa doğrudan
açıldığında 404 verir.

Renk, boşluk ve köşe değerleri yalnızca tema token dosyasındadır; bileşenler
`var(--…)` kullanır, böylece açık ve koyu tema kendiliğinden çalışır.
Sunucu verisi TanStack Query kancalarıyla okunur ve sorgu anahtarları tek bir
nesnede toplanır.

Özellik bileşenlerini ilgili özellik klasörüne, ortak modülleri `shared/`
altına koyun. Frontend birim testleri ilgili kaynak dosyanın yanındadır.
`backend/app/static/generated/` derleme çıktısıdır; elle düzenlenmez.

Yeni rehberler ve görseller `docs/` altına eklenir. Köke yeni özellik
dosyaları koymayın.
