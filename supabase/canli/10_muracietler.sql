-- HER Society — iştirak müraciətləri (2 dekabr 2026)
-- Saytda "İştirak etmək istəyirəm" → müraciət → admin: təsdiq → ödənildi (kartlar yaranır) / ləğv.
-- Heç nə silinmir: ləğv olunan müraciət statusla qalır, kartlar yalnız "ləğv olunub" olur.

-- ---------- Görüşdə yeni sahələr (yalnız admin görür; saytda yalnız seats_full) ----------
alter table public.events add column if not exists price numeric(8,2) check (price is null or price >= 0);
alter table public.events add column if not exists capacity integer check (capacity is null or capacity between 1 and 1000);
alter table public.events add column if not exists seats_full boolean not null default false;
grant select (seats_full) on public.events to anon;

-- ---------- Müraciətlər ----------
create table if not exists public.muracietler (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id),
  adlar text[] not null check (cardinality(adlar) between 1 and 5),
  telefon text not null check (telefon ~ '^\+[1-9][0-9]{7,14}$'),
  razilik boolean not null check (razilik),
  status text not null default 'yeni' check (status in ('yeni', 'tesdiq', 'odenildi', 'legv')),
  qiymet numeric(8,2),                 -- təsdiq anındakı nəfər qiyməti (sonra görüşdə dəyişsə də qalır)
  legv_sebebi text check (legv_sebebi is null or length(legv_sebebi) <= 500),
  qeyd text check (qeyd is null or length(qeyd) <= 1000),   -- adminin öz qeydi
  tesdiq_at timestamptz,
  odenildi_at timestamptz,
  legv_at timestamptz,
  odenis_mesaj_at timestamptz,         -- WhatsApp: ödəniş mesajı açıldı
  kart_mesaj_at timestamptz,           -- WhatsApp: kart mesajı açıldı
  legv_mesaj_at timestamptz,           -- WhatsApp: ləğv mesajı açıldı
  odenis_ref text,                     -- gələcəkdə bankın əməliyyat nömrəsi
  son_deyisen text,
  created_at timestamptz not null default now()
);
create index if not exists muracietler_event_idx on public.muracietler (event_id, created_at desc);
-- Eyni nömrə bir görüşə bir aktiv müraciət
create unique index if not exists muracietler_tek_nomre on public.muracietler (event_id, telefon) where status <> 'legv';

alter table public.tickets add column if not exists muraciet_id uuid references public.muracietler(id);

alter table public.muracietler enable row level security;
drop policy if exists "muracietler oxu" on public.muracietler;
create policy "muracietler oxu" on public.muracietler for select to authenticated using (public.is_admin());
drop policy if exists "muracietler qeyd" on public.muracietler;
create policy "muracietler qeyd" on public.muracietler for update to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.muracietler from anon, authenticated;
grant select on public.muracietler to authenticated;
grant update (qeyd, odenis_mesaj_at, kart_mesaj_at, legv_mesaj_at) on public.muracietler to authenticated;

-- ---------- Bildiriş (web push) ayarları — heç kim görmür, yalnız server ----------
create table if not exists gizli.push (
  id int primary key default 1 check (id = 1),
  acar text not null default encode(extensions.gen_random_bytes(32), 'hex'),  -- baza → bildiriş funksiyası
  vapid_public text,
  vapid_private text
);
insert into gizli.push (id) values (1) on conflict do nothing;

