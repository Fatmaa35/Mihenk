# Production deployment

Mihenk tek bir container imajı olarak paketlenir. Production trafiği TLS
sonlandıran bir reverse proxy üzerinden uygulamaya iletilir; uygulama portu
doğrudan internete açılmaz.

## Ortamlar

- Development, staging ve production ayrı Supabase projeleri ve Redis veritabanları kullanır.
- Production sırları yalnızca secret manager veya sunucudaki `.env.production` dosyasında tutulur; repoya eklenmez.
- `APP_ENVIRONMENT=production`, `COOKIE_SECURE=true`, `REDIS_URL`, `SUPABASE_SECRET_KEY`, gerçek `ALLOWED_ORIGINS`, `LEGAL_ENTITY_NAME` ve `PRIVACY_CONTACT_EMAIL` release ön koşuludur.
- `FORWARDED_ALLOW_IPS` yalnızca reverse proxy IP'lerini içermelidir; `*` kullanılmaz.

## Dosya konumları

Depo kökünden Docker komutlarını, `backend/` içinden Python ve Supabase CLI
komutlarını çalıştırın. `backend/.env.production.example` dosyasını
`backend/.env.production` olarak kopyalayın.

Yerel Compose: `docker compose -f infra/docker-compose.yml up --build`.
Yerel ayarlar `backend/.env` dosyasından okunur.

## Yayın akışı

1. `backend/` klasöründe `python -m scripts.production_readiness --env-file .env.production` başarıyla tamamlanır.
2. CI testleri, frontend derlemesi ve container build tamamlanır.
3. Supabase migrasyonları staging projesine uygulanır; `supabase test db`, Security ve Performance Advisor temizlenir.
4. Staging smoke ve geri yükleme testi geçer.
5. İmaj değişmez digest ile production'a alınır.
6. Sağlık uçları, gecikme ve hata oranı izlenir.
7. Sorunda önceki imaj digest'ine dönülür; veri kaybettiren down migration yapılmaz.

```powershell
docker build -t registry.example.com/mihenk:<git-sha> .
$env:MIHENK_IMAGE='registry.example.com/mihenk:<git-sha>'
docker compose --env-file backend/.env.production -f infra/compose.production.yml up -d
```

Reverse proxy TLS sertifikasını otomatik yönetir. DNS kaydı sunucuya
yönlenmeden ve HTTP/HTTPS portları açılmadan yayın başlatılmamalıdır.

## Supabase release kapısı

İlk geçişte mevcut canlı şema resmi migration geçmişine alınmalıdır:

```powershell
cd backend
npx --yes supabase@latest login
npx --yes supabase@latest link --project-ref PROJECT_REF
npx --yes supabase@latest db pull baseline --linked --yes
npx --yes supabase@latest migration list --linked
npx --yes supabase@latest test db --linked
```

`backend/supabase/config.toml` yeni tabloları otomatik Data API'ye açmaz. Her migration aynı dosyada RLS,
policy ve ihtiyaç duyulan açık `GRANT` ifadelerini içermelidir.

## Veritabanı göçleri

Göçler `backend/supabase/migrations/` altındadır ve `main`'e itişte
`migrate` iş akışıyla kendiliğinden uygulanır. Yalnızca daha önce
uygulanmamış dosyalar çalışır; iş önce ne uygulayacağını yazdırır.

İş akışı üç depo sırrı ister: `SUPABASE_ACCESS_TOKEN`,
`SUPABASE_PROJECT_REF`, `SUPABASE_DB_PASSWORD`.

Yeni bir göç yazarken iki kural: dosya bu klasöre konur (artık elle
çalıştırılan `backend/database/*.sql` dosyalarına yeni ekleme yapılmaz) ve
içerik tekrar çalıştırılabilir olur (`if not exists`, `create or replace`).
Sütun ekleyen bir göç uygulanmadan kod canlıya çıkarsa açılıştaki sütun
denetimi sebebi günlüğe yazar ve `/ready` hazır değil der.

Göç işi, imaj derlemesinden hızlı biter; sütun, yeni kod canlıya çıkmadan
açılmış olur. Sıralamanın garanti olması gerekiyorsa göç işi beklenip
dağıtım elle tetiklenir.

## Secret rotasyonu

Sohbet, log veya yanlışlıkla kaynak kontrolüne giren her secret sızmış kabul edilir. Supabase secret
key, SMTP parolası, VAPID private key ve pipeline webhook secret sağlayıcı tarafında döndürülür;
eski değerler iptal edildikten sonra secret manager güncellenir. `.env.production` repoya eklenmez.

Worker servislerini tek seferlik elle çalıştırmak gerekirse:

```powershell
docker compose --env-file backend/.env.production -f infra/compose.production.yml exec app python -m scripts.process_reading_reminders
docker compose --env-file backend/.env.production -f infra/compose.production.yml exec app python -m scripts.enforce_data_retention
```

`reminder-worker` her dakika teslimat kuyruğunu, `retention-worker` günde bir saklama politikasını işler. Hatırlatıcı worker birden fazla replika çalıştırabilir; koşullu claim aynı işi iki kez göndermeyi engeller. Retention worker tek replika tutulur.

Supabase PITR/yedek politikası ile üç ayda bir ayrı staging projesine geri yükleme tatbikatı release takvimine bağlanır.

## Yapay zekâ sağlayıcısı

Sağlayıcı ve model, ortam değişkenleriyle seçilir; hangi değişkenlerin
gerektiğini `backend/.env.production.example` gösterir. Anahtarlar yalnızca
barındırma sağlayıcısının ortam ekranında tutulur, Git'e girmez.

İki sağlayıcı desteklenir ve biri düşerse diğerine devredilir. Model adları
sağlayıcı tarafında değişebilir: kapanan bir model adı her çağrıda 404
döndürür ve asistan hiç yanıt veremez. Böyle bir durumda hata sebebi
yönetici panelindeki hata kayıtlarında görünür.
