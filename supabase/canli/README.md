# Canlı baza — tək həqiqət mənbəyi

Bu qovluq Supabase-dəki (layihə `bxykddiqsxwnwfrgnutm`) canlı bazanın tam təsviridir. 8 noyabr 2026-da canlı bazadan köçürülüb; funksiyaların mətni bazadakı ilə md5 ilə yoxlanıb (35/35 eyni).

| Fayl | Nə var |
|---|---|
| `01_cedveller.sql` | Bütün cədvəllər, sütunlar, qaydalar (check), indekslər, anbar, trigger-lər |
| `02_funksiyalar.sql` | Bütün funksiyalar (giriş, kartlar, albom, rəy, adminlər, ehtiyat, Google) |
| `03_icazeler.sql` | Kim nəyi oxuya/yaza bilər (RLS, sütun icazələri, funksiya icazələri) |
| `04_avtomatik_isler.sql` | Gecə nüsxələri, Drive köçürmə, təmizlik (pg_cron) |
| `05_veziyyetler.sql` | Şəklin vəziyyəti, görüşün mərhələsi, icazə qeydi, vəziyyət hesabatı |
| `06_albom_bir_acik.sql` | Eyni anda yalnız bir açıq albom (bazada qayda) və `albom_ac()` |
| `10_muracietler.sql` | İştirak müraciətləri (saytdan forma → admin: təsdiq / ödənildi → kartlar / ləğv), görüşdə qiymət, yer sayı, “yerlər dolub”; admin telefonuna bildiriş (gizli.push, gizli.push_abune, `bildiris` funksiyası) |
| `11_sirket.sql`, `11b_sirket_siyahi.sql`, `11c_sirket_izah.sql` | Şirkət idarəsi: HERSOCIETY AZ MMC yoxlama siyahısı (birdəfəlik, aylıq/rüblük/illik, hər görüş üçün, dəyişiklik arayışı), işarələmə (`sirket_isarele`, silinmir), tarixçə, hər gün 09:00 Bakı adminlərə xatırlatma (`sirket_bugun` → `bildiris` action `sirket`, cron `sirket-xatirlatma`). Hər maddənin izahı `assets/sirket-izah.json`-da (id ilə), adminlərin düzəlişi `sirket_maddeler.izah`-da üstün gəlir |
| `14_qiymet_qaydalari.sql` | Qiymət qaydaları (4 dekabr 2026): görüşün standart qiyməti + saytda endirim (tək müraciət %, birlikdə gələnlərə 1–5-ci nəfər üzrə %), “qiyməti saytda göstər”; bir görüşə bir neçə xüsusi link (`xususi_linkler`, `?d=<kod>`, köhnə `?g=<id>` də işləyir, silinmir — söndürülür); müraciətdə hər nəfərin qiyməti və cəmi göndərilən anda saxlanır (`nefer_qiymetler`, `cem`, `link_id`). Tam AZN-ə yuvarlaq |
| `19_elaqe_captcha.sql`, `20_captcha_mecburi.sql` | “Bizə yazın” mesajları (`mesajlar`, silinmir, yalnız “oxundu”), captcha: hər iki forma `forma` server funksiyası → `hersociety-captcha` Cloudflare Worker (gizli açar yalnız orada) → baza. `muraciet_gonder` və `mesaj_gonder` birbaşa çağırıla bilməz |
| `09_budce.sql` | Büdcə: məkanlar, menyular, hesablamalar, hesablamanın tarixçəsi (yalnız adminlər; silmə icazəsi yoxdur) |

Köhnə `001_quruluş.sql` və `002_rey_formasi.sql` tarixçə üçün qalır; hazırkı vəziyyət bu qovluqdadır.

## Vəziyyətlər (adlı)

- **Şəkil** — `veziyyet(photos)`: `icaze_gozleyir` → `hazir` → `drive` / `endirilib` → `saytda`. Qayda: icazəsiz şəkil sayta çıxa bilməz (`photos_sayt_ucun_icaze`).
- **Görüş** — `merhele(events)`: `gizli` | `silinib` | `gelecek` | `bu_gun` | `kecib` (30 gün) | `arxiv`.
- **Müraciət** — `yeni` → `tesdiq` (ödəniş gözlənilir) → `odenildi` (hər ad üçün kart yaranır, `tickets.muraciet_id`) / `legv` (kartlar `revoked`, silinmir). `muraciet_berpa` əvvəlki statusa qaytarır.
- **Kart** — gözlənilir / gəlib / ləğv (ləğvdən əvvəl gəlmiş ola bilər — giriş qeydi saxlanır).
- **Giriş** — `door_active` + kod; giriş qeydi cavabları: `ok`, `artiq`, `legv`, `yoxdur`, `kod`.
- **Albom** — `albom_ac(ev, ac)`: `acildi` | `baglandi` | `gizli` | `silinib` | `tapilmadi`. Bazada qayda: eyni anda ən çox bir açıq albom (`events_yalniz_bir_acik_albom`).
- **Giriş telefonu (giris.js)** — internetsiz qeydlər telefonda növbədə qalır; növbədən yalnız serverin qəti cavabı ilə çıxır (ok/artiq/legv/yoxdur). `kod` cavabında qeydlər saxlanır, işçidən yeni kod soruşulur; yeni kodla giriş növbəni saxlayıb göndərir.
- **Qonağın icazəsi** — `albom_icaze()`: `ok`, `tapilmadi`, `vaxt`, `bagli`.

## Yoxlama

Admin → Statistika → "Sistem vəziyyəti" və ya `select public.veziyyet_hesabati();` (yalnız admin, yalnız oxuyur).

## Qayda

Bazada dəyişiklik edilən kimi bu qovluq da yenilənir. Məlumat silən əmr yazılmır; hər dəyişiklikdən əvvəl əl ilə ehtiyat nüsxəsi alınır.
