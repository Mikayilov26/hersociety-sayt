-- HER Society — "Bizə yazın" forması və captcha (22 dekabr 2026)
-- Saytdakı hər iki forma `forma` server funksiyası ilə göndərilir: əvvəl captcha (Cloudflare Turnstile) yoxlanır, sonra bazaya yazılır.
-- Captcha-nın gizli açarı yalnız Cloudflare-də `hersociety-captcha` Worker-indədir (bazada, kodda, Supabase-də yoxdur).
-- Yalnız yeni cədvəl/funksiya əlavə olunur; mövcud məlumat dəyişmir və silinmir.
create table if not exists public.mesajlar (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  ad text not null check (length(ad) between 2 and 80),
  elaqe text not null check (length(elaqe) between 5 and 120),
  metn text not null check (length(metn) between 3 and 2000),
  razilik boolean not null default true,
  oxunub_at timestamptz,
  oxuyan text
);
create index if not exists mesajlar_vaxt on public.mesajlar (created_at desc);
alter table public.mesajlar enable row level security;
revoke all on public.mesajlar from public, anon, authenticated;
grant select on public.mesajlar to authenticated;
drop policy if exists "mesajlar oxu" on public.mesajlar;
create policy "mesajlar oxu" on public.mesajlar for select to authenticated using (public.is_admin());

create or replace function public.mesaj_gonder(ad text, elaqe text, metn text, razi boolean, tuzaq text default '')
returns text language plpgsql security definer set search_path to '' as $$
declare a text := regexp_replace(btrim(coalesce(ad, '')), '\s+', ' ', 'g'); e text := btrim(coalesce(elaqe, '')); t text := btrim(coalesce(metn, ''));
begin
  if coalesce(tuzaq, '') <> '' then return 'ok'; end if;
  if not coalesce(razi, false) then return 'razilik'; end if;
  if length(a) < 2 or length(a) > 80 then return 'ad'; end if;
  if length(e) > 120 or not (e ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or (e ~ '^\+?[0-9 ()-]+$' and length(regexp_replace(e, '[^0-9]', '', 'g')) between 9 and 15)) then return 'elaqe'; end if;
  if length(t) < 3 or length(t) > 2000 then return 'metn'; end if;
  if (select count(*) from public.mesajlar m where m.created_at > now() - interval '10 minutes') >= 20 then return 'cox'; end if;
  insert into public.mesajlar (ad, elaqe, metn) values (a, e, t);
  return 'ok';
end; $$;
revoke all on function public.mesaj_gonder(text, text, text, boolean, text) from public, anon, authenticated;
grant execute on function public.mesaj_gonder(text, text, text, boolean, text) to service_role;

create or replace function public.mesaj_oxundu(m uuid, oxundu boolean)
returns boolean language plpgsql security definer set search_path to '' as $$
begin
  if not public.is_admin() then raise exception 'icaze'; end if;
  update public.mesajlar set oxunub_at = case when oxundu then now() end, oxuyan = case when oxundu then lower(auth.jwt() ->> 'email') end where id = m;
  return found;
end; $$;
revoke all on function public.mesaj_oxundu(uuid, boolean) from public, anon;
grant execute on function public.mesaj_oxundu(uuid, boolean) to authenticated;

-- Admin telefonuna bildiriş (mətn bildirişdə göstərilmir, yalnız ad)
create or replace function public.mesaj_bildiris()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  perform net.http_post(
    url := 'https://bxykddiqsxwnwfrgnutm.supabase.co/functions/v1/mesaj-bildiris',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-acar', (select p.acar from gizli.push p where p.id = 1)),
    body := jsonb_build_object('ad', new.ad),
    timeout_milliseconds := 20000);
  return new;
exception when others then return new;
end; $$;
revoke all on function public.mesaj_bildiris() from public, anon, authenticated;
drop trigger if exists mesaj_bildiris on public.mesajlar;
create trigger mesaj_bildiris after insert on public.mesajlar for each row execute function public.mesaj_bildiris();
drop trigger if exists canli_siqnal on public.mesajlar;
create trigger canli_siqnal after insert or update or delete on public.mesajlar for each statement execute function public.canli_siqnal();

-- Gecəlik ehtiyat nüsxəsinə mesajlar da düşür
create or replace function ehtiyat.canli()
returns jsonb language sql stable security definer set search_path to '' as $$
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
    'xususi_linkler', coalesce((select jsonb_agg(to_jsonb(l) order by l.created_at) from public.xususi_linkler l), '[]'::jsonb),
    'mesajlar', coalesce((select jsonb_agg(to_jsonb(m) order by m.created_at) from public.mesajlar m), '[]'::jsonb)
  );
$$;

grant execute on function public.muraciet_gonder(uuid, text[], text, boolean, text, text) to service_role;
