-- HER Society — müraciəti "silmək" (gizlətmək) və yeni müraciətlərin qiymətinin canlı yenilənməsi (4 dekabr 2026)
-- Qayda (dəyişməz): bazadan heç nə silinmir. "Sil" müraciəti siyahıdan, yer sayından və gəlirdən çıxarır,
-- kartlarını "ləğv olunub" edir; qeyd bazada qalır və "Silinənlər" bölməsindən bərpa oluna bilər.

alter table public.muracietler add column if not exists silinib_at timestamptz;
alter table public.muracietler add column if not exists silen text;

-- Eyni nömrə bir görüşə bir aktiv müraciət (silinmiş müraciət nömrəni tutmur)
drop index if exists public.muracietler_tek_nomre;
create unique index if not exists muracietler_tek_nomre on public.muracietler (event_id, telefon) where status <> 'legv' and silinib_at is null;

-- Sil / bərpa et
create or replace function public.muraciet_sil(m uuid, sil boolean default true)
returns text language plpgsql security definer set search_path to '' as $$
declare r public.muracietler;
begin
  if not public.is_admin() then raise exception 'icaze'; end if;
  select * into r from public.muracietler where id = m for update;
  if not found then return 'tapilmadi'; end if;
  if sil then
    if r.silinib_at is not null then return 'ok'; end if;
    update public.tickets set revoked = true where muraciet_id = m;
    update public.muracietler set silinib_at = now(), silen = lower(auth.jwt() ->> 'email'), son_deyisen = lower(auth.jwt() ->> 'email') where id = m;
  else
    if r.silinib_at is null then return 'ok'; end if;
    if r.status <> 'legv' and exists (select 1 from public.muracietler x where x.event_id = r.event_id and x.telefon = r.telefon
        and x.status <> 'legv' and x.silinib_at is null and x.id <> m) then return 'artiq'; end if;
    if r.status = 'odenildi' then update public.tickets set revoked = false where muraciet_id = m; end if;
    update public.muracietler set silinib_at = null, silen = null, son_deyisen = lower(auth.jwt() ->> 'email') where id = m;
  end if;
  return 'ok';
end; $$;
revoke all on function public.muraciet_sil(uuid, boolean) from public, anon;
grant execute on function public.muraciet_sil(uuid, boolean) to authenticated;

-- Silinmiş müraciətlə heç bir əməliyyat aparılmır
create or replace function public.muraciet_tesdiq(m uuid)
returns text language plpgsql security definer set search_path to '' as $$
declare r public.muracietler;
begin
  if not public.is_admin() then raise exception 'icaze'; end if;
  select * into r from public.muracietler where id = m for update;
  if not found or r.silinib_at is not null then return 'tapilmadi'; end if;
  if r.status <> 'yeni' then return r.status; end if;
  update public.muracietler set status = 'tesdiq', tesdiq_at = now(),
    qiymet = case when r.cem is null then (select e.price from public.events e where e.id = r.event_id) else r.qiymet end,
    son_deyisen = lower(auth.jwt() ->> 'email') where id = m;
  return 'ok';
end; $$;

create or replace function public.muraciet_odenildi(m uuid)
returns text language plpgsql security definer set search_path to '' as $$
declare r public.muracietler; ad text; n int; k text; s text; i int;
        alfa text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
        b62 text := 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
        bayt bytea;
begin
  if not public.is_admin() then raise exception 'icaze'; end if;
  select * into r from public.muracietler where id = m for update;
  if not found or r.silinib_at is not null then return 'tapilmadi'; end if;
  if r.status not in ('yeni', 'tesdiq') then return r.status; end if;
  if not exists (select 1 from public.tickets t where t.muraciet_id = m) then
    perform 1 from public.events e where e.id = r.event_id for update;
    select coalesce(max(t.num), 0) into n from public.tickets t where t.event_id = r.event_id;
    foreach ad in array r.adlar loop
      n := n + 1;
      loop
        bayt := extensions.gen_random_bytes(6); k := '';
        for i in 0..5 loop k := k || substr(alfa, (get_byte(bayt, i) % 31) + 1, 1); end loop;
        exit when not exists (select 1 from public.tickets t where t.event_id = r.event_id and t.code = k);
      end loop;
      bayt := extensions.gen_random_bytes(24); s := '';
      for i in 0..23 loop s := s || substr(b62, (get_byte(bayt, i) % 62) + 1, 1); end loop;
      insert into public.tickets (event_id, num, name, code, secret, created_by, muraciet_id)
      values (r.event_id, n, ad, k, s, lower(auth.jwt() ->> 'email'), m);
    end loop;
  end if;
  update public.muracietler set status = 'odenildi', odenildi_at = now(),
    tesdiq_at = coalesce(tesdiq_at, now()),
    qiymet = case when r.cem is null then coalesce(qiymet, (select e.price from public.events e where e.id = r.event_id)) else r.qiymet end,
    son_deyisen = lower(auth.jwt() ->> 'email') where id = m;
  return 'ok';
end; $$;

create or replace function public.muraciet_legv(m uuid, sebeb text)
returns text language plpgsql security definer set search_path to '' as $$
declare r public.muracietler;
begin
  if not public.is_admin() then raise exception 'icaze'; end if;
  select * into r from public.muracietler where id = m for update;
  if not found or r.silinib_at is not null then return 'tapilmadi'; end if;
  if r.status = 'legv' then return 'legv'; end if;
  update public.tickets set revoked = true where muraciet_id = m;
  update public.muracietler set status = 'legv', legv_at = now(), legv_sebebi = nullif(left(btrim(coalesce(sebeb, '')), 500), ''),
    son_deyisen = lower(auth.jwt() ->> 'email') where id = m;
  return 'ok';
