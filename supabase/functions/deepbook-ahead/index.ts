// Deepreader 用：続きの音声を、先に作っておく（端末は閉じていてよい）
// action: queue（本の文字を区切って預かる）/ state（順番待ちの様子）/ clear（預かった文字を消す）
//         cron（5分ごとに dp_voice_tick から。まだ聞いていない分が1時間より少ない本の続きを作る）/ probe（動作確認）
// 使うシークレット: ALLOWED_EMAIL, GOOGLE_TTS_KEY。cron の合言葉は表 dp_config の cron_key
// 預かった文字（dp_voice_jobs.chunks）は、音声ができたら消す。無料枠を超える分は作らない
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
// ── MP3をつなぐ ──
const BR = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0], BR1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0], SR: Record<number, number[]> = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
function frames(b: Uint8Array) {
  const o: Uint8Array[] = []; let i = 0, sec = 0, info = "", kinds = new Set<number>();
  if (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) i = 10 + ((b[6] & 127) << 21 | (b[7] & 127) << 14 | (b[8] & 127) << 7 | (b[9] & 127));
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) { i++; continue; }
    const ver = b[i + 1] >> 3 & 3, lay = b[i + 1] >> 1 & 3, br = (ver === 3 ? BR1 : BR)[b[i + 2] >> 4], sr = SR[ver]?.[b[i + 2] >> 2 & 3]; if (lay !== 1 || !br || !sr) { i++; continue; }
    const n = ver === 3 ? 1152 : 576, len = Math.floor(n / 8 * br * 1000 / sr) + (b[i + 2] >> 1 & 1); if (i + len > b.length) break;
    const f = b.subarray(i, i + len), mono = (b[i + 3] >> 6) === 3, side = ver === 3 ? (mono ? 17 : 32) : (mono ? 9 : 17), tag = String.fromCharCode(...f.subarray(4 + side, 8 + side));
    if (tag !== "Xing" && tag !== "Info") { o.push(f); sec += n / sr; kinds.add(br); info ||= `mpeg${ver === 3 ? 1 : 2} ${sr}Hz ${mono ? "mono" : "stereo"}`; } i += len;
  }
  return { o, sec, info: info + " " + [...kinds].join("/") + "kbps" };
}
// 無音のコマ：頭の4バイトだけ残して、あとは0
const quiet = (f: Uint8Array, n: number) => { const z = new Uint8Array(f.length); z.set(f.subarray(0, 4)); z[1] |= 1; return Array(n).fill(z) as Uint8Array[]; };
const join = (a: Uint8Array[]) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };

async function speak(text: string, tier: string, voice: string) {
  const key = env("GOOGLE_TTS_KEY"), K = KIND[tier]; if (!key) throw new Error("Googleの読み上げの鍵（GOOGLE_TTS_KEY）がまだ入っていません");
  const v = pick(await list(key), tier, voice); if (!v) throw new Error("使える日本語の声が見つかりませんでした");
  const n = [...text].length; let last = "";
  for (let k = 0; k < 2; k++) {   // 途中で切れた音声が返ることがあるので、短すぎたら作り直す
    if (await add(tier, n, K.max) == null) throw new Error("今月の無料枠を使い切りました");
    let r!: Response, d: any = {}, t = text;
    try {
      for (let i = 0; i < 4; i++) {
        r = await fetch(`${API}/text:synthesize`, { method: "POST", headers: { "x-goog-api-key": key, "Content-Type": "application/json" }, body: JSON.stringify({ input: { text: t }, voice: { languageCode: "ja-JP", name: v.name }, audioConfig: { audioEncoding: "MP3", sampleRateHertz: 24000 } }) });
        d = await r.json().catch(() => ({})); if (r.ok && d.audioContent) break;
        if (r.status === 400 && t === text && /sentence/i.test(String(d?.error?.message))) { t = text.replace(/、/g, "。"); continue; }
        if (![429, 500, 503].includes(r.status)) break; await new Promise((ok) => setTimeout(ok, 3000 * (i + 1)));
      }
    } catch (e) { await add(tier, -n, null).catch(() => {}); throw e; }
    if (!r.ok || !d.audioContent) { console.error(JSON.stringify(d).slice(0, 500)); await add(tier, -n, null).catch(() => {}); throw new Error(why(r.status, d)); }
    const f = frames(Uint8Array.from(atob(d.audioContent), (c) => c.charCodeAt(0)));
    if (f.o.length && (f.sec >= text.length / 14 || text.length <= 40)) return f; last = "音声が途中で切れました";
  }
  throw new Error(last);
}
const rest = async (path: string, init: RequestInit = {}) => { const r = await fetch(`${URL0}/rest/v1/${path}`, { ...init, headers: { ...H, ...(init.headers ?? {}) } }), t = await r.text(); if (!r.ok) throw new Error("保存先: " + t.slice(0, 200)); return t ? JSON.parse(t) : null; };
const tick = () => rest("rpc/dp_voice_tick", { method: "POST", body: "{}" }).catch((e) => console.error("tick", e));

