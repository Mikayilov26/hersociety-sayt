// HER Society — saytdan yeni mesaj gələndə admin telefonlarına bildiriş.
// Yalnız bazadakı trigger çağırır (x-acar başlığı ilə). Açarlar və abunələr `bildiris` funksiyası ilə ortaqdır.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  try {
    const srv = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: a } = await srv.rpc("push_server", { emr: "ayar" });
    const acar = req.headers.get("x-acar");
    if (!acar || !a?.acar || acar !== a.acar) return json({ error: "icaze" }, 403);
    if (!a.public || !a.private) return json({ gonderildi: 0 });
    const { ad } = await req.json();
    webpush.setVapidDetails("mailto:hersociety.az@gmail.com", a.public, a.private);
    const { data: list } = await srv.rpc("push_server", { emr: "abuneler", data: {} });
    const mesaj = JSON.stringify({ title: "Saytdan yeni mesaj", body: String(ad || "").slice(0, 80), url: "/admin/?tab=mesajlar" });
    let ok = 0;
    for (const s of (list || []) as { endpoint: string; p256dh: string; auth: string }[]) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, mesaj, { TTL: 86400, urgency: "high" });
        ok++;
      } catch (x) {
        const kod = (x as { statusCode?: number }).statusCode;
        if (kod === 404 || kod === 410) await srv.rpc("push_server", { emr: "kohne", data: { endpoint: s.endpoint } });
        else console.error("push", kod);
      }
    }
    return json({ gonderildi: ok, cemi: (list || []).length });
  } catch (x) {
    console.error(x);
    return json({ error: "xeta" }, 500);
  }
});
