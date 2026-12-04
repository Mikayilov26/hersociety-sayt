-- HER Society — əl ilə yaradılan dəvət kartında ödəniş qeydi (4 dekabr 2026)
-- Dəvətlər → "+ Yeni dəvət kartı": Ödənişli (məbləğ) / Ödənişsiz (qeyd). Büdcənin "Müraciətlərdən" hesabına özü düşür.
-- Köhnə kartlarda bu sahələr boşdur (heç nəyə toxunulmur). Müraciətdən yaranan kartlarda da boşdur — onların məbləği müraciətdədir.
alter table public.tickets add column if not exists odenis text check (odenis is null or odenis in ('odenisli', 'pulsuz'));
alter table public.tickets add column if not exists mebleg numeric(8,2) check (mebleg is null or mebleg >= 0);
alter table public.tickets add column if not exists odenis_qeyd text check (odenis_qeyd is null or length(odenis_qeyd) <= 200);
grant select (odenis, mebleg, odenis_qeyd) on public.tickets to authenticated;
