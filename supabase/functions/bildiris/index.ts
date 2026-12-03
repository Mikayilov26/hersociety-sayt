// HER Society — admin telefonlarına bildiriş (web push).
// "yeni": bazadakı trigger çağırır (x-acar başlığı ilə) — yeni iştirak müraciəti.
// "acar": admin panel bildirişləri açanda ictimai açarı alır (açar yoxdursa, bir dəfə yaradılır və gizli saxlanılır).
// "test": admin öz telefonuna sınaq bildirişi göndərir.
// "sirket": hər gün 09:00 (Bakı) pg_cron çağırır (x-acar ilə) — vaxtı çatan şirkət işləri barədə bütün adminlərə bir bildiriş.
// "sistem": hər gün 09:10 (Bakı) pg_cron çağırır (x-acar ilə) — ehtiyat/Drive/avtomatik iş xətası (hər gün, düzələnə qədər)
//           və şəkil yeri xatırlatmaları (3 gündən bir). Heç nə yoxdursa, bildiriş getmir.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-acar",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const URL_ = Deno.env.get("SUPABASE_URL")!;
const AYLAR = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avqust", "sentyabr", "oktyabr", "noyabr", "dekabr"];

type Srv = ReturnType<typeof createClient>;

async function acarlar(srv: Srv) {
  const { data: a } = await srv.rpc("push_server", { emr: "ayar" });
  if (a?.public && a?.private) return a as { acar: string; public: string; private: string };
  const k = webpush.generateVAPIDKeys();
  const { data: s } = await srv.rpc("push_server", { emr: "acar_saxla", data: { public: k.publicKey, private: k.privateKey } });
  return { acar: a?.acar, public: s.public, private: s.private };
}

async function gonder(srv: Srv, mesaj: Record<string, string>, email?: string) {
  const a = await acarlar(srv);
  webpush.setVapidDetails("mailto:hersociety.az@gmail.com", a.public, a.private);
  const { data: list } = await srv.rpc("push_server", { emr: "abuneler", data: email ? { email } : {} });
  let ok = 0;
  for (const s of (list || []) as { endpoint: string; p256dh: string; auth: string }[]) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(mesaj), { TTL: 86400, urgency: "high" });
      ok++;
    } catch (x) {
      const kod = (x as { statusCode?: number }).statusCode;
      if (kod === 404 || kod === 410) await srv.rpc("push_server", { emr: "kohne", data: { endpoint: s.endpoint } });
      else console.error("push", kod, String(x).slice(0, 200));
    }
  }
  return { gonderildi: ok, cemi: (list || []).length };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const srv = createClient(URL_, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  try {
    const { action, id } = await req.json();

    if (action === "yeni") {
      const { data: a } = await srv.rpc("push_server", { emr: "ayar" });
      const acar = req.headers.get("x-acar");
      if (!acar || !a?.acar || acar !== a.acar) return json({ error: "icaze" }, 403);
      const { data: m } = await srv.rpc("push_server", { emr: "muraciet", data: { id } });
      if (!m) return json({ error: "tapilmadi" }, 404);
      const d = new Date(new Date(m.tarix).getTime() + 4 * 3600e3);
      const adlar = (m.adlar as string[]);
      const body = adlar[0] + (adlar.length > 1 ? ` + ${adlar.length - 1} nəfər` : "") + ` · ${d.getUTCDate()} ${AYLAR[d.getUTCMonth()]} görüşü`;
      return json(await gonder(srv, { title: "Yeni iştirak müraciəti", body, url: "/admin/?ev=" + m.event_id }));
    }

    if (action === "sirket") {
      const { data: a } = await srv.rpc("push_server", { emr: "ayar" });
      const acar = req.headers.get("x-acar");
      if (!acar || !a?.acar || acar !== a.acar) return json({ error: "icaze" }, 403);
      const { data: list, error } = await srv.rpc("sirket_bugun");
      if (error) throw error;
      const isler = (list || []) as { ad: string; "fərq": number }[];
      if (!isler.length) return json({ gonderildi: 0, isler: 0 });
      const vaxt = (f: number) => f === 0 ? "bu gün son gündür" : f > 0 ? `${f} gün qalıb` : `${-f} gün gecikir`;
      const gecikir = isler.filter((x) => x["fərq"] < 0).length;
      const title = isler.length === 1 ? "Şirkət işi" : `Şirkət işləri · ${isler.length}` + (gecikir ? ` (${gecikir} gecikir)` : "");
      const body = isler.length === 1
        ? `${isler[0].ad} — ${vaxt(isler[0]["fərq"])}`
        : isler.slice(0, 3).map((x) => `• ${x.ad} — ${vaxt(x["fərq"])}`).join("\n") + (isler.length > 3 ? `\n+ daha ${isler.length - 3} iş` : "");
      return json({ ...(await gonder(srv, { title, body, url: "/admin/?tab=sirket", tag: "sirket" })), isler: isler.length });
    }

    if (action === "sistem") {
      const { data: a } = await srv.rpc("push_server", { emr: "ayar" });
      const acar = req.headers.get("x-acar");
      if (!acar || !a?.acar || acar !== a.acar) return json({ error: "icaze" }, 403);
      const { data: s, error } = await srv.rpc("sistem_xeberdarliq");
      if (error) throw error;
      const xeta = (s?.xeta || []) as string[], xat = (s?.xatirlatma || []) as string[];
      if (!xeta.length && !xat.length) return json({ gonderildi: 0, xeta: 0, xatirlatma: 0 });
      const hamisi = xeta.concat(xat);
      const title = xeta.length ? (xeta.length === 1 ? "Sistem xətası" : `Sistem xətası · ${xeta.length}`) : "Albom: yer boşaldın";
      const body = hamisi.length === 1 ? hamisi[0] : hamisi.slice(0, 3).map((x) => `• ${x}`).join("\n") + (hamisi.length > 3 ? `\n+ daha ${hamisi.length - 3}` : "");
      const url = xeta.length ? "/admin/?tab=hesab" : "/admin/?tab=albom";
      return json({ ...(await gonder(srv, { title, body, url, tag: "sistem" })), xeta: xeta.length, xatirlatma: xat.length });
    }

    // Qalanları yalnız admin
    const user = createClient(URL_, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") || "" } } });
    const { data: admin } = await user.rpc("is_admin");
    if (admin !== true) return json({ error: "icaze" }, 403);

    if (action === "acar") return json({ public: (await acarlar(srv)).public });
    if (action === "test") {
      const { data: u } = await user.auth.getUser();
      const email = (u?.user?.email || "").toLowerCase();
      return json(await gonder(srv, { title: "HER Society", body: "Bildirişlər işləyir ✓", url: "/admin/" }, email));
    }
    return json({ error: "action" }, 400);
  } catch (x) {
    console.error(x);
    return json({ error: String(x).slice(0, 200) }, 500);
  }
});
