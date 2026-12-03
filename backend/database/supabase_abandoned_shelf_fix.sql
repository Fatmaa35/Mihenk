-- "Bıraktım" rafı Supabase tarafında çalışmıyordu.
--
-- user_books tablosunun kısıtı 'abandoned' değerine izin veriyor ama ilerleme
-- yordamı bu rafı açıkça reddediyordu:
--
--     if p_shelf not in ('to_read', 'reading', 'read') then
--         raise exception 'Invalid shelf';
--
-- Kullanıcı bir kitabı bıraktığında yordam hata fırlatıyor, arayüzde "Veri
-- hizmeti isteği tamamlayamadı" çıkıyordu. Yerel SQLite uygulamasında böyle
-- bir kısıt olmadığı için hata yalnızca üretimde görünüyordu.
--
-- Bırakma gerekçesi de kayboluyordu: sütun tabloda var, API'de var, ama
-- yordamın imzasında yoktu.
--
-- Eski imza bırakılırsa PostgREST iki yordam arasında kalır, bu yüzden önce
-- düşürülüyor.

drop function if exists public.update_reading_progress(text, text, boolean, integer, integer);

create or replace function public.update_reading_progress(
    p_book_id text,
    p_shelf text,
    p_is_favorite boolean default false,
    p_current_page integer default 0,
    p_total_pages integer default null,
    p_abandonment_reason text default null
)
returns setof public.user_books
language plpgsql security invoker set search_path = ''
as $$
declare
    v_user_id uuid := (select auth.uid());
    v_previous_page integer := 0;
    v_pages_read integer := 0;
begin
    if v_user_id is null then raise exception 'Authentication required'; end if;
    if p_shelf not in ('to_read', 'reading', 'read', 'abandoned') then
        raise exception 'Invalid shelf';
    end if;
    if p_current_page < 0 or (p_total_pages is not null and p_total_pages <= 0)
       or (p_total_pages is not null and p_current_page > p_total_pages) then
        raise exception 'Invalid page values';
    end if;

    select coalesce(ub.current_page, 0) into v_previous_page
    from public.user_books ub where ub.user_id = v_user_id and ub.book_id = p_book_id;
    v_previous_page := coalesce(v_previous_page, 0);

    insert into public.user_books (
        user_id, book_id, shelf, is_favorite, current_page, total_pages,
        started_at, finished_at, abandonment_reason
    ) values (
        v_user_id, p_book_id, p_shelf, p_is_favorite, p_current_page, p_total_pages,
        case when p_shelf in ('reading', 'read') then now() end,
        case when p_shelf = 'read' then now() end,
        -- Gerekçe yalnızca bırakılan kitapta anlamlı; başka rafa geçince silinir.
        case when p_shelf = 'abandoned' then p_abandonment_reason end
    )
    on conflict (user_id, book_id) do update set
        shelf = excluded.shelf,
        is_favorite = excluded.is_favorite,
        current_page = excluded.current_page,
        total_pages = excluded.total_pages,
        started_at = coalesce(public.user_books.started_at,
            case when excluded.shelf in ('reading', 'read') then now() end),
        finished_at = case when excluded.shelf = 'read'
            then coalesce(public.user_books.finished_at, now()) else null end,
        abandonment_reason = excluded.abandonment_reason;

    v_pages_read := greatest(p_current_page - v_previous_page, 0);
    if v_pages_read > 0 then
        insert into public.reading_activity(user_id, book_id, pages_read)
        values(v_user_id, p_book_id, v_pages_read);
    end if;

    return query select * from public.user_books ub
        where ub.user_id = v_user_id and ub.book_id = p_book_id;
end;
$$;

revoke execute on function public.update_reading_progress(text, text, boolean, integer, integer, text) from public, anon;
grant execute on function public.update_reading_progress(text, text, boolean, integer, integer, text) to authenticated;
