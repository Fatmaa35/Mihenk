-- Fiyat alarmı denetimi günlük fiyat hattından çağrılıyor (price_pipeline.py).
--
-- Fonksiyonun canlıda hangi sürümünün kurulu olduğu belli değildi: bir kurulum
-- dosyasında bildirim metni Türkçe karaktersizdi ve para birimi sabitti. Burada
-- tek bir tanımda birleşir; tekrar çalıştırılması zararsızdır.

create or replace function public.evaluate_price_alerts()
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
    candidate record;
    notification_count integer := 0;
begin
    for candidate in
        select
            a.user_id,
            a.book_id,
            a.target_price_minor,
            a.last_notified_price_minor,
            a.currency,
            b.title as book_title,
            min(o.price_minor) as current_price_minor
        from public.price_alerts a
        join public.books b on b.id = a.book_id
        join public.editions e on e.book_id = a.book_id
        join public.offers o on o.edition_isbn = e.isbn
        where a.is_active = true
          and o.stock_status = 'in_stock'
          and o.currency = a.currency
        group by a.user_id, a.book_id, a.target_price_minor,
                 a.last_notified_price_minor, a.currency, b.title
        having min(o.price_minor) <= a.target_price_minor
           and (
               a.last_notified_price_minor is null
               or min(o.price_minor) < a.last_notified_price_minor
           )
    loop
        insert into public.notifications (
            user_id, kind, book_id, title, body, payload
        ) values (
            candidate.user_id,
            'price_drop',
            candidate.book_id,
            'Fiyat hedefinize ulaştı',
            candidate.book_title || ' için yeni bir fiyat bulundu.',
            jsonb_build_object(
                'price_minor', candidate.current_price_minor,
                'target_price_minor', candidate.target_price_minor,
                'currency', candidate.currency
            )
        );
        update public.price_alerts
        set last_notified_price_minor = candidate.current_price_minor
        where user_id = candidate.user_id and book_id = candidate.book_id;
        notification_count := notification_count + 1;
    end loop;
    return notification_count;
end;
$$;

revoke execute on function public.evaluate_price_alerts() from public, anon, authenticated;
grant execute on function public.evaluate_price_alerts() to service_role;

-- Eski bozuk metinle yazılmış bildirimler de düzelir.
update public.notifications
   set title = 'Fiyat hedefinize ulaştı',
       body = replace(body, ' icin yeni bir fiyat bulundu.', ' için yeni bir fiyat bulundu.')
 where kind = 'price_drop' and title = 'Fiyat hedefinize ulasti';
