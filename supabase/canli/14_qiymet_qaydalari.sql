-- HER Society — qiymət qaydaları və bir görüşə bir neçə xüsusi link (4 dekabr 2026)
-- Heç bir məlumat silinmir. Köhnə xüsusi link (hersociety.az/?g=<görüş id>) işləməyə davam edir.
--
-- Qayda (jsonb): {"tek": %, "qrup": true|false, "q": [1-ci %, 2-ci %, 3-cü %, 4-cü %, 5-ci %]}
--   * 1 nəfər müraciət edəndə: standart qiymət − tek %
--   * 2–5 nəfər, "qrup" açıqdırsa: hər nəfərə öz sırasının faizi (q[i])
--   * 2–5 nəfər, "qrup" bağlıdırsa: hamıya tek %
--   Qiymət tam AZN-ə yuvarlaqlaşdırılır. Faiz həmişə görüşün standart qiymətindən (events.price) hesablanır.
-- Müraciət göndərilən anda hər nəfərin qiyməti və cəmi müraciətdə saxlanır — sonra faiz dəyişsə də köhnə müraciətlər dəyişmir.

create or replace function public.qayda_duzgun(q jsonb) returns boolean
language sql immutable set search_path to '' as $$
  select jsonb_typeof(q) = 'object'
    and jsonb_typeof(q->'tek') = 'number' and (q->>'tek')::numeric between 0 and 100
    and jsonb_typeof(q->'qrup') = 'boolean'
    and jsonb_typeof(q->'q') = 'array' and jsonb_array_length(q->'q') = 5
    and not exists (select 1 from jsonb_array_elements(q->'q') x where jsonb_typeof(x) <> 'number' or x::text::numeric not between 0 and 100);
$$;

-- Görüş: saytdakı qayda + qiymət saytda görünsün/görünməsin
alter table public.events add column if not exists sayt_qayda jsonb not null default '{"tek":0,"qrup":false,"q":[0,0,0,0,0]}'::jsonb;
alter table public.events add column if not exists qiymet_goster boolean not null default false;
do $$ begin
  alter table public.events add constraint events_sayt_qayda_duzgun check (public.qayda_duzgun(sayt_qayda));
exception when duplicate_object then null; end $$;
grant select (sayt_qayda, qiymet_goster) on public.events to authenticated;

-- Xüsusi linklər
create table if not exists public.xususi_linkler (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id),
  kod text unique check (kod is null or kod ~ '^[A-Za-z0-9]{6,12}$'),   -- hersociety.az/?d=<kod>; köhnə linkdə boşdur
  kohne boolean not null default false,                                 -- hersociety.az/?g=<görüş id>
  ad text not null check (length(btrim(ad)) between 1 and 80),
  qayda jsonb not null default '{"tek":0,"qrup":false,"q":[0,0,0,0,0]}'::jsonb check (public.qayda_duzgun(qayda)),
  qiymet_goster boolean not null default false,
  aktiv boolean not null default true,
  son_deyisen text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kohne or kod is not null)
);
create unique index if not exists xususi_linkler_tek_kohne on public.xususi_linkler (event_id) where kohne;
create index if not exists xususi_linkler_event_idx on public.xususi_linkler (event_id, created_at);

create or replace function public.xususi_link_kod() returns trigger
language plpgsql set search_path to '' as $$
declare alfa text := 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'; b bytea; k text; i int;
begin
  if tg_op = 'INSERT' and not new.kohne and new.kod is null then
    loop
      b := extensions.gen_random_bytes(7); k := '';
      for i in 0..6 loop k := k || substr(alfa, (get_byte(b, i) % 55) + 1, 1); end loop;
      exit when not exists (select 1 from public.xususi_linkler x where x.kod = k);
    end loop;
    new.kod := k;
  end if;
  if tg_op = 'UPDATE' then
    new.kod := old.kod; new.kohne := old.kohne; new.event_id := old.event_id; new.created_at := old.created_at;   -- link dəyişmir
  end if;
  new.updated_at := now();
  new.son_deyisen := lower(auth.jwt() ->> 'email');
  return new;
end $$;
revoke execute on function public.xususi_link_kod() from public, anon, authenticated;
drop trigger if exists xususi_link_kod on public.xususi_linkler;
create trigger xususi_link_kod before insert or update on public.xususi_linkler for each row execute function public.xususi_link_kod();

