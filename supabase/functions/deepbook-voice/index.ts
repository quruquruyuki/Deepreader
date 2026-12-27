// Deepreader 用：章を音声にして、別の端末で聞けるようにする
// action: tts（文章→WAV。保存しない）/ put（MP3の置き場所を返す）/ get（MP3を受け取る場所を返す）/ del（MP3を消す）
// status（鍵が使えるか・今月あと何文字か）
// 使うシークレット: ALLOWED_EMAIL, GOOGLE_TTS_KEY（Google Cloud Text-to-Speech の鍵）
// 文字数は dp_tts_usage に数える。無料枠を超えるときは、over:true がないかぎり作らない
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Expose-Headers": "x-yen, x-used",
};
const env = (k: string) => Deno.env.get(k) ?? Deno.env.get(k.toLowerCase()) ?? "";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const URL0 = env("SUPABASE_URL"), SVC = env("SUPABASE_SERVICE_ROLE_KEY"), H = { apikey: SVC, Authorization: `Bearer ${SVC}`, "Content-Type": "application/json" };
const BUCKET = "deepbook-audio";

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
// ── Google Cloud Text-to-Speech ──
// 毎月の無料枠（文字数）：自然な声 = Chirp 3 HD 100万字、軽い声 = WaveNet 400万字。数え違いに備えて少し手前を上限にする
const KIND: Record<string, { free: number; max: number; usd: number; re: RegExp }> = {
  natural: { free: 1_000_000, max: 980_000, usd: 30, re: /Chirp3-HD-(Kore|Charon)$/ },
  light: { free: 4_000_000, max: 3_920_000, usd: 4, re: /Wavenet/i },
};
const API = "https://texttospeech.googleapis.com/v1";
const month = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit" }).format(new Date());
const add = async (kind: string, n: number, max: number | null) => {
  const r = await fetch(`${URL0}/rest/v1/rpc/dp_tts_add`, { method: "POST", headers: H, body: JSON.stringify({ p_month: month(), p_kind: kind, p_n: n, p_max: max }) });
  if (!r.ok) throw new Error("文字数を数えられませんでした"); return await r.json() as number | null;
};
async function used() {
  const r = await fetch(`${URL0}/rest/v1/dp_tts_usage?select=kind,chars&month=eq.${month()}`, { headers: H }), o: Record<string, number> = { natural: 0, light: 0 };
  if (!r.ok) throw new Error("今月の文字数を調べられませんでした"); for (const x of await r.json()) o[x.kind] = Number(x.chars); return o;
}
let voices: any[] | null = null;
async function list(key: string) {
  if (voices) return voices;
  const r = await fetch(`${API}/voices?languageCode=ja-JP`, { headers: { "x-goog-api-key": key } }), d = await r.json().catch(() => ({}));
  if (!r.ok) { console.error("voices", r.status, JSON.stringify(d).slice(0, 400)); throw new Error(why(r.status, d)); }
  return voices = d.voices ?? [];
}
const why = (st: number, d: any) => {
  const m = String(d?.error?.message ?? "");
  if (/API key not valid|API_KEY_INVALID/i.test(m + JSON.stringify(d?.error?.details ?? ""))) return "Googleの鍵が正しくありません。GOOGLE_TTS_KEY を入れ直してください";
  if (/billing/i.test(m)) return "Googleの支払い設定がまだです";
  if (/has not been used|disabled/i.test(m)) return "GoogleのText-to-Speech APIがまだ有効になっていません";
  if (/blocked|restrict/i.test(m)) return "Googleの鍵の制限で、Text-to-Speech APIが使えなくなっています";
  return st === 429 ? "読み上げの回数の上限に当たりました。少し待ってからやり直してください" : `読み上げのエラー（${st}）`;
};
const pick = (vs: any[], tier: string, voice: string) => {
  const a = vs.filter((v) => KIND[tier].re.test(v.name)).sort((x, y) => x.name.localeCompare(y.name));
  return a.find((v) => tier === "natural" && v.name.endsWith("-" + voice)) ?? a.find((v) => v.ssmlGender === (voice === "Charon" ? "MALE" : "FEMALE"));
};
async function status() {
  const key = env("GOOGLE_TTS_KEY"), u = await used(), free = { natural: KIND.natural.max, light: KIND.light.max };
  if (!key) return json({ ready: false, why: "Googleの読み上げの鍵（GOOGLE_TTS_KEY）がまだ入っていません", used: u, free });
  try { const vs = await list(key), ok = ["natural", "light"].every((t) => pick(vs, t, "Kore")); return json({ ready: ok, why: ok ? "" : "使える日本語の声が見つかりませんでした", used: u, free }); }
  catch (e) { return json({ ready: false, why: (e as Error).message, used: u, free }); }
}
async function tts(b: any) {
  const text = String(b.text ?? "").trim(), tier = b.tier === "light" ? "light" : "natural", K = KIND[tier];
  if (!text) return json({ error: "読み上げる文がありません" }, 400);
  if (text.length > 1000) return json({ error: "一度に読み上げる文が長すぎます" }, 400);
  const key = env("GOOGLE_TTS_KEY"); if (!key) return json({ error: "Googleの読み上げの鍵（GOOGLE_TTS_KEY）がまだ入っていません" }, 500);
  const v = pick(await list(key), tier, b.voice === "Charon" ? "Charon" : "Kore"); if (!v) return json({ error: "使える日本語の声が見つかりませんでした" }, 502);
  const n = [...text].length, total = await add(tier, n, b.over === true ? null : K.max);
  if (total == null) return json({ error: "今月の無料枠を超えるので、止めました", over: true }, 402);
  let r!: Response, d: any = {}, t = text;
  try {
    for (let i = 0; i < 4; i++) {
      r = await fetch(`${API}/text:synthesize`, { method: "POST", headers: { "x-goog-api-key": key, "Content-Type": "application/json" }, body: JSON.stringify({ input: { text: t }, voice: { languageCode: "ja-JP", name: v.name }, audioConfig: { audioEncoding: "LINEAR16", sampleRateHertz: 24000 } }) });
      d = await r.json().catch(() => ({})); if (r.ok && d.audioContent) break;
      if (r.status === 400 && t === text && /sentence/i.test(String(d?.error?.message))) { t = text.replace(/、/g, "。"); continue; }   // 一文が長すぎるときは、読点で区切る
      if (![429, 500, 503].includes(r.status)) break; await new Promise((ok) => setTimeout(ok, 4000 * (i + 1)));
    }
  } catch (e) { await add(tier, -n, null).catch(() => {}); throw e; }
  if (!r.ok || !d.audioContent) { console.error(JSON.stringify(d).slice(0, 500)); await add(tier, -n, null).catch(() => {}); return json({ error: why(r.status, d) }, 502); }
  const wav = toWav(Uint8Array.from(atob(d.audioContent), (c) => c.charCodeAt(0)), ""), s = await settings();
  const yen = Math.min(n, Math.max(0, total - K.free)) * K.usd / 1e6 * (Number(s["global.usd_jpy"]) || 160);
  return new Response(wav, { headers: { ...CORS, "Content-Type": "audio/wav", "x-yen": String(Math.round(yen * 100) / 100), "x-used": String(total) } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "POSTのみ対応" }, 405);
  const uid = await user(req); if (!uid) return json({ error: "ログインし直してください" }, 401);
  try {
    const b = await req.json();
    if (b.action === "tts") return await tts(b);
    if (b.action === "status") return await status();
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
