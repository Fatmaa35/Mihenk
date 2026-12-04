# Üretim işletim notları

Aşağıdaki Python komutları `backend/` klasöründen çalıştırılır. Eşik
değerleri, kota sayıları ve iç uç nokta adresleri bu belgede yazılmaz;
yapılandırmada ve kodda dururlar.

## Ortamlar ve veri

- Geliştirme, staging ve production için ayrı veritabanı projeleri ve ayrı
  sırlar kullanılır. Göçler önce staging'e uygulanır; doğrulama sonrası
  production'a geçirilir.
- Göçler ileri yönlü ve tekrar çalıştırılabilir tutulur. Veri kaybettiren
  geri dönüş yerine önce eski uygulama sürümüne dönülür, ardından telafi
  göçü uygulanır.
- Günlük yedek ve zaman noktasına geri dönüş planı işletilir; üç ayda bir
  ayrı bir projeye geri yükleme tatbikatı yapılır. Yerel kurulum için
  `python -m scripts.backup_restore_drill` vardır.
- Özellik bayrakları veritabanında tutulur; production açılışları kullanıcı
  kimliğinin deterministik yüzdelik dilimiyle kademeli yapılır.

## İzleme

`/health` uptime, `/ready` trafik kabulü içindir. Yönetici panelindeki
ölçüm ekranı gecikme yüzdeliklerini, hata oranlarını ve ürün sinyallerini
gösterir; giriş başarısızlığı, gecikme ve şüpheli giriş denemeleri için
alarm eşikleri tanımlıdır.

Eşiklerin değerleri bu belgede yazılmaz. Bir saldırgan için en kullanışlı
bilgi, hangi hızın fark edilmeden geçtiğidir.

Süreç içi sayaçlar bilerek sınırlıdır ve uzun süreli saklamanın yerini
tutmaz. Birden çok örnekli kurulumda bu sayaçlar platformun ölçüm
altyapısına aktarılır, kritik alarmlar nöbetçi kanalına yönlendirilir.

## Zamanlanmış işler

`python -m scripts.process_reading_reminders` dakikalık, saklama politikası
günlük çalışır. Uygulama içi bildirim kanalı hazırdır; e-posta ve push
kanalları sağlayıcı sırrı tanımlı değilse güvenli biçimde başarısız olur.

Hatırlatıcı işi birden fazla replika çalıştırabilir: koşullu claim aynı
işin iki kez gönderilmesini engeller. Saklama işi tek replika tutulur.

## Fiyat veri hattı

İki yol vardır; ikisi de aynı Python servisini çalıştırır. Doğrulama,
idempotency, loglama ve tahmin orada kalır.

**Günlük tarama.** `.github/workflows/scheduled-operations.yml` içindeki
`prices` işi her gün çalışır ve `Run workflow → prices` ile elle de
başlatılabilir. İş, hattı kendi sürecinde çalıştırır; uygulama örneği
uykuda olsa bile tarama yapılır. Çalışma kayıtları yönetici panelindeki
**Veri hattı** sekmesinde görünür.

**Kitap açıldığında canlı arama.** Kişi bir kitabı açtığında sunucu izinli
mağazalarda aynı anda arama yapar ve sonuçlar geldikçe ekrana düşer.
Bulunan fiyatlar kayda geçtiği için kitap ikinci açılışta dolu gelir.
Mağazaları yormamak için mağaza başına bekleme süresi, eşzamanlı arama
sayısı ve aynı kitabın yeniden aranma aralığı sınırlıdır; değerler
yapılandırmadadır. Hata veren mağaza yönetici panelindeki olay akışına
yazılır.

Elle çalıştırmak için:

```powershell
python -m scripts.refresh_retail_prices --limit 40 --discover-books 15 --orchestrator cli
```

`infra/n8n/` altındaki akış isteğe bağlı bir alternatiftir: kendi n8n
kurulumu olanlar hattı tetikleyebilir. Uygulama ve n8n aynı paylaşılan sırrı
kullanır; sırrın adı örnek ortam dosyasında, değeri yalnızca çalıştıran
ortamdadır.

## Çevrimdışı önbellek

Servis çalışanı yalnızca durağan uygulama dosyalarını ve ağ koptuğunda
kurtarma için gereken en küçük kullanıcı verisini önbelleğe alır. Özel
önbellek kayıtları çıkışta silinir. Oturum taşıyan, yönetici ya da bildirim
yanıtları çevrimdışı önbelleğe eklenmez.

## Sağlayıcı panelleri

Her göçten sonra veritabanı sağlayıcısının güvenlik danışmanı kontrol
edilir. Sızdırılmış parola koruması, özel SMTP, e-posta doğrulaması ve
yönetici hesapları için çok adımlı doğrulama yayın ön koşuludur. Bu
ayarlar kodla yönetilmez; panelden açılır.