alter table public.xususi_linkler enable row level security;
drop policy if exists "xususi linkler oxu" on public.xususi_linkler;
create policy "xususi linkler oxu" on public.xususi_linkler for select to authenticated using (public.is_admin());
drop policy if exists "xususi linkler elave" on public.xususi_linkler;
create policy "xususi linkler elave" on public.xususi_linkler for insert to authenticated with check (public.is_admin());
drop policy if exists "xususi linkler deyis" on public.xususi_linkler;
create policy "xususi linkler deyis" on public.xususi_linkler for update to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.xususi_linkler from anon, authenticated;
grant select, insert on public.xususi_linkler to authenticated;
grant update (ad, qayda, qiymet_goster, aktiv) on public.xususi_linkler to authenticated;   -- silmə icazəsi yoxdur

drop trigger if exists canli_siqnal on public.xususi_linkler;
create trigger canli_siqnal after insert or update or delete on public.xususi_linkler for each statement execute function public.canli_siqnal();

-- Müraciətdə: hansı linkdən gəlib, hər nəfərin qiyməti, cəmi
alter table public.muracietler add column if not exists link_id uuid references public.xususi_linkler(id);
alter table public.muracietler add column if not exists nefer_qiymetler numeric(8,2)[];
alter table public.muracietler add column if not exists cem numeric(10,2);

-- ---------- Hesablama ----------
create or replace function public.qiymet_siyahi(standart numeric, q jsonb, n int) returns numeric[]
language sql immutable set search_path to '' as $$
  select case when standart is null then null else array(
    select round(standart * (100 - case when n = 1 or not coalesce((q->>'qrup')::boolean, false)
                                        then coalesce((q->>'tek')::numeric, 0)
                                        else coalesce((q->'q'->>(i - 1))::numeric, 0) end) / 100, 0)
    from generate_series(1, n) i order by i) end;
$$;

-- Saytda göstərmək üçün: 1–5 nəfər üçün hər nəfərin qiyməti
create or replace function public.qiymet_melumat(standart numeric, q jsonb) returns jsonb
language sql immutable set search_path to '' as $$
  select case when standart is null then null else jsonb_build_object(
    'standart', round(standart, 0),
    'cedvel', (select jsonb_agg(to_jsonb(public.qiymet_siyahi(standart, q, n)) order by n) from generate_series(1, 5) n)) end;
$$;
revoke all on function public.qayda_duzgun(jsonb), public.qiymet_siyahi(numeric, jsonb, int), public.qiymet_melumat(numeric, jsonb) from public;
grant execute on function public.qayda_duzgun(jsonb), public.qiymet_siyahi(numeric, jsonb, int), public.qiymet_melumat(numeric, jsonb) to anon, authenticated;

