-- HER Society — Şirkət idarəsi: izah (3 dekabr 2026)
-- Hər maddənin hazır izahı saytda assets/sirket-izah.json faylındadır (maddənin id-si ilə).
-- Adminlərin paneldən etdiyi düzəlişlər bu sütunda saxlanılır və hazır izahın üzərinə gəlir.
alter table public.sirket_maddeler add column if not exists izah jsonb not null default '{}'::jsonb;
update public.sirket_maddeler set ad = 'Zəkiyyənin şirkət üçün ASAN İmzasının aktivləşdirilməsi' where ad = 'Zəkiyyənin şirkət üçün SİMA İmzasının aktivləşdirilməsi';

-- 3 dekabr: ƏMAS-da müqavilədən əvvəl bank hesabı lazımdır — Əmək müqavilələri bölməsinin əvvəlinə maddə əlavə olundu
insert into public.sirket_maddeler (bolme, bolme_sira, sira, ad, nov, xatirlat)
select 'Əmək müqavilələri', 60, 5, 'ƏMAS üçün bank hesabı məlumatlarının hazırlanması (şirkətin hesabı və işçilərin maaş kartı)', 'bir', '{}'
where not exists (select 1 from public.sirket_maddeler where ad like 'ƏMAS üçün bank hesabı%');
