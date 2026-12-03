-- HER Society — Şirkət idarəsi (3 dekabr 2026)
-- HERSOCIETY AZ MMC üçün yoxlama siyahısı: birdəfəlik işlər, aylıq / rüblük / illik işlər,
-- hər görüş üçün işlər və "dəyişiklik baş verdikdə" arayışı.
-- SİLMƏ YOXDUR: maddələr arxivə düşür, işarə götürüləndə qeyd silinmir (tamam = false olur),
-- hər dəyişiklikdən əvvəlki vəziyyət tarixçəyə yazılır.
-- Xatırlatmalar: hər gün 09:00 (Bakı) bütün adminlərin telefonuna push (bildiris funksiyası, action "sirket").

create table if not exists public.sirket_maddeler (
  id uuid primary key default gen_random_uuid(),
  bolme text not null check (length(btrim(bolme)) between 1 and 120),
  bolme_sira int not null default 0,
  sira int not null default 0,
  ad text not null check (length(btrim(ad)) between 1 and 300),
  nov text not null check (nov in ('bir', 'ay', 'rub', 'il', 'gorus', 'deyisiklik')),
  gun int check (gun between 1 and 31),          -- ay / rub / il: ayın hansı günü son gündür
  ay int check (ay between 1 and 12),            -- il: hansı ay
  son_tarix date,                                -- bir: son tarix (varsa)
  asili uuid[] not null default '{}',            -- bir: bu maddələr tamamlanandan sonra ...
  is_gunu int check (is_gunu between 1 and 60),  -- ... neçə iş günü ərzində
  xatirlat int[] not null default '{}',          -- son gündən neçə gün əvvəl xatırlatsın (0 = həmin gün)
  basla date,                                    -- dövri işlər bu tarixdən hesablanır (boşdursa — hələ başlamayıb)
  qeyd text,
  arxiv boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by text
);
create index if not exists sirket_maddeler_sira on public.sirket_maddeler(bolme_sira, sira);

create table if not exists public.sirket_qeydler (
  id uuid primary key default gen_random_uuid(),
  madde_id uuid not null references public.sirket_maddeler(id) on delete restrict,
  dovr text not null default '',   -- bir: '' · ay/rub/il: son günün tarixi (YYYY-MM-DD) · gorus: görüşün id-si
  tamam boolean not null default true,
  kim text,
  vaxt timestamptz not null default now(),
  qeyd text,
  unique (madde_id, dovr)
);

create table if not exists public.sirket_tarixce (
  id bigint generated always as identity primary key,
  cedvel text not null,
  setir_id uuid not null,
  evvelki jsonb not null,
  created_at timestamptz not null default now(),
  kim text
);
create index if not exists sirket_tarixce_setir on public.sirket_tarixce(setir_id, created_at desc);

create or replace function public.sirket_yenilendi() returns trigger
language plpgsql security definer set search_path to '' as $$
declare k text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if tg_table_name = 'sirket_maddeler' then
    new.updated_at := now();
    new.updated_by := k;
  end if;
  if tg_op = 'UPDATE' then
    insert into public.sirket_tarixce (cedvel, setir_id, evvelki, kim) values (tg_table_name, old.id, to_jsonb(old), k);
  end if;
  return new;
end; $$;
revoke execute on function public.sirket_yenilendi() from public, anon, authenticated;

drop trigger if exists sirket_madde_yeni on public.sirket_maddeler;
create trigger sirket_madde_yeni before insert or update on public.sirket_maddeler for each row execute function public.sirket_yenilendi();
drop trigger if exists sirket_qeyd_yeni on public.sirket_qeydler;
create trigger sirket_qeyd_yeni before update on public.sirket_qeydler for each row execute function public.sirket_yenilendi();

-- İcazələr: yalnız adminlər; silmə yoxdur; işarələmə yalnız funksiya ilə
alter table public.sirket_maddeler enable row level security;
alter table public.sirket_qeydler enable row level security;
alter table public.sirket_tarixce enable row level security;
revoke all on public.sirket_maddeler, public.sirket_qeydler, public.sirket_tarixce from anon, authenticated;
grant select, insert, update on public.sirket_maddeler to authenticated;
grant select on public.sirket_qeydler, public.sirket_tarixce to authenticated;

drop policy if exists "sirket madde oxu" on public.sirket_maddeler;
create policy "sirket madde oxu" on public.sirket_maddeler for select to authenticated using (public.is_admin());
drop policy if exists "sirket madde elave" on public.sirket_maddeler;
create policy "sirket madde elave" on public.sirket_maddeler for insert to authenticated with check (public.is_admin());
drop policy if exists "sirket madde deyis" on public.sirket_maddeler;
create policy "sirket madde deyis" on public.sirket_maddeler for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "sirket qeyd oxu" on public.sirket_qeydler;
create policy "sirket qeyd oxu" on public.sirket_qeydler for select to authenticated using (public.is_admin());
drop policy if exists "sirket tarixce oxu" on public.sirket_tarixce;
create policy "sirket tarixce oxu" on public.sirket_tarixce for select to authenticated using (public.is_admin());