end; $$;

create or replace function public.muraciet_berpa(m uuid)
returns text language plpgsql security definer set search_path to '' as $$
declare r public.muracietler;
begin
  if not public.is_admin() then raise exception 'icaze'; end if;
  select * into r from public.muracietler where id = m for update;
  if not found or r.silinib_at is not null then return 'tapilmadi'; end if;
  if r.status <> 'legv' then return r.status; end if;
  if exists (select 1 from public.muracietler x where x.event_id = r.event_id and x.telefon = r.telefon and x.status <> 'legv' and x.silinib_at is null and x.id <> m) then return 'artiq'; end if;
  update public.tickets set revoked = false where muraciet_id = m;
  update public.muracietler set
    status = case when r.odenildi_at is not null then 'odenildi' when r.tesdiq_at is not null then 'tesdiq' else 'yeni' end,
    son_deyisen = lower(auth.jwt() ->> 'email') where id = m;
  return 'ok';
end; $$;

-- Müraciət (saytdan): silinmiş müraciət nömrəni tutmur
create or replace function public.muraciet_gonder(ev uuid, adlar text[], telefon text, razi boolean, tuzaq text, link text)
returns text language plpgsql security definer set search_path to '' as $$
declare a text[] := '{}'; x text; t text := regexp_replace(coalesce(telefon, ''), '[^0-9+]', '', 'g');
        e public.events; l public.xususi_linkler; q jsonb; s numeric[];
begin
  if coalesce(tuzaq, '') <> '' then return 'ok'; end if;
  if not coalesce(razi, false) then return 'razilik'; end if;
  if t !~ '^\+[1-9][0-9]{7,14}$' then return 'nomre'; end if;
  foreach x in array coalesce(adlar, '{}') loop
    x := regexp_replace(btrim(x), '\s+', ' ', 'g');
    if length(x) < 3 or length(x) > 80 or position(' ' in x) = 0 then return 'ad'; end if;
    a := a || x;
  end loop;
  if cardinality(a) < 1 or cardinality(a) > 5 then return 'ad'; end if;
  select * into e from public.events where id = ev and deleted_at is null and starts_at > now();
  if not found then return 'bagli'; end if;
  if e.seats_full then return 'dolub'; end if;
  q := e.sayt_qayda;
  if link = 'g' then
    select * into l from public.xususi_linkler where event_id = ev and kohne;
    if found and not l.aktiv then return 'link'; end if;
    if found then q := l.qayda; end if;
  elsif coalesce(link, '') <> '' then
    select * into l from public.xususi_linkler where kod = link and event_id = ev and not kohne;
    if not found or not l.aktiv then return 'link'; end if;
    q := l.qayda;
  end if;
  if exists (select 1 from public.muracietler m where m.event_id = ev and m.telefon = t and m.status <> 'legv' and m.silinib_at is null) then return 'artiq'; end if;
  if (select count(*) from public.muracietler m where m.created_at > now() - interval '10 minutes') >= 40 then return 'cox'; end if;
  if (select count(*) from public.muracietler m where m.event_id = ev) >= 2000 then return 'cox'; end if;
  s := public.qiymet_siyahi(e.price, q, cardinality(a));
  insert into public.muracietler (event_id, adlar, telefon, razilik, link_id, nefer_qiymetler, cem)
  values (ev, a, t, true, l.id, s, (select sum(v) from unnest(s) v));
  return 'ok';
end; $$;

-- ---------- Yeni (hələ təsdiqlənməmiş) müraciətlərin qiyməti canlı yenilənir ----------
-- Standart qiymət və ya endirim dəyişəndə "Yeni" müraciətlər təzə qaydaya keçir.
-- Təsdiqlənmiş (ödəniş mesajı getmiş) və ödənilmiş müraciətlərin qiymətinə toxunulmur.
create or replace function public.muraciet_qiymet_yenile(ev uuid)
returns void language sql security definer set search_path to '' as $$
  update public.muracietler m set
    nefer_qiymetler = s.v, cem = (select sum(x) from unnest(s.v) x)
  from (
    select m2.id, public.qiymet_siyahi(e.price, coalesce(l.qayda, e.sayt_qayda), cardinality(m2.adlar)) v
    from public.muracietler m2
    join public.events e on e.id = m2.event_id
    left join public.xususi_linkler l on l.id = m2.link_id
    where m2.event_id = ev and m2.status = 'yeni' and m2.silinib_at is null
  ) s
  where m.id = s.id and m.nefer_qiymetler is distinct from s.v;
$$;
revoke all on function public.muraciet_qiymet_yenile(uuid) from public, anon, authenticated;

create or replace function public.qiymet_deyisdi() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if tg_table_name = 'events' then
    if new.price is distinct from old.price or new.sayt_qayda is distinct from old.sayt_qayda then
      perform public.muraciet_qiymet_yenile(new.id);
    end if;
  elsif new.qayda is distinct from old.qayda then
    perform public.muraciet_qiymet_yenile(new.event_id);
  end if;
  return null;
end $$;
revoke all on function public.qiymet_deyisdi() from public, anon, authenticated;
drop trigger if exists qiymet_deyisdi on public.events;
create trigger qiymet_deyisdi after update of price, sayt_qayda on public.events for each row execute function public.qiymet_deyisdi();
drop trigger if exists qiymet_deyisdi on public.xususi_linkler;
create trigger qiymet_deyisdi after update of qayda on public.xususi_linkler for each row execute function public.qiymet_deyisdi();

-- Bildiriş serveri: silinmiş müraciət haqqında məlumat vermir
-- (push_server 'muraciet' yalnız yeni müraciət anında çağırılır — dəyişiklik lazım deyil)
