-- HER Society — gündəlik sistem yoxlaması və xatırlatmalar (push). 3 dekabr 2026
-- Heç bir məlumatı silmir və dəyişmir. Yalnız oxuyur; yeni kiçik cədvəl gizli.xatirlatma xatırlatmanın son vaxtını saxlayır
-- (eyni xatırlatma hər gün təkrarlanmasın — 3 gündən bir).
-- Hər gün 09:10 (Bakı) "sistem-yoxlama" işi bildiris funksiyasını "sistem" əmri ilə çağırır.
--  Xəta (hər gün, düzələnə qədər): gecəlik ehtiyat nüsxəsi 36 saatdan köhnə; Google Drive xətası; şəkillər 2 saatdan çoxdur Drive-a köçmür;
--                                  son 24 saatda alınmayan avtomatik iş.
--  Xatırlatma (3 gündən bir): albomu bağlanmış və saytda göstəriləcək şəkilləri seçilmiş görüşdə Drive-a köçmüş, saytda olmayan şəkillər
--                                  hələ Supabase-dədirsə; fayl yeri 70%-i keçibsə.

create table if not exists gizli.xatirlatma (acar text primary key, son timestamptz not null);
revoke all on gizli.xatirlatma from public, anon, authenticated;

create or replace function public.sistem_xeberdarliq() returns jsonb
language plpgsql security definer set search_path to '' as $$
declare
  xeta text[] := '{}'; xat text[] := '{}';
  son_nusxe timestamptz; g gizli.google%rowtype; yer bigint; limit_ bigint := 1073741824;  -- pulsuz plan: 1 GB fayl yeri
  ev record; n int;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'icaze'; end if;

  -- Xətalar
  select max(created_at) into son_nusxe from ehtiyat.nusxe;
  if son_nusxe is null or son_nusxe < now() - interval '36 hours' then
    xeta := xeta || ('Gecəlik ehtiyat nüsxəsi alınmayıb (son: ' || coalesce(to_char(son_nusxe at time zone 'Asia/Baku', 'DD.MM HH24:MI'), 'yoxdur') || ').');
  end if;
  select * into g from gizli.google where id = 1;
  if g.refresh_token is not null and coalesce(g.son_xeta, '') <> '' then
    xeta := xeta || ('Google Drive xətası: ' || left(g.son_xeta, 100));
  end if;
  if g.refresh_token is not null then
    select count(*) into n from public.photos p where p.consent and p.drive_id is null and p.event_id is not null and p.created_at < now() - interval '2 hours';
    if n > 0 then xeta := xeta || (n || ' şəkil 2 saatdan çoxdur ki, Drive-a köçmür.'); end if;
  end if;
  for ev in
    select distinct j.jobname from cron.job_run_details d join cron.job j on j.jobid = d.jobid
    where d.status = 'failed' and d.start_time > now() - interval '24 hours'
  loop
    xeta := xeta || ('Avtomatik iş alınmadı: ' || ev.jobname);
  end loop;

  -- Xatırlatma: Drive-a köçmüş şəkilləri buradan silmək (seçim edildikdən sonra)
  for ev in
    select e.id, e.starts_at, coalesce(e.guest_name, e.title) ad,
      (select count(*) from public.photos p where p.event_id = e.id and p.drive_id is not null and not p.on_site) say
    from public.events e
    where e.deleted_at is null and not e.album_open
      and exists (select 1 from public.photos p where p.event_id = e.id and p.on_site)
  loop
    if ev.say > 0 and not exists (select 1 from gizli.xatirlatma x where x.acar = 'temizle:' || ev.id and x.son > now() - interval '71 hours') then
      xat := xat || (to_char(ev.starts_at at time zone 'Asia/Baku', 'DD.MM') || ' · ' || ev.ad || ': ' || ev.say ||
        ' şəkil Drive-a köçüb və saytda deyil. Seçimi bitirmisinizsə, Albom → «Drive-dakıları buradan sil» ilə yer boşaldın.');
      insert into gizli.xatirlatma (acar, son) values ('temizle:' || ev.id, now()) on conflict (acar) do update set son = excluded.son;
    end if;
  end loop;

  -- Xatırlatma: fayl yeri
  select coalesce(sum((o.metadata ->> 'size')::bigint), 0) into yer from storage.objects o;
  if yer > limit_ * 0.7 and not exists (select 1 from gizli.xatirlatma x where x.acar = 'yer' and x.son > now() - interval '71 hours') then
    xat := xat || ('Şəkil yeri ' || round(yer * 100.0 / limit_) || '% dolub (' || round(yer / 1048576.0) || ' MB / 1024 MB). Drive-a köçmüş şəkilləri buradan silin.');
    insert into gizli.xatirlatma (acar, son) values ('yer', now()) on conflict (acar) do update set son = excluded.son;
  end if;

  return jsonb_build_object('xeta', to_jsonb(xeta), 'xatirlatma', to_jsonb(xat),
    'yer_mb', round(yer / 1048576.0), 'yer_faiz', round(yer * 100.0 / limit_));
end $$;
revoke execute on function public.sistem_xeberdarliq() from public, anon, authenticated;
grant execute on function public.sistem_xeberdarliq() to service_role;

select cron.unschedule('sistem-yoxlama') where exists (select 1 from cron.job where jobname = 'sistem-yoxlama');
select cron.schedule('sistem-yoxlama', '10 5 * * *', $c$
  select net.http_post(
    url := 'https://bxykddiqsxwnwfrgnutm.supabase.co/functions/v1/bildiris',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-acar', (select p.acar from gizli.push p where p.id = 1)),
    body := jsonb_build_object('action', 'sistem'),
    timeout_milliseconds := 30000);
$c$);
