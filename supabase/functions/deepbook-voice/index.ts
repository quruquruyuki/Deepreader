// Deepreader 用：章を音声にして、別の端末で聞けるようにする
// action: tts（文章→WAV。保存しない）/ put（MP3の置き場所を返す）/ get（MP3を受け取る場所を返す）/ del（MP3を消す）
// 使うシークレット: ALLOWED_EMAIL, GEMINI_API_KEY（ほかのアプリと共通）
// モデルは app_settings（app = deepbook）の tts_model（自然な声）/ tts_model_light（軽い声）で変えられる
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Expose-Headers": "x-yen",
};
const env = (k: string) => Deno.env.get(k) ?? Deno.env.get(k.toLowerCase()) ?? "";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const URL0 = env("SUPABASE_URL"), SVC = env("SUPABASE_SERVICE_ROLE_KEY"), H = { apikey: SVC, Authorization: `Bearer ${SVC}`, "Content-Type": "application/json" };
const BUCKET = "deepbook-audio", VOICES = ["Kore", "Charon"];

async function user(req: Request): Promise<string | null> {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const r = await fetch(`${URL0}/auth/v1/user`, { headers: { Authorization: `Bearer ${token}`, apikey: env("SUPABASE_ANON_KEY") } });
  if (!r.ok) return null;
  const u = await r.json(), ok = env("ALLOWED_EMAIL").toLowerCase().split(",").map((x) => x.trim()).filter(Boolean);
  return u.email && ok.includes(String(u.email).toLowerCase()) ? u.id : null;
}
async function settings() {
  const map: Record<string, any> = {};
  try {
    const r = await fetch(`${URL0}/rest/v1/app_settings?select=app,key,value&app=in.(global,deepbook)`, { headers: H });
    if (r.ok) for (const x of await r.json()) map[`${x.app}.${x.key}`] = x.value;
  } catch (e) { console.error(e); }
  return map;
}
function toWav(b: Uint8Array, mime: string) {
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46) return b;
  const rate = Number(mime.match(/rate=(\d+)/)?.[1] ?? 24000), h = new DataView(new ArrayBuffer(44)), w = (o: number, s: string) => [...s].forEach((c, i) => h.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); h.setUint32(4, 36 + b.length, true); w(8, "WAVEfmt "); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 1, true);
  h.setUint32(24, rate, true); h.setUint32(28, rate * 2, true); h.setUint16(32, 2, true); h.setUint16(34, 16, true); w(36, "data"); h.setUint32(40, b.length, true);
  const o = new Uint8Array(44 + b.length); o.set(new Uint8Array(h.buffer)); o.set(b, 44); return o;
}
async function tts(b: any) {
  const text = String(b.text ?? "").trim();
  if (!text) return json({ error: "読み上げる文がありません" }, 400);
  if (text.length > 1000) return json({ error: "一度に読み上げる文が長すぎます" }, 400);
  const s = await settings(), light = b.tier === "light", model = String(light ? s["deepbook.tts_model_light"] || "gemini-3.8-flash-lite-tts" : s["deepbook.tts_model"] || "gemini-3.8-flash-tts");
  const key = env("GEMINI_API_KEY"); if (!key) return json({ error: "GEMINI_API_KEY が設定されていません" }, 500);
  const body = JSON.stringify({
    model, input: [{ type: "user_input", content: [{ type: "text", text, annotations: [{ type: "speech_metadata", style: "日本語のオーディオブックの朗読。落ち着いて、はっきり、自然な間で" }] }] }],
    response_format: { type: "audio" }, generation_config: { speech_config: [{ voice: VOICES.includes(b.voice) ? b.voice : "Kore" }] },
  });
  let r!: Response, t = "";
  for (let n = 0; n < 3; n++) {
    r = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", { method: "POST", headers: { "x-goog-api-key": key, "Content-Type": "application/json" }, body });
    t = await r.text(); if (r.ok || ![429, 500, 503].includes(r.status)) break;
    await new Promise((ok) => setTimeout(ok, 4000 * (n + 1)));
  }
  if (!r.ok) { console.error(t.slice(0, 500)); return json({ error: r.status === 429 ? "読み上げの回数の上限に当たりました。少し待ってからやり直してください" : `読み上げのエラー（${r.status}）` }, 502); }
  const part = (JSON.parse(t).steps ?? []).filter((x: any) => x.type === "model_output").flatMap((x: any) => x.content ?? []).filter((c: any) => c.type === "audio" && c.data).pop();
  if (!part) return json({ error: "音声を受け取れませんでした" }, 502);
  const wav = toWav(Uint8Array.from(atob(part.data), (c) => c.charCodeAt(0)), String(part.mime_type ?? ""));
  // 料金：1秒 = 25トークン。3.8 の2つは 2027-01-01 に倍になる
  const sec = (wav.length - 44) / 48000, x2 = Date.now() >= Date.UTC(2027, 0, 1) ? 2 : 1, p = s["global.prices"]?.[model]?.out ?? (/lite/.test(model) ? 6 : 9) * x2;
  return new Response(wav, { headers: { ...CORS, "Content-Type": "audio/wav", "x-yen": String(Math.round(sec * 25 * p / 1e6 * (Number(s["global.usd_jpy"]) || 160) * 100) / 100) } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "POSTのみ対応" }, 405);
  const uid = await user(req); if (!uid) return json({ error: "ログインし直してください" }, 401);
  try {
    const b = await req.json();
    if (b.action === "tts") return await tts(b);
    if (!/^[\w-]{8,64}$/.test(String(b.id ?? ""))) return json({ error: "番号が正しくありません" }, 400);
    const path = `${BUCKET}/${uid}/${b.id}.mp3`;
    if (b.action === "put" || b.action === "get") {
      const r = await fetch(`${URL0}/storage/v1/object/${b.action === "put" ? "upload/sign" : "sign"}/${path}`, { method: "POST", headers: { ...H, "x-upsert": "true" }, body: JSON.stringify(b.action === "get" ? { expiresIn: 3600 } : {}) });
      const d = await r.json().catch(() => ({})); if (!r.ok) return json({ error: b.action === "get" ? "音声が見つかりません" : "音声の置き場所を用意できませんでした" }, r.status === 400 ? 404 : 502);
      return json({ url: `${URL0}/storage/v1${d.url ?? d.signedURL}` });
    }
    if (b.action === "del") {
      const r = await fetch(`${URL0}/storage/v1/object/${path}`, { method: "DELETE", headers: { apikey: SVC, Authorization: `Bearer ${SVC}` } });
      return json({ ok: r.ok || r.status === 400 || r.status === 404 });
    }
    return json({ error: "知らない操作です" }, 400);
  } catch (e) { console.error(e); return json({ error: String((e as Error).message ?? e) }, 500); }
});
