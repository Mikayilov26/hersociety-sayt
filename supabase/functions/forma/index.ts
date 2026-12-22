// HER Society — saytdakı formalar (iştirak müraciəti, "Bizə yazın").
// Əvvəl captcha yoxlanır (Cloudflare Turnstile; gizli açar yalnız `hersociety-captcha` Worker-indədir), sonra bazaya yazılır.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "https://hersociety.az",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-hs-tab",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const YOXLA = "https://hersociety-captcha.caspianprocurementgroup.workers.dev/";
const y = (v: unknown, n: number) => (typeof v === "string" ? v : "").slice(0, n);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ netice: "xeta" }, 405);
  try {
    const b = await req.json();
    const nov = b?.nov;
    if (nov !== "istirak" && nov !== "mesaj") return json({ netice: "xeta" }, 400);
    const c = await fetch(YOXLA, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: y(b.captcha, 2100) }) }).then((r) => r.json());
    if (c?.ok !== true || c.action !== nov) return json({ netice: "captcha" });

    const srv = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data, error } = nov === "istirak"
      ? await srv.rpc("muraciet_gonder", {
        ev: y(b.ev, 40), adlar: Array.isArray(b.adlar) ? b.adlar.slice(0, 6).map((a: unknown) => y(a, 100)) : [],
        telefon: y(b.telefon, 40), razi: b.razi === true, tuzaq: y(b.tuzaq, 100), link: b.link ? y(b.link, 20) : null,
      })
      : await srv.rpc("mesaj_gonder", { ad: y(b.ad, 100), elaqe: y(b.elaqe, 150), metn: y(b.metn, 2100), razi: b.razi === true, tuzaq: y(b.tuzaq, 100) });
    if (error) throw error;
    return json({ netice: data });
  } catch (x) {
    console.error("forma", String((x as { message?: string })?.message || x).slice(0, 200));
    return json({ netice: "xeta" }, 500);
  }
});