async function make(j: any) {
  const cs: { t: string; at: [number, number][] }[] = j.chunks, got: ReturnType<typeof frames>[] = []; let at = 0;
  await Promise.all([0, 1, 2, 3].map(async () => { while (at < cs.length) { const i = at++; got[i] = await speak(cs[i].t, j.tier, j.voice); } }));
  const all: Uint8Array[] = [], marks: [number, number][] = []; let sec = 0;
  cs.forEach((c, i) => { for (const [f, p] of c.at) marks.push([p, Math.round((sec + f * got[i].sec) * 10) / 10]); const z = quiet(got[i].o[0], 12); all.push(...got[i].o, ...z); sec += got[i].sec + 12 * .024; });
  const mp3 = join(all), r = await fetch(`${URL0}/storage/v1/object/${BUCKET}/${j.user_id}/${j.id}.mp3`, { method: "POST", headers: { apikey: SVC, Authorization: `Bearer ${SVC}`, "Content-Type": "audio/mpeg", "x-upsert": "true" }, body: mp3 });
  if (!r.ok) throw new Error("音声を置けませんでした: " + (await r.text()).slice(0, 150));
  await rest("rpc/dp_push", { method: "POST", body: JSON.stringify({ p_user: j.user_id, p_rows: [{ id: j.id, kind: "audio", updated: Date.now(), data: { book: j.book, bt: j.bt, title: j.title, from: j.from_page, to: j.to_page, sec: Math.round(sec), size: mp3.length, marks, voice: j.voice, tier: j.tier, at: Date.now(), pos: 0, up: true, auto: true } }] }) });
  await rest(`dp_voice_jobs?id=eq.${j.id}`, { method: "PATCH", body: JSON.stringify({ state: "done", chunks: null, err: null, updated: new Date().toISOString() }) });
}
async function cron() {
  const t0 = Date.now(); let n = 0;
  while (Date.now() - t0 < 50_000) {
    const j = (await rest("rpc/dp_voice_next", { method: "POST", body: "{}" }))?.[0]; if (!j) return { n };
    try { await make(j); n++; } catch (e) {
      const m = String((e as Error).message ?? e); console.error("make", j.id, m);
      await rest(`dp_voice_jobs?id=eq.${j.id}`, { method: "PATCH", body: JSON.stringify({ state: j.tries >= 4 ? "err" : "wait", err: m.slice(0, 200), updated: new Date().toISOString() }) }); return { n, err: m };
    }
  }
  await tick(); return { n, more: true };   // 時間切れになる前に、次の回へ回す
}
const S1 = (x: unknown, n: number) => String(x ?? "").slice(0, n), ID = /^[\w-]{1,64}$/;
async function queue(uid: string, b: any) {
  if (!ID.test(String(b.book ?? ""))) throw new Error("本の番号が正しくありません");
  const rows = (b.jobs ?? []).slice(0, 60).map((j: any) => {
    const chunks = (j.chunks ?? []).slice(0, 80).map((c: any) => ({ t: S1(c.t, 1000), at: (c.at ?? []).slice(0, 60).map(([f, p]: number[]) => [Number(f) || 0, Number(p) || 0]) })).filter((c: any) => c.t.trim());
    if (!ID.test(String(j.id ?? "")) || !chunks.length) throw new Error("音声にする文字がありません");
    return { id: j.id, user_id: uid, book: b.book, bt: S1(b.bt, 200), title: S1(j.title, 200), from_page: Number(j.from), to_page: Number(j.to), chunks, chars: chunks.reduce((n: number, c: any) => n + [...c.t].length, 0), voice: b.voice === "Charon" ? "Charon" : "Kore", tier: b.tier === "light" ? "light" : "natural" };
  });
  if (rows.length) await rest("dp_voice_jobs?on_conflict=user_id,book,from_page", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=minimal" }, body: JSON.stringify(rows) });
  await tick(); return { ok: true };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "POSTのみ対応" }, 405);
  try {
    const b = await req.json().catch(() => ({})), ck = req.headers.get("x-cron-key");
    if (ck) {
      const k = (await rest("dp_config?key=eq.cron_key&select=value"))?.[0]?.value; if (!k || ck !== k) return json({ error: "合言葉がちがいます" }, 401);
      if (b.action === "probe") { const a = [await speak("朝の五分は短い。それでも、毎日続ければ形になる。", b.tier === "light" ? "light" : "natural", "Kore"), await speak("次の文です。", b.tier === "light" ? "light" : "natural", "Kore")], m = join([...a[0].o, ...quiet(a[0].o[0], 12), ...a[1].o]); let s = ""; for (const x of m) s += String.fromCharCode(x); return json({ sec: a.map((x) => x.sec), info: a.map((x) => x.info), mp3: btoa(s) }); }
      return json(await cron());
    }
    const uid = await user(req); if (!uid) return json({ error: "ログインし直してください" }, 401);
    if (b.action === "queue") return json(await queue(uid, b));
    if (b.action === "state") return json({ jobs: await rest(`dp_voice_jobs?select=id,book,title,from_page,to_page,chars,state,tries,err,tier&user_id=eq.${uid}&state=neq.done&order=from_page&limit=500`), due: (await rest("rpc/dp_voice_due", { method: "POST", body: JSON.stringify({ p_user: uid }) })).length, used: await used(), max: { natural: KIND.natural.max, light: KIND.light.max } });
    if (b.action === "clear") { if (!ID.test(String(b.book ?? ""))) return json({ error: "本の番号が正しくありません" }, 400); await rest(`dp_voice_jobs?user_id=eq.${uid}&book=eq.${b.book}&state=in.(wait,err)`, { method: "DELETE" }); return json({ ok: true }); }
    return json({ error: "知らない操作です" }, 400);
  } catch (e) { console.error(e); return json({ error: String((e as Error).message ?? e) }, 500); }
});
