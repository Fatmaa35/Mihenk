# Mobil uygulamayı web'e yaklaştırma

Durum: 2026-12-25'te onaylandı.

## Amaç

Telefondan giren kişi web'deki Mihenk'i tanısın: aynı görünüm, günlük işlevler,
sade ekranlar. Bu hali Play Store'daki ilk sürüm olacak.

## Kapsam

1. **Görünüm.** Web'in açık ve koyu renkleri (`frontend/src/spa/theme/tokens.css`),
   renkli kutular. Tema telefonun ayarına uyar; Profil'den Otomatik / Açık / Koyu seçilir.
   Uygulama ikonu Mihenk logosu olur.
2. **Bugün.** Açılış ekranı: selamlama ve seri, "ne okumak istiyorsun" kutusu (Keşfet'te
   arar), devam edilen kitap, bu hafta, yıllık hedef, öneriler.
3. **Profil.** Seviye, yıllık hedef (düzenlenebilir), okunan sayfa, aktif gün, seri,
   rozetler, tema seçimi. Gizlilik, çıkış ve hesap silme aynen kalır.
4. **Alıntılar.** Profil'den açılır: listele ve ekle.
5. **Kitap ekle.** Alt menüden çıkar, Kitaplık'taki "+" düğmesinden açılır.

Alt menü: Bugün · Keşfet · Kitaplık · Odak · Profil.

## Kapsam dışı

- **Topluluk (akış ve kulüpler):** ikinci sürüm. Play Store kullanıcı içeriği için
  engelleme istiyor, sunucuda henüz yok.
- Yönetim paneli, yıl özeti, canlı odalar, alıntıdan görsel kart, bildirimler: web'de kalır.
- Sunucu değişikliği yok; yalnızca var olan uçlar kullanılır.

## Yaklaşım

Seçilen: var olan ekranları koruyup stilleri temaya bağlı hale getirmek
(`makeStyles` + `useTheme`) ve eksik ekranları eklemek.

- **Web sitesini uygulama içinde göstermek (WebView):** hızlı, ama barkod ve odak
  ekranları kaybolur; mağaza "sarılmış site" uygulamalarını reddedebiliyor.
- **Hazır bir arayüz kütüphanesi:** Mihenk'in kalın çerçeve / sert gölge dilini
  taşımaz, yeni bağımlılık getirir.