-- ---------- Sayt üçün (hamı) ----------
-- Açıq görüşün qiyməti (yalnız "qiyməti saytda göstər" açıqdırsa)
create or replace function public.sayt_qiymet(ev uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  select public.qiymet_melumat(e.price, e.sayt_qayda) from public.events e
  where e.id = ev and e.published and e.deleted_at is null and e.qiymet_goster and e.starts_at > now();
$$;

-- Xüsusi link (?d=<kod>)
create or replace function public.xususi_link(kod text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('id', e.id, 'title', e.title, 'topic', e.topic, 'guest_name', e.guest_name, 'guest_title', e.guest_title,
    'starts_at', e.starts_at, 'time_tbd', e.time_tbd, 'venue', e.venue, 'venue_detail', e.venue_detail, 'seats_full', e.seats_full,
    'link', l.kod, 'qiymet', case when l.qiymet_goster then public.qiymet_melumat(e.price, l.qayda) end)
  from public.xususi_linkler l join public.events e on e.id = l.event_id
  where l.kod = xususi_link.kod and not l.kohne and l.aktiv and e.deleted_at is null and e.starts_at > now();
$$;

-- Köhnə xüsusi link (?g=<görüş id>): söndürülübsə görüş göstərilmir
create or replace function public.xususi_gorus(ev uuid)
returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('id', e.id, 'title', e.title, 'topic', e.topic, 'guest_name', e.guest_name, 'guest_title', e.guest_title,
    'starts_at', e.starts_at, 'time_tbd', e.time_tbd, 'venue', e.venue, 'venue_detail', e.venue_detail, 'seats_full', e.seats_full,
    'link', 'g', 'qiymet', case when l.qiymet_goster then public.qiymet_melumat(e.price, l.qayda)
                                when l.id is null and e.qiymet_goster then public.qiymet_melumat(e.price, e.sayt_qayda) end)
  from public.events e left join public.xususi_linkler l on l.event_id = e.id and l.kohne
  where e.id = ev and e.deleted_at is null and e.starts_at > now() and coalesce(l.aktiv, true);
$$;
revoke all on function public.sayt_qiymet(uuid), public.xususi_link(text), public.xususi_gorus(uuid) from public;
grant execute on function public.sayt_qiymet(uuid), public.xususi_link(text), public.xususi_gorus(uuid) to anon, authenticated;

-- ---------- Müraciət (hamı) ----------
-- link: null = sayt, 'g' = köhnə xüsusi link, başqa = xüsusi linkin kodu
create or replace function public.muraciet_gonder(ev uuid, adlar text[], telefon text, razi boolean, tuzaq text, link text)
returns text language plpgsql security definer set search_path to '' as $$
declare a text[] := '{}'; x text; t text := regexp_replace(coalesce(telefon, ''), '[^0-9+]', '', 'g');
        e public.events; l public.xususi_linkler; q jsonb; s numeric[];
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
  if exists (select 1 from public.muracietler m where m.event_id = ev and m.telefon = t and m.status <> 'legv') then return 'artiq'; end if;
  if (select count(*) from public.muracietler m where m.created_at > now() - interval '10 minutes') >= 40 then return 'cox'; end if;
  if (select count(*) from public.muracietler m where m.event_id = ev) >= 2000 then return 'cox'; end if;
  s := public.qiymet_siyahi(e.price, q, cardinality(a));
  insert into public.muracietler (event_id, adlar, telefon, razilik, link_id, nefer_qiymetler, cem)
  values (ev, a, t, true, l.id, s, (select sum(v) from unnest(s) v));
  return 'ok';
end; $$;
revoke all on function public.muraciet_gonder(uuid, text[], text, boolean, text, text) from public;
grant execute on function public.muraciet_gonder(uuid, text[], text, boolean, text, text) to anon, authenticated;

-- Köhnə versiya (telefonda köhnə səhifə açıq qalıbsa): sayt qaydası ilə
create or replace function public.muraciet_gonder(ev uuid, adlar text[], telefon text, razi boolean, tuzaq text default '')
returns text language sql security definer set search_path to '' as $$
  select public.muraciet_gonder(ev, adlar, telefon, razi, tuzaq, null::text);
$$;

-- ---------- Admin: təsdiq/ödənildi — müraciətdə qiymət artıq varsa ona toxunulmur ----------
create or replace function public.muraciet_tesdiq(m uuid)
returns text language plpgsql security definer set search_path to '' as $$
declare r public.muracietler;
begin
  if not public.is_admin() then raise exception 'icaze'; end if;
  select * into r from public.muracietler where id = m for update;
  if not found then return 'tapilmadi'; end if;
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
    qiymet = case when r.cem is null then coalesce(qiymet, (select e.price from public.events e where e.id = r.event_id)) else r.qiymet end,
    son_deyisen = lower(auth.jwt() ->> 'email') where id = m;
  return 'ok';
end; $$;

-- ---------- Köhnə xüsusi linklər siyahıda görünsün ----------
-- Gələcək görüşlər üçün "Köhnə link" qeydi (faiz 0 → görüşün öz qiyməti, əvvəlki kimi). Artıq varsa toxunulmur.
insert into public.xususi_linkler (event_id, kohne, ad)
select e.id, true, 'Əsas xüsusi link' from public.events e
where e.deleted_at is null and e.starts_at > now()
  and not exists (select 1 from public.xususi_linkler l where l.event_id = e.id and l.kohne);

-- ---------- Ehtiyat nüsxəsinə xüsusi linklər də düşür ----------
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
    'muracietler', coalesce((select jsonb_agg(to_jsonb(m) order by m.created_at) from public.muracietler m), '[]'::jsonb),
    'sirket_maddeler', coalesce((select jsonb_agg(to_jsonb(m) order by m.bolme_sira, m.sira) from public.sirket_maddeler m), '[]'::jsonb),
    'sirket_qeydler', coalesce((select jsonb_agg(to_jsonb(q) order by q.vaxt) from public.sirket_qeydler q), '[]'::jsonb),
    'xususi_linkler', coalesce((select jsonb_agg(to_jsonb(l) order by l.created_at) from public.xususi_linkler l), '[]'::jsonb)
  );
$function$;
