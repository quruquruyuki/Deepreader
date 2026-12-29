// Deepreader 用 Supabase Edge Function：買い物アプリを開いたときに、1日1回だけ「続きを読もう」と知らせる
// GET ?k=合言葉 … iPadのショートカット（オートメーション）から呼ぶ。その日の1回目だけ、読みかけの本の続きを通知する
// GET ?k=合言葉&ask=1 … 通知は送らず、その日の1回目かどうかだけを文字で返す（よむ／おわり）。選ぶ画面はショートカットが出す
// POST action: state / sub / unsub / test / reset（今日の1回をやり直せるようにする） … アプリから呼ぶ（ログインした本人だけ）
// 通知の鍵（VAPID）は運動ログ・日記・Re-mindと共通（wl_secrets の vapid_public / vapid_private）。AIは使わない
import webpush from "npm:web-push@3.6.7";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const env = (k: string) => Deno.env.get(k) ?? Deno.env.get(k.toLowerCase()) ?? "";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const text = (s: string, status = 200) => new Response(s, { status, headers: { ...CORS, "Content-Type": "text/plain; charset=utf-8" } });
const today = () => new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);

async function rest(path: string, init: RequestInit = {}) {
  const k = env("SUPABASE_SERVICE_ROLE_KEY");
  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/${path}`, { ...init, headers: { apikey: k, Authorization: `Bearer ${k}`, "Content-Type": "application/json", ...(init.headers ?? {}) } });
  const t = await r.text();
  if (!r.ok) throw new Error("保存先: " + t.slice(0, 200));
  return t ? JSON.parse(t) : null;
}
async function allowedUser(req: Request): Promise<string | null> {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const r = await fetch(`${env("SUPABASE_URL")}/auth/v1/user`, { headers: { Authorization: `Bearer ${token}`, apikey: env("SUPABASE_ANON_KEY") } });
  if (!r.ok) return null;
  const u = await r.json();
  const ok = env("ALLOWED_EMAIL").toLowerCase().split(",").map((x) => x.trim()).filter(Boolean);
  return u.email && ok.includes(String(u.email).toLowerCase()) ? u.id : null;
}
const config = async (key: string) => (await rest(`dp_config?key=eq.${key}&select=value`))?.[0]?.value ?? "";

// いちばん最近読んでいた、読みかけの本
async function message(user: string) {
  const rows = await rest(`dp_items?user_id=eq.${user}&kind=eq.book&data->>status=eq.reading&select=id,data`);
  const b = (rows ?? []).filter((r: any) => !r.data.deleted).sort((x: any, y: any) => (y.data.last ?? 0) - (x.data.last ?? 0))[0];
  if (!b) return { title: "買い物の前に1ページ", body: "本棚から1冊、開いてみませんか", url: "./" };
  return { title: "買い物の前に1ページ", body: "読みかけの本を、少しだけ開いてみませんか", url: `./?b=${encodeURIComponent(b.id)}`, book: b.id };
}

// 届いた端末の数を返す。もう使われていない宛先は消す
async function send(subs: any[]) {
  const keys = await rest("wl_secrets?name=in.(vapid_public,vapid_private)&select=name,value");
  const v = Object.fromEntries((keys ?? []).map((r: any) => [r.name, r.value]));
  if (!v.vapid_public || !v.vapid_private) throw new Error("通知用の鍵（VAPID）が見つかりません");
  webpush.setVapidDetails("https://quruquruyuki.github.io/Deepreader/", v.vapid_public, v.vapid_private);
  let sent = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(await message(s.user_id)), { TTL: 600, urgency: "high" });
      sent++;
    } catch (e) {
      const code = (e as any)?.statusCode;
      console.error("push", code, (e as any)?.body ?? e);
      if (code === 404 || code === 410) await rest(`dp_push_subs?endpoint=eq.${encodeURIComponent(s.endpoint)}`, { method: "DELETE" });
    }
  }
  return sent;
}

async function nudge(k: string, ask: boolean) {
  const key = await config("nudge_key");
  if (!key || k !== key) return text("合言葉がちがいます。Deepreaderの設定から、アドレスをコピーし直してください", 401);
  const subs = ask ? [] : await rest("dp_push_subs?select=*");
  if (!ask && !subs?.length) return text("通知を受け取る端末がありません。Deepreaderの設定でオンにしてください");
  // 日付を書きかえられた1回だけが送る（同時に呼ばれても2回送らない）
  const d = today(), won = await rest(`dp_config?key=eq.nudge_day&value=neq.${d}`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ value: d }) });
  if (ask) return text(won?.length ? "よむ" : "おわり");
  if (!won?.length) return text("今日はもう知らせました");
  const n = await send(subs);
  if (!n) await rest("dp_config?key=eq.nudge_day", { method: "PATCH", body: JSON.stringify({ value: "" }) });
  return text(n ? "知らせました" : "通知を送れませんでした");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    if (req.method === "GET") { const q = new URL(req.url).searchParams; return await nudge(q.get("k") ?? "", q.get("ask") === "1"); }
    const user = await allowedUser(req);
    if (!user) return json({ error: "ログインし直してください" }, 401);
    const b = await req.json(), ep = String(b.endpoint ?? b.sub?.endpoint ?? "");
    if (b.action === "sub") {
      const k = b.sub?.keys ?? {};
      if (!/^https:\/\//.test(ep) || !k.p256dh || !k.auth) return json({ error: "通知の宛先を読めませんでした" }, 400);
      await rest("dp_push_subs?on_conflict=endpoint", { method: "POST", headers: { Prefer: "resolution=merge-duplicates" }, body: JSON.stringify({ endpoint: ep, user_id: user, p256dh: k.p256dh, auth: k.auth }) });
    } else if (b.action === "unsub") {
      await rest(`dp_push_subs?user_id=eq.${user}&endpoint=eq.${encodeURIComponent(ep)}`, { method: "DELETE" });
    } else if (b.action === "test") {
      const subs = await rest(`dp_push_subs?user_id=eq.${user}&endpoint=eq.${encodeURIComponent(ep)}&select=*`);
      if (!subs?.length) return json({ error: "この端末の通知がオフになっています。オンにし直してください" }, 400);
      if (!await send(subs)) return json({ error: "通知を送れませんでした。オフにしてから、もう一度オンにしてください" }, 502);
    } else if (b.action === "reset") {
      await rest("dp_config?key=eq.nudge_day", { method: "PATCH", body: JSON.stringify({ value: "" }) });
    } else if (b.action !== "state") return json({ error: "不明な処理" }, 400);
    const on = ep ? !!(await rest(`dp_push_subs?user_id=eq.${user}&endpoint=eq.${encodeURIComponent(ep)}&select=endpoint`))?.length : false;
    return json({ on, url: `https://oqtyorwlrnrcyjxiassg.supabase.co/functions/v1/deepbook-nudge?k=${await config("nudge_key")}` });
  } catch (e) {
    console.error(e);
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
