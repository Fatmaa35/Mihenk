-- Rozet kutlamasının gösterilip gösterilmediği sunucuda tutulsun.
--
-- Kutlanma bilgisi tarayıcının localStorage'ındaydı. Kutlama bileşeni geç
-- yüklenirse ilk kez okunan küme boş çıkıyor, o anda kazanılmış rozet
-- "zaten görülmüş" sayılıp sessizce yutuluyordu: yeni üye ilk rozetinin
-- kutlamasını hiç görmeyebiliyordu. İkinci cihazda ise eski rozetler
-- yeniden kutlanıyordu.
--
-- Mevcut rozetler kutlanmış sayılır: aksi hâlde herkes bir sonraki
-- açılışta geçmiş rozetleri için yığın kutlama görürdü.

alter table public.user_badges
    add column if not exists celebrated_at timestamptz;

update public.user_badges
   set celebrated_at = earned_at
 where celebrated_at is null;
