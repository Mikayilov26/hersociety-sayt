-- Captcha məcburidir: müraciət birbaşa bazaya göndərilə bilməz, yalnız `forma` server funksiyası ilə (22 dekabr 2026)
revoke execute on function public.muraciet_gonder(uuid, text[], text, boolean, text, text) from anon, authenticated;
revoke execute on function public.muraciet_gonder(uuid, text[], text, boolean, text) from anon, authenticated;
