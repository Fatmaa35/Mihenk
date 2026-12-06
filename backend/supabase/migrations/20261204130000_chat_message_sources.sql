-- Asistanın web'de yararlandığı kaynaklar sohbet geçmişinde kalıcı olsun.
--
-- Kaynaklar yalnızca canlı yanıtta görünüyordu: sayfa yenilendiğinde
-- kayboluyorlardı, çünkü mesaj kaydı yalnızca kitapları saklıyordu. Eski
-- mesajlar boş liste ile başlar; geçmişe dönük kaynak üretilmez.

alter table public.chat_messages
    add column if not exists sources jsonb not null default '[]'::jsonb;