create table if not exists gizli.push_abune (
  id bigint generated always as identity primary key,
  email text not null,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  aktiv boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- Saytdan müraciət (hamı) ----------
create or replace function public.muraciet_gonder(ev uuid, adlar text[], telefon text, razi boolean, tuzaq text default '')
returns text language plpgsql security definer set search_path to '' as $$
declare a text[] := '{}'; x text; t text := regexp_replace(coalesce(telefon, ''), '[^0-9+]', '', 'g');
begin
  if coalesce(tuzaq, '') <> '' then return 'ok'; end if;              -- bot
  if not coalesce(razi, false) then return 'razilik'; end if;
  if t !~ '^\+[1-9][0-9]{7,14}$' then return 'nomre'; end if;
  foreach x in array coalesce(adlar, '{}') loop
    x := regexp_replace(btrim(x), '\s+', ' ', 'g');
    if length(x) < 3 or length(x) > 80 or position(' ' in x) = 0 then return 'ad'; end if;
    a := a || x;
  end loop;
  if cardinality(a) < 1 or cardinality(a) > 5 then return 'ad'; end if;
  if not exists (select 1 from public.events e where e.id = ev and e.deleted_at is null and e.starts_at > now()) then return 'bagli'; end if;
  if exists (select 1 from public.events e where e.id = ev and e.seats_full) then return 'dolub'; end if;
  if exists (select 1 from public.muracietler m where m.event_id = ev and m.telefon = t and m.status <> 'legv') then return 'artiq'; end if;
  if (select count(*) from public.muracietler m where m.created_at > now() - interval '10 minutes') >= 40 then return 'cox'; end if;
  if (select count(*) from public.muracietler m where m.event_id = ev) >= 2000 then return 'cox'; end if;
  insert into public.muracietler (event_id, adlar, telefon, razilik) values (ev, a, t, true);
  return 'ok';
end; $$;
revoke all on function public.muraciet_gonder(uuid, text[], text, boolean, text) from public;
grant execute on function public.muraciet_gonder(uuid, text[], text, boolean, text) to anon, authenticated;

-- Yeni müraciət → adminlərə bildiriş
create or replace function public.muraciet_bildiris()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  perform net.http_post(
    url := 'https://bxykddiqsxwnwfrgnutm.supabase.co/functions/v1/bildiris',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-acar', (select p.acar from gizli.push p where p.id = 1)),
    body := jsonb_build_object('action', 'yeni', 'id', new.id),
    timeout_milliseconds := 20000);
  return new;
exception when others then return new;  -- bildiriş alınmasa da müraciət saxlanır
end; $$;
revoke all on function public.muraciet_bildiris() from public, anon, authenticated;
drop trigger if exists muraciet_bildiris on public.muracietler;
create trigger muraciet_bildiris after insert on public.muracietler for each row execute function public.muraciet_bildiris();

-- ---------- Admin əməliyyatları ----------
create or replace function public.muraciet_tesdiq(m uuid)
returns text language plpgsql security definer set search_path to '' as $$
declare r public.muracietler;
begin
  if not public.is_admin() then raise exception 'icaze'; end if;
  select * into r from public.muracietler where id = m for update;
  if not found then return 'tapilmadi'; end if;
  if r.status <> 'yeni' then return r.status; end if;
  update public.muracietler set status = 'tesdiq', tesdiq_at = now(),
    qiymet = (select e.price from public.events e where e.id = r.event_id),
    son_deyisen = lower(auth.jwt() ->> 'email') where id = m;
  return 'ok';
end; $$;

-- Ödənildi: hər ad üçün dəvət kartı yaranır (təkrar basılsa yenisi yaranmır)
create or replace function public.muraciet_odenildi(m uuid)
returns text language plpgsql security definer set search_path to '' as $$
declare r public.muracietler; ad text; n int; k text; s text; i int;
        alfa text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
        b62 text := 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
        bayt bytea;
begin
  if not public.is_admin() then raise exception 'icaze'; end if;
  select * into r from public.muracietler where id = m for update;
  if not found then return 'tapilmadi'; end if;
  if r.status not in ('yeni', 'tesdiq') then return r.status; end if;
  if not exists (select 1 from public.tickets t where t.muraciet_id = m) then
    perform 1 from public.events e where e.id = r.event_id for update;   -- nömrələr toqquşmasın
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
    qiymet = coalesce(qiymet, (select e.price from public.events e where e.id = r.event_id)),
    son_deyisen = lower(auth.jwt() ->> 'email') where id = m;
  return 'ok';
end; $$;

-- Ləğv: müraciət qalır, kartları varsa "ləğv olunub" olur
create or replace function public.muraciet_legv(m uuid, sebeb text)
returns text language plpgsql security definer set search_path to '' as $$
declare r public.muracietler;
begin
  if not public.is_admin() then raise exception 'icaze'; end if;
  select * into r from public.muracietler where id = m for update;
  if not found then return 'tapilmadi'; end if;
  if r.status = 'legv' then return 'legv'; end if;
  update public.tickets set revoked = true where muraciet_id = m;
  update public.muracietler set status = 'legv', legv_at = now(), legv_sebebi = nullif(left(btrim(coalesce(sebeb, '')), 500), ''),
    son_deyisen = lower(auth.jwt() ->> 'email') where id = m;
  return 'ok';
end; $$;

-- Ləğvi geri qaytarmaq (səhv basılıbsa)
create or replace function public.muraciet_berpa(m uuid)
returns text language plpgsql security definer set search_path to '' as $$
declare r public.muracietler;
begin
  if not public.is_admin() then raise exception 'icaze'; end if;
  select * into r from public.muracietler where id = m for update;
  if not found then return 'tapilmadi'; end if;
  if r.status <> 'legv' then return r.status; end if;
  if exists (select 1 from public.muracietler x where x.event_id = r.event_id and x.telefon = r.telefon and x.status <> 'legv' and x.id <> m) then return 'artiq'; end if;
  update public.tickets set revoked = false where muraciet_id = m;
  update public.muracietler set
    status = case when r.odenildi_at is not null then 'odenildi' when r.tesdiq_at is not null then 'tesdiq' else 'yeni' end,
    son_deyisen = lower(auth.jwt() ->> 'email') where id = m;
  return 'ok';
end; $$;

revoke all on function public.muraciet_tesdiq(uuid), public.muraciet_odenildi(uuid), public.muraciet_legv(uuid, text), public.muraciet_berpa(uuid) from public, anon;
grant execute on function public.muraciet_tesdiq(uuid), public.muraciet_odenildi(uuid), public.muraciet_legv(uuid, text), public.muraciet_berpa(uuid) to authenticated;

-- ---------- Bildirişlər (admin telefonu) ----------
create or replace function public.push_abune_ol(son text, acar1 text, acar2 text)
returns boolean language plpgsql security definer set search_path to '' as $$
begin
  if not public.is_admin() then raise exception 'icaze'; end if;
  if son !~ '^https://' or length(son) > 1000 or length(acar1) > 200 or length(acar2) > 100 then raise exception 'yanlis'; end if;
  insert into gizli.push_abune (email, endpoint, p256dh, auth) values (lower(auth.jwt() ->> 'email'), son, acar1, acar2)
  on conflict (endpoint) do update set email = excluded.email, p256dh = excluded.p256dh, auth = excluded.auth, aktiv = true;
  return true;
end; $$;
create or replace function public.push_abune_veziyyet(son text)
returns boolean language sql stable security definer set search_path to '' as $$
  select public.is_admin() and exists (select 1 from gizli.push_abune a where a.endpoint = son and a.aktiv);
$$;
create or replace function public.push_abune_sondur(son text)
returns boolean language plpgsql security definer set search_path to '' as $$
begin
  if not public.is_admin() then raise exception 'icaze'; end if;
  update gizli.push_abune a set aktiv = false where a.endpoint = son;
  return true;
end; $$;
revoke all on function public.push_abune_ol(text, text, text), public.push_abune_veziyyet(text), public.push_abune_sondur(text) from public, anon;
grant execute on function public.push_abune_ol(text, text, text), public.push_abune_veziyyet(text), public.push_abune_sondur(text) to authenticated;

-- Server (bildiriş funksiyası) üçün
create or replace function public.push_server(emr text, data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare p gizli.push;
begin
  select * into p from gizli.push where id = 1;
  if emr = 'ayar' then
    return jsonb_build_object('acar', p.acar, 'public', p.vapid_public, 'private', p.vapid_private);
  elsif emr = 'acar_saxla' then
    update gizli.push set vapid_public = data->>'public', vapid_private = data->>'private' where id = 1 and vapid_public is null;
    select * into p from gizli.push where id = 1;
    return jsonb_build_object('public', p.vapid_public, 'private', p.vapid_private);
  elsif emr = 'abuneler' then
    return coalesce((select jsonb_agg(jsonb_build_object('endpoint', a.endpoint, 'p256dh', a.p256dh, 'auth', a.auth, 'email', a.email))
      from gizli.push_abune a join public.admins ad on ad.email = a.email and ad.active
      where a.aktiv and (data->>'email' is null or a.email = data->>'email')), '[]'::jsonb);
  elsif emr = 'kohne' then
    update gizli.push_abune a set aktiv = false where a.endpoint = data->>'endpoint';
    return '{}'::jsonb;
  elsif emr = 'muraciet' then
    return (select jsonb_build_object('adlar', m.adlar, 'event', e.title, 'tarix', e.starts_at, 'event_id', e.id)
      from public.muracietler m join public.events e on e.id = m.event_id where m.id = (data->>'id')::uuid);
  end if;
  return null;
end; $$;
revoke all on function public.push_server(text, jsonb) from public, anon, authenticated;
grant execute on function public.push_server(text, jsonb) to service_role;

-- Ehtiyat nüsxəsinə müraciətlər də düşür
CREATE OR REPLACE FUNCTION ehtiyat.canli()
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'versiya', 1,
    'vaxt', now(),
    'events', coalesce((select jsonb_agg(to_jsonb(e) order by e.starts_at) from public.events e), '[]'::jsonb),
    'tickets', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.tickets t), '[]'::jsonb),
    'photos', coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at) from public.photos p), '[]'::jsonb),
    'feedback', coalesce((select jsonb_agg(to_jsonb(f) order by f.created_at) from public.feedback f), '[]'::jsonb),
    'admins', coalesce((select jsonb_agg(jsonb_build_object('email', a.email, 'super', a.super, 'active', a.active)) from public.admins a), '[]'::jsonb),
    'budce_mekanlar', coalesce((select jsonb_agg(to_jsonb(m) order by m.created_at) from public.budce_mekanlar m), '[]'::jsonb),
    'budce_menyular', coalesce((select jsonb_agg(to_jsonb(m) order by m.created_at) from public.budce_menyular m), '[]'::jsonb),
    'budce_hesablar', coalesce((select jsonb_agg(to_jsonb(h) order by h.created_at) from public.budce_hesablar h), '[]'::jsonb),
    'muracietler', coalesce((select jsonb_agg(to_jsonb(m) order by m.created_at) from public.muracietler m), '[]'::jsonb)
  );
