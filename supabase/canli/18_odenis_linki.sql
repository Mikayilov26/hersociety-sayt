-- HER Society — ödəniş linkini əl ilə göndərmək və nağd ödəniş (17 dekabr 2026)
-- Təsdiqlənib → "Ödəniş": ABB linki yapışdırılır → WhatsApp-a gedir → "Link göndərildi · ödəniş gözləyirik" → "Ödənildi".
-- Və ya "Nağd ödənildi" → birbaşa ödənilib (kartlar yaranır), üsul "nagd" qeyd olunur.
-- Yalnız yeni sahələr əlavə olunur; heç nə silinmir və köhnə məlumat dəyişmir.
alter table public.muracietler add column if not exists odenis_link text check (odenis_link is null or (odenis_link ~ '^https://' and length(odenis_link) <= 1000));
alter table public.muracietler add column if not exists odenis_link_at timestamptz;
alter table public.muracietler add column if not exists odenis_usulu text check (odenis_usulu is null or odenis_usulu in ('link', 'nagd'));

-- Link göndərildi: linki və vaxtı saxlayır (yenidən göndəriləndə yenilənir)
create or replace function public.muraciet_link(m uuid, link text)
returns text language plpgsql security definer set search_path to '' as $$
declare r public.muracietler; l text := btrim(coalesce(link, ''));
begin
  if not public.is_admin() then raise exception 'icaze'; end if;
  if l !~ '^https://' or length(l) > 1000 then return 'link'; end if;
  select * into r from public.muracietler where id = m for update;
  if not found then return 'tapilmadi'; end if;
  if r.status <> 'tesdiq' then return r.status; end if;
  update public.muracietler set odenis_link = l, odenis_link_at = now(), odenis_usulu = 'link',
    son_deyisen = lower(auth.jwt() ->> 'email') where id = m;
  return 'ok';
end; $$;

-- Nağd ödənildi: adi "ödənildi" (kartlar yaranır) + üsul "nagd"
create or replace function public.muraciet_nagd(m uuid)
returns text language plpgsql security definer set search_path to '' as $$
declare n text;
begin
  if not public.is_admin() then raise exception 'icaze'; end if;
  n := public.muraciet_odenildi(m);
  if n = 'ok' then update public.muracietler set odenis_usulu = 'nagd' where id = m; end if;
  return n;
end; $$;

revoke all on function public.muraciet_link(uuid, text), public.muraciet_nagd(uuid) from public, anon;
grant execute on function public.muraciet_link(uuid, text), public.muraciet_nagd(uuid) to authenticated;