-- İşarələ / işarəni götür (heç nə silinmir)
create or replace function public.sirket_isarele(m uuid, d text, t boolean, q text default null)
returns public.sirket_qeydler language plpgsql security definer set search_path to '' as $$
declare r public.sirket_qeydler; k text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if not public.is_admin() then raise exception 'icaze'; end if;
  if not exists (select 1 from public.sirket_maddeler where id = m) then raise exception 'tapilmadi'; end if;
  insert into public.sirket_qeydler (madde_id, dovr, tamam, kim, vaxt, qeyd)
  values (m, coalesce(d, ''), t, k, now(), nullif(btrim(coalesce(q, '')), ''))
  on conflict (madde_id, dovr) do update
    set tamam = excluded.tamam, kim = excluded.kim, vaxt = excluded.vaxt,
        qeyd = coalesce(excluded.qeyd, public.sirket_qeydler.qeyd)
  returning * into r;
  return r;
end; $$;
revoke all on function public.sirket_isarele(uuid, text, boolean, text) from public, anon;
grant execute on function public.sirket_isarele(uuid, text, boolean, text) to authenticated;

-- N iş günü sonra (şənbə və bazar sayılmır; bayramlar nəzərə alınmır)
create or replace function public.sirket_is_gunu(d date, n int) returns date
language plpgsql immutable set search_path to '' as $$
declare x date := d; i int := 0;
begin
  while i < n loop
    x := x + 1;
    if extract(isodow from x) < 6 then i := i + 1; end if;
  end loop;
  return x;
end; $$;

-- Bir maddənin [ilk, son] aralığına düşən son tarixləri (dövri işlər üçün)
create or replace function public.sirket_tarixler(m public.sirket_maddeler, son date)
returns setof date language plpgsql stable set search_path to '' as $$
declare y int; mo int; d date; ilk date := m.basla;
begin
  if ilk is null or m.nov not in ('ay', 'rub', 'il') then return; end if;
  for y in extract(year from ilk)::int .. extract(year from son)::int loop
    for mo in 1 .. 12 loop
      if m.nov = 'rub' and mo not in (1, 4, 7, 10) then continue; end if;
      if m.nov = 'il' and mo <> coalesce(m.ay, 12) then continue; end if;
      d := make_date(y, mo, 1);
      d := d + (least(coalesce(m.gun, 1), extract(day from (d + interval '1 month' - interval '1 day'))::int) - 1);
      if d >= ilk and d <= son then return next d; end if;
    end loop;
  end loop;
end; $$;

-- Bu gün xatırlatılacaq işlər (yalnız server)
create or replace function public.sirket_bugun()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare bugun date := (now() at time zone 'Asia/Baku')::date; m public.sirket_maddeler; d date; f int; n int;
  netice jsonb := '[]'::jsonb;
begin
  for m in select * from public.sirket_maddeler where not arxiv and nov in ('bir', 'ay', 'rub', 'il') order by bolme_sira, sira loop
    if m.nov = 'bir' then
      d := m.son_tarix;
      if cardinality(m.asili) > 0 then
        select count(*) into n from unnest(m.asili) a
          where not exists (select 1 from public.sirket_qeydler q where q.madde_id = a and q.dovr = '' and q.tamam);
        if n > 0 then continue; end if;
        select public.sirket_is_gunu(max((q.vaxt at time zone 'Asia/Baku')::date), coalesce(m.is_gunu, 5)) into d
          from public.sirket_qeydler q where q.madde_id = any(m.asili) and q.dovr = '' and q.tamam;
      end if;
      if d is null then continue; end if;
      if exists (select 1 from public.sirket_qeydler q where q.madde_id = m.id and q.dovr = '' and q.tamam) then continue; end if;
      f := d - bugun;
      if f = any(m.xatirlat) or (f < 0 and (-f) % 3 = 0) then
        netice := netice || jsonb_build_object('ad', m.ad, 'fərq', f);
      end if;
    else
      for d in select * from public.sirket_tarixler(m, bugun + 60) loop
        if exists (select 1 from public.sirket_qeydler q where q.madde_id = m.id and q.dovr = to_char(d, 'YYYY-MM-DD') and q.tamam) then continue; end if;
        f := d - bugun;
        if f = any(m.xatirlat) or (f < 0 and (-f) % 3 = 0) then
          netice := netice || jsonb_build_object('ad', m.ad, 'fərq', f);
        end if;
      end loop;
    end if;
  end loop;
  return netice;
end; $$;
revoke all on function public.sirket_bugun() from public, anon, authenticated;
grant execute on function public.sirket_bugun() to service_role;

-- Hər gün 09:00 Bakı (05:00 UTC)
select cron.unschedule('sirket-xatirlatma') where exists (select 1 from cron.job where jobname = 'sirket-xatirlatma');
select cron.schedule('sirket-xatirlatma', '0 5 * * *', $c$
  select net.http_post(
    url := 'https://bxykddiqsxwnwfrgnutm.supabase.co/functions/v1/bildiris',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-acar', (select p.acar from gizli.push p where p.id = 1)),
    body := jsonb_build_object('action', 'sirket'),
    timeout_milliseconds := 30000);
$c$);

-- Gecəlik ehtiyat nüsxəsinə şirkət siyahısı da daxil olsun
CREATE OR REPLACE FUNCTION ehtiyat.canli()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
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
    'sirket_qeydler', coalesce((select jsonb_agg(to_jsonb(q) order by q.vaxt) from public.sirket_qeydler q), '[]'::jsonb)
  );
$function$;
