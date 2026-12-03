-- HER Society — Şirkət idarəsi: izah (3 dekabr 2026)
-- Hər maddənin hazır izahı saytda assets/sirket-izah.json faylındadır (maddənin id-si ilə).
-- Adminlərin paneldən etdiyi düzəlişlər bu sütunda saxlanılır və hazır izahın üzərinə gəlir.
alter table public.sirket_maddeler add column if not exists izah jsonb not null default '{}'::jsonb;
update public.sirket_maddeler set ad = 'Zəkiyyənin şirkət üçün ASAN İmzasının aktivləşdirilməsi' where ad = 'Zəkiyyənin şirkət üçün SİMA İmzasının aktivləşdirilməsi';

-- 3 dekabr: ƏMAS-da müqavilədən əvvəl bank hesabı lazımdır — Əmək müqavilələri bölməsinin əvvəlinə maddə əlavə olundu
insert into public.sirket_maddeler (bolme, bolme_sira, sira, ad, nov, xatirlat)
select 'Əmək müqavilələri', 60, 5, 'ƏMAS üçün bank hesabı məlumatlarının hazırlanması (şirkətin hesabı və işçilərin maaş kartı)', 'bir', '{}'
where not exists (select 1 from public.sirket_maddeler where ad like 'ƏMAS üçün bank hesabı%');

-- 3 dekabr: mühasib yoxdur, təsisçilər özləri aparır — aylıq işlər 3 maddəyə birləşdirildi, artıqlar arxivə (silinmir)
update public.sirket_maddeler set ad = v.yeni from (values
 ('Əməkhaqqının ödənilməsi','Əməkhaqqının hesablanması və ödənilməsi (tabel ilə)'),
 ('Məcburi dövlət sosial sığorta haqqının ödənilməsi','Sosial, tibbi və işsizlik sığortası haqlarının ödənilməsi'),
 ('Elektron vergi kabinetində məktubların yoxlanılması','Aylıq yoxlama: e-taxes kabineti, qaimələr, bank çıxarışı, gəlir-xərc cədvəli'),
 ('Şirkətlərə göstərilən xidmətlərin 30% həddinin izlənilməsi','Sadələşdirilmiş vergi hədlərinin yoxlanılması (30% və 200.000 AZN)'),
 ('Mühasibat uçotuna məsul şəxsin müəyyənləşdirilməsi','Uçotu kimin aparacağının müəyyənləşdirilməsi'),
 ('Gəlir və xərclərin qeydiyyat sisteminin yaradılması','Gəlir və xərc cədvəlinin yaradılması')
) v(kohne, yeni) where ad = v.kohne;
update public.sirket_maddeler set sira = 10 where ad = 'Əməkhaqqının hesablanması və ödənilməsi (tabel ilə)';
update public.sirket_maddeler set sira = 20 where ad = 'Sosial, tibbi və işsizlik sığortası haqlarının ödənilməsi';
update public.sirket_maddeler set sira = 30 where ad like 'Aylıq yoxlama:%';
update public.sirket_maddeler set arxiv = true where ad in (
 'İş vaxtı tabelinin doldurulması','Əməkhaqqının hesablanması','İcbari tibbi sığorta haqqının ödənilməsi','İşsizlikdən sığorta haqqının ödənilməsi',
 'Gəlir vergisinin ödənilməsi (yarandıqda)','Bank çıxarışlarının saxlanılması','Gəlir və xərclərin uçota daxil edilməsi','Elektron qaimələrin yoxlanılması',
 'Vergi borclarının yoxlanılması','Ardıcıl 12 aylıq dövriyyənin 200.000 AZN həddinin izlənilməsi','Mühasibat uçotu sisteminin qurulması');
update public.sirket_maddeler set bolme = 'Uçot (təsisçilər özləri aparır)' where bolme = 'Mühasibat uçotu';

-- 3 dekabr: ASAN İmza aylıq abunə haqqı — dərhal başlayır (digər aylıq işlər "Başlat"ı gözləyir)
insert into public.sirket_maddeler (bolme, bolme_sira, sira, ad, nov, gun, xatirlat, basla)
select 'Hər ay', 140, 5, 'ASAN İmza aylıq abunə haqqının ödənilməsi', 'ay', 1, '{3,0}', '2026-12-03'
where not exists (select 1 from public.sirket_maddeler where ad = 'ASAN İmza aylıq abunə haqqının ödənilməsi');