$function$;

-- Admin (authenticated) sütun icazələri
grant select (price, capacity, seats_full) on public.events to authenticated;
grant select (muraciet_id) on public.tickets to authenticated;

-- ---------- 2 dekabr (gec): xüsusi link + silinmə qaydası ----------
-- Müraciəti olan görüş birdəfəlik silinmir (müraciət qeydləri qalır)
CREATE OR REPLACE FUNCTION ehtiyat.temizle()
 RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO ''
AS $function$
  delete from public.events e where e.deleted_at < now() - interval '30 days'
    and not exists (select 1 from public.photos p where p.event_id = e.id)
    and not exists (select 1 from public.muracietler m where m.event_id = e.id);
$function$;

-- Xüsusi link (hersociety.az/?g=<id>): gizli görüş də yalnız linki olana görünür
create or replace function public.xususi_gorus(ev uuid)
returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('id', e.id, 'title', e.title, 'topic', e.topic, 'guest_name', e.guest_name, 'guest_title', e.guest_title,
    'starts_at', e.starts_at, 'time_tbd', e.time_tbd, 'venue', e.venue, 'venue_detail', e.venue_detail, 'seats_full', e.seats_full)
  from public.events e where e.id = ev and e.deleted_at is null and e.starts_at > now();
$$;
revoke all on function public.xususi_gorus(uuid) from public;
grant execute on function public.xususi_gorus(uuid) to anon, authenticated;
-- muraciet_gonder: "e.published" şərti çıxarıldı — gizli görüşə yalnız xüsusi link ilə müraciət olunur (id başqa yerdə görünmür)
