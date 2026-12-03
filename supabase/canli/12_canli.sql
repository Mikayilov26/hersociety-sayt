-- HER Society — admin panelin canlı (sinxron) işləməsi. 3 dekabr 2026
-- Heç bir məlumatı silmir və dəyişmir. Yalnız:
--  1) events cədvəlinə "son dəyişiklik vaxtı" (updated_at) sütunu əlavə olunur (üst-üstə yazılmadan qoruma üçün);
--  2) panel cədvəllərində dəyişiklik olanda açıq admin panellərinə məlumatsız siqnal göndərilir
--     ("filan cədvəl dəyişdi" — sətirin özü göndərilmir; panel məlumatı adi yolla, öz icazəsi ilə yenidən soruşur);
--  3) siqnalı yalnız aktiv adminlər ala bilər.

-- 1) events.updated_at
alter table public.events add column if not exists updated_at timestamptz not null default now();
grant select (updated_at) on public.events to authenticated;   -- yalnız adminlər üçün; qonaq (anon) görmür

create or replace function public.gorus_yenilendi() returns trigger
language plpgsql set search_path to '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
revoke execute on function public.gorus_yenilendi() from public, anon, authenticated;
drop trigger if exists gorus_yeni on public.events;
create trigger gorus_yeni before update on public.events for each row execute function public.gorus_yenilendi();

-- 2) Siqnal: hər əmrdən sonra bir dəfə (sətir başına yox). Xəta olsa belə əsas yazılış dayanmır.
create or replace function public.canli_siqnal() returns trigger
language plpgsql security definer set search_path to '' as $$
declare t text;
begin
  begin
    t := (current_setting('request.headers', true)::json) ->> 'x-hs-tab';   -- dəyişikliyi edən panel (özünə qayıtmasın)
  exception when others then t := null;
  end;
  begin
    perform realtime.send(jsonb_build_object('c', tg_table_name, 't', t), 'deyisdi', 'hs-admin', true);
  exception when others then null;
  end;
  return null;
end $$;
revoke execute on function public.canli_siqnal() from public, anon, authenticated;

do $$
declare c text;
begin
  foreach c in array array['events','tickets','photos','feedback','muracietler','budce_mekanlar','budce_menyular','budce_hesablar','sirket_maddeler','sirket_qeydler','admins'] loop
    execute format('drop trigger if exists canli_siqnal on public.%I', c);
    execute format('create trigger canli_siqnal after insert or update or delete on public.%I for each statement execute function public.canli_siqnal()', c);
  end loop;
end $$;

-- 3) Yalnız aktiv adminlər "hs-admin" kanalını dinləyə bilər
drop policy if exists "hs admin canli" on realtime.messages;
create policy "hs admin canli" on realtime.messages for select to authenticated
  using (realtime.topic() = 'hs-admin' and public.is_admin());
