-- 6 dekabr 2026: saytda "İştirak etmək istəyirəm" düyməsi — forma və ya Instagram DM
alter table public.events add column if not exists qeydiyyat text not null default 'form'
  check (qeydiyyat in ('form', 'instagram'));
grant select (qeydiyyat) on public.events to anon, authenticated;
grant insert (qeydiyyat), update (qeydiyyat) on public.events to authenticated;
