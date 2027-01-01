// 耳で聞く：読み取った文字を章ごとに音声にして、iPhoneでも聞けるようにする。聞いた所までしおりも進む
import * as S from './store.js';
import { ends } from './ocr-core.js';
import { units, alignMarks, alignBy, joins, quiet, level } from './along.js';
import { of as avOf, onBooks } from './ahead.js';
import { has as ocrHas } from './ocr.js';
import { sentences, joinWav, GAP } from './split.js';
const wait = ms => new Promise(ok => setTimeout(ok, ms)), FN = 'deepbook-voice', CPS = 5.6;   // 1秒に読む文字数の目安
const NUM = /^[\s\-–—―・.,．、|()（）]*(?:[0-9０-９]{1,4}|[ivxlcIVXLC]{1,6}|[〇一二三四五六七八九十百]{1,5})[\s\-–—―・.,．、|()（）]*$/;
// ページの文字から、読み上げないもの（ページ番号・柱・ふりがな）を外す
export function clean(pages) {
  const k = s => s.replace(/[\s0-9０-９〇一二三四五六七八九十]/g, ''), seen = new Map(), edge = l => l.y < .1 || l.y + l.h > .9 || l.x < .06 || l.x + l.w > .94;
  for (const p of pages) for (const t of new Set((p.lines || p.boxes?.length ? (p.lines ?? rows(p.boxes)).filter(edge).map(l => l.t) : [p.text.split('\n')[0], p.text.split('\n').at(-1)]).map(k).filter(Boolean))) seen.set(t, (seen.get(t) || 0) + 1);
  return pages.map(p => {
    let s, Ls = p.boxes ?? null;
    if (!p.lines && p.boxes?.length) p = { ...p, lines: rows(p.boxes) };
    if (p.lines) {
      const th = p.lines.map(l => Math.min(l.w * .7, l.h)).sort((a, b) => a - b)[p.lines.length >> 1] || 0, V = p.lines.reduce((n, l) => n + ((l.v ?? l.h > l.w * .7) ? l.t.length : -l.t.length), 0) > 0;
      const L = p.lines.filter(l => !(edge(l) && (NUM.test(l.t) || seen.get(k(l.t)) > 1 || (V && l.w * .7 > l.h * 1.5 && l.t.length < 30))) && !(l.t.length < 9 && Math.min(l.w * .7, l.h) < th * .55)); ends(L, V); Ls = L[0]?.bs ? L.flatMap(l => l.bs) : L; s = L.map((l, i) => l.t + (l.end && i < L.length - 1 ? '\n' : /[A-Za-z0-9,.]$/.test(l.t) ? ' ' : '')).join('');
    } else { const a = p.text.split('\n').map(x => x.trim()).filter(Boolean); while (a.length && (NUM.test(a[0]) || seen.get(k(a[0])) > 1 && a[0].length < 30)) a.shift(); while (a.length && (NUM.test(a.at(-1)) || seen.get(k(a.at(-1))) > 1 && a.at(-1).length < 30)) a.pop(); s = a.join('\n'); }
    s = s.replace(/https?:\/\/\S+/g, '').replace(/[※†‡＊]\s*\d*/g, '').replace(/[ \t　]+/g, ' ').trim(); return { p: p.p, t: s.replace(/\s/g, '').length < 12 ? '' : s, L: Ls };
  });
}
// 文字入りPDFのこまかい文字のまとまりを、行にまとめる
function rows(b) {
  const o = [], S = l => l.v ? { m: l.x + l.w / 2, t: l.w * .7, a: l.y, z: l.y + l.h } : { m: l.y + l.h / 2, t: l.h, a: l.x, z: l.x + l.w };
  for (const x of b) { const q = o.at(-1), s = S(x), r = q && S(q), last = q && S(q.bs.at(-1)); if (q && !!q.v === !!x.v && Math.abs(s.m - last.m) < Math.max(s.t, last.t) * .6 && s.a > last.a - last.t * .5 && s.a < r.z + last.t * 2.5) { q.t += (s.a - r.z > last.t * .15 && /[!-~]$/.test(q.t) && /^[!-~]/.test(x.t) ? ' ' : '') + x.t; const X = Math.max(q.x + q.w, x.x + x.w), Y = Math.max(q.y + q.h, x.y + x.h); q.x = Math.min(q.x, x.x); q.y = Math.min(q.y, x.y); q.w = X - q.x; q.h = Y - q.y; q.bs.push(x); } else o.push({ ...x, bs: [x] }); }
  return o;
}
// 文の切れ目で分ける。どのページの文字かも残す
export function chunks(pages, max = 420) {
  let all = '', at = []; for (const { p, t } of pages) if (t) { at.push([all.length, p]); all += t + (/[。．.！？!?」』）)]$/.test(t) ? '\n' : ''); }
  const o = []; let i = 0; while (i < all.length) { let e = Math.min(all.length, i + max); if (e < all.length) { const w = all.slice(i, e), m = Math.max(...['\n', '。', '！', '？', '」'].map(c => w.lastIndexOf(c))); e = m > max * .35 ? i + m + 1 : Math.max(w.lastIndexOf('、') + 1 || max, 40) + i; } const t = all.slice(i, e).trim(); if (t) o.push({ t, i, e, at: at.filter(([q]) => q >= i && q < e).map(([q, p]) => [(q - i) / (e - i), p]) }); i = e; }
  return o;
}
export function ear(C) {
  const { $, esc, toast, dlg, shut, cfg, api, mins, ic, cover } = C, box = $('ear'), A = new Audio(); A.preload = 'auto';
  const list = () => S.audios(), hms = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };
  const opt = () => ({ voice: 'Kore', tier: 'natural', rate: 1, ...cfg.get('ear', {}) }), setOpt = p => cfg.set('ear', { ...cfg.get('ear', {}), ...p });
// 今月の無料枠（サーバーで数えた文字数）
  const FREE = { natural: 1e6, light: 4e6 }, USD = { natural: 30, light: 4 }, NAME = { natural: '自然な声', light: '軽い声' }, man = n => n >= 1e6 ? `${Math.floor(n / 1e4)}万字` : n >= 1e4 ? `${(Math.floor(n / 1e3) / 10)}万字` : `${n.toLocaleString()}字`, size = cs => cs.reduce((n, c) => n + [...c.t].length, 0);
  let Q = null; const left = t => Math.max(0, Q.free[t] - Q.used[t]), over = (t, n) => Math.max(0, Q.used[t] + n - FREE[t]) * USD[t] / 1e6 * 162;
  const ask = async () => { Q = await api({ action: 'status' }, FN); cfg.set('ttsQ', { used: Q.used, free: Q.free, m: new Date().toISOString().slice(0, 7) }); return Q; };
  // ── 作る ──
  let made1 = null;   // さっきできた音声 {id,book,title}
  let job = null, run = null;   // run：長い所を、読めた分から順に音声にしている間 {book,title,p,z}
  async function say(text, o) {
    const { data } = await C.sb.auth.getSession(), t = data.session?.access_token; if (!t) throw new Error(navigator.onLine ? 'ログインし直してください（設定から）' : 'インターネットにつながっていません');
    let r; try { r = await fetch(`${C.SB}/functions/v1/${FN}`, { method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'tts', text, voice: o.voice, tier: o.tier, over: !!o.over }) }); } catch { throw new Error('インターネットにつながっていません'); }
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `エラー（${r.status}）`);
    const yen = +r.headers.get('x-yen') || 0, u = +r.headers.get('x-used'); if (u && Q) Q.used[o.tier] = u; const b = await r.arrayBuffer(); C.spend(yen); return { b, yen, sec: (b.byteLength - 44) / 48000 };
  }
  const hash = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s)))].map(x => x.toString(16).padStart(2, '0')).join('');
  // 途中で止まっても、作った分は取っておいて続きから
  async function part(text, o) {
    const key = 'w:' + await hash(['g', o.voice, o.tier, text].join('|')), had = await S.get('blobs', key); if (had) return { b: had, yen: 0, sec: (had.byteLength - 44) / 48000 };
    let r; for (let n = 0; ; n++) { try { r = await say(text, o); if (r.sec < text.length / 14 && text.length > 40) throw new Error('音声が途中で切れました'); break; } catch (e) { if (n >= 2 || /ログイン|つながって|無料枠|鍵|支払い|有効/.test(e.message)) throw e; await wait(3000 * (n + 1)); } }
    await S.put('blobs', r.b, key).catch(() => {}); return r;
  }
  async function make(b, ch, pages, o, quiet) {
    const cs = chunks(clean(pages)); if (!cs.length) throw new Error('読み上げる文字がありませんでした');
    job = { title: ch.title, book: b.title, bid: b.id, n: 0, all: cs.length, err: '', ts: [Date.now()] }; show(); const w = new Worker(new URL('./mp3-worker.js', import.meta.url), { type: 'module' }); let lock;
    const put = (m, tr) => new Promise((ok, ng) => { w.onmessage = ({ data }) => data.err ? ng(new Error(data.err)) : ok(data); w.onerror = () => ng(new Error('MP3にできませんでした')); w.postMessage(m, tr ?? []); });
    try {
      lock = await navigator.wakeLock?.request('screen').catch(() => null); await put({ start: 1 }); const marks = [], cuts = []; let sec = 0, yen = 0; const jobs = new Map(), get = i => { if (i < cs.length && !jobs.has(i)) { const q = part(cs[i].t, o); q.catch(() => {}); jobs.set(i, q); } return jobs.get(i); };
      for (let i = 0; i < cs.length; i++) { get(i); get(i + 1); const r = await get(i); jobs.delete(i); cuts.push(Math.round(sec * 100) / 100); for (const [f, p] of cs[i].at) marks.push([p, Math.round((sec + f * r.sec) * 10) / 10]); sec += r.sec + .3; yen += r.yen; await put({ wav: r.b.slice(0) }); job.n = i + 1; job.ts.push(Date.now()); live(); show(); }
      const { mp3 } = await put({ end: 1 }), id = S.newId();
      await S.put('blobs', mp3, 'a:' + id); await S.save('audio', id, { book: b.id, bt: b.title, title: ch.title, from: ch.a, to: ch.z, sec: Math.round(sec), size: mp3.byteLength, marks, cuts, voice: o.voice, tier: o.tier, at: Date.now(), pos: 0, up: false });
      made1 = { id, book: b.id, title: ch.title }; await S.del('blobs', IDBKeyRange.bound('w:', 'w:\uffff')); job = null; live(); await upload(id).catch(e => toast('音声はできましたが、iPhoneへ送れていません。ホームから送り直せます', 1)); if (!quiet) toast(`「${ch.title}」の音声ができました${yen >= 1 ? `（約${yen.toFixed(0)}円）` : ''}。「音読」で再生できます`); const us = Q && Q.used[o.tier] / FREE[o.tier]; if (us >= .8) setTimeout(() => toast(`${NAME[o.tier]}の無料枠を、今月${Math.round(us * 100)}%使いました`, 1), 3500); show(); return id;
    } catch (e) { job = { ...job, err: e.message }; show(); throw e; } finally { w.terminate(); lock?.release().catch(() => {}); }
  }
  // まだ文字を読み取っていないページが多い所：全部読むのを待たず、初めの約5分から順に作る。声を作っている間に、次の所を読む
  async function inParts(b, c, o, P) {
    const me = run = { book: b.id, bt: b.title, title: c.title, p: c.a, z: c.z }; let lock; show();
    try {
      lock = await navigator.wakeLock?.request('screen').catch(() => null); const had = i => list().find(x => x.book === b.id && x.from <= i && x.to >= i); let i = c.a, k = 0;
      const read = async max => { while (i <= c.z && had(i)) i = had(i).to + 1; const a = i, ps = []; let len = 0; while (i <= c.z && len < max && !had(i)) { if (C.pdf() !== P) throw new Error('本が閉じられたので、ここまでにしました'); me.p = i; if (!job) show(); const p = await C.need(i); ps.push(p); len += p.text.replace(/\s/g, '').length; i++; } return ps.length ? { a, z: i - 1, ps } : null; };
      for (let q = read(1500), x; (x = await q);) { q = read(5000); q.catch(() => {}); if (chunks(clean(x.ps)).length) await make(b, { title: `${/ページ分$/.test(c.title) ? "" : c.title + "　"}${x.a + 1}〜${x.z + 1}ページ`, a: x.a, z: x.z }, x.ps, o, k++ > 0); }
      toast(k ? `「${c.title.slice(0, 24)}」の音声が最後までできました` : 'ここの音声は、もう作ってあります');
    } catch (e) { if (!job?.err) job = { title: c.title, book: b.title, bid: b.id, n: 0, all: 1, err: e.message }; } finally { run = null; show(); lock?.release().catch(() => {}); }
  }
  async function upload(id) {
    const d = await S.get('blobs', 'a:' + id); if (!d) throw new Error('音声がこの端末にありません'); const { url } = await api({ action: 'put', id }, FN);
    const r = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'audio/mpeg', 'x-upsert': 'true' }, body: new Blob([d], { type: 'audio/mpeg' }) }); if (!r.ok) throw new Error('送れませんでした'); await S.save('audio', id, { up: true }); C.sync();
  }
  // ── 作る画面 ──
  function quota(n, o) {
    const e = $('eQ'); if (!e) return; if (!Q) return void (e.textContent = '今月の無料枠を調べています…'); if (!Q.ready) { e.className = 'err'; e.textContent = 'まだ使えません：' + Q.why; return; }
    e.className = n > left(o.tier) ? 'err' : 'sub'; e.textContent = `${NAME[o.tier]}の無料枠：今月 ${man(Q.used[o.tier])}使用・あと${man(left(o.tier))}${n > left(o.tier) ? '。この所を作ると超えます' : ''}`;
  }
  // 無料枠を超えるとき。どうするかを選んでもらう（選ばなければ作らない）
  const overDlg = (n, o) => new Promise(ok => {
    const t = o.tier, alt = t === 'natural' && n <= left('light'), y = Math.max(1, Math.round(over(t, n))); let v = null;
    dlg('無料枠を超えます', `<p>${NAME[t]}の今月の無料枠は、あと${man(left(t))}です。この所は${man(n)}あるので、超えてしまいます。</p><div class="acts">${alt ? '<button class="primary" data-q="light">軽い声で作る（無料枠の中）</button>' : ''}<button data-q="over">超えた分を払って作る（約${y}円）</button><button data-q="no">やめる</button></div><p class="sub">無料枠は毎月もどります。</p>`, () => ok(v)).onclick = e => { const q = e.target.dataset.q; if (!q) return; v = q === 'no' ? null : q; shut(); };
  });
  // 作っている間の画面。開いたままで、進みぐあい・残り時間・できあがりまで書きかわる
  function liveDlg(id) {
    dlg('耳で聞く', `<div id="ejD" data-b="${id}"></div>`).onclick = e => { const t = e.target.closest('button'); if (!t) return; if (t.dataset.pl) { shut(); play(t.dataset.pl); } if (t.dataset.k === 'more') makeDlg(); }; live();
  }
  function live() {
    const e = $('ejD'); if (!e || !$('dlg').open) return; let h;
    if (job && !job.err) {
      const { n, all, ts } = job, k = Math.min(4, ts.length - 1), m = n >= 2 && n < all ? (ts.at(-1) - ts.at(-1 - k)) / k * (all - n) / 6e4 : 0;
      h = `<p>「${esc(job.title)}」の${n < all ? '音声を作っています' : '音声を、1本にまとめています'}。</p><div class="ej"><p><b>${Math.round(n / all * 100)}%</b>　${n} / ${all}${m ? `　${m < 1 ? 'あと1分かかりません' : `あと約${Math.ceil(m)}分`}` : ''}</p><i><b style="width:${n / all * 100}%"></b></i></div>`;
    } else if (run) h = `<p>「${esc(run.title)}」を、できた所から順に音声にしています。</p><div class="ej"><p>いま${run.p + 1}ページの文字を読んでいます（${run.z + 1}ページまで）</p></div>`;
    else if (job?.err) h = `<p>「${esc(job.title)}」の音声作りが止まりました：${esc(job.err)}</p><p class="sub">もう一度作ると、できた所の続きから始まります。</p><div class="acts"><button class="primary" data-k="more">作り直す画面を開く</button></div>`;
    else h = made1 ? `<p>「${esc(made1.title)}」の音声ができました。</p><div class="acts"><button class="primary" data-pl="${made1.id}">再生する</button><button data-k="more">ほかの所を音声にする</button></div>` : '<div class="acts"><button data-k="more">音声を作る画面を開く</button></div>';
    if (run || job && !job.err) h += `${run && made1?.book === run.book ? `<div class="acts"><button data-pl="${made1.id}">できた所を聞く</button></div>` : ''}<p class="sub">閉じても、そのまま作り続けます。本は読んでいて大丈夫です。</p>`;
    if (e._h !== h) { e._h = h; e.innerHTML = h; }
  }
  // 今の作り方（まとめて）と、一文ずつの作り方を、同じ文で聞き比べる。一文ずつの方は、読んでいる文に色をつける
  async function compare(b, ps, o) {
    const cl = clean(ps), a1 = chunks(cl), a2 = sentences(cl), n = size(a1) + size(a2), W = s => { if ($('abS')) $('abS').textContent = s; };
    if (!a2.length) return toast('このページには、読み上げる文字がありませんでした', 1); if (n > left(o.tier)) return toast(`無料枠の残りが足りません（${man(n)}使います）`, 1); A.pause();
    dlg('作り方を聞き比べる', `<p>開いているページから2ページ分を、2通りで声にします。</p><p class="sub" id="abS">声を作っています…</p><div id="abB"></div>`); let k = 0; const all = a1.length + a2.length, alive = () => $('abB');
    const many = async (cs, out = []) => { let i = 0; const go = async () => { while (i < cs.length && alive()) { const j = i++; out[j] = (await part(cs[j].t, o)).b; W(`声を作っています（${++k} / ${all}）`); } }; await Promise.all([go(), go(), go()]); return out; };
    try {
      const w1 = await many(a1), w2 = await many(a2); if (!alive()) return; const x = joinWav(w1, a1.map(() => .3), false), y = joinWav(w2, a2.map(c => c.k === 'p' ? GAP.p : c.k === 'c' ? .25 : GAP.s)), src = z => URL.createObjectURL(new Blob([z.wav], { type: 'audio/wav' }));
      W(`どちらが聞きやすいか、比べてください（${man(n)}使いました）`); $('abB').innerHTML = `<h3>A　今の作り方</h3><audio controls id="abX" src="${src(x)}"></audio><h3>B　一文ずつ</h3><audio controls id="abY" src="${src(y)}"></audio><div class="abT">${a2.map(c => `<span>${esc(c.t)}</span>${c.k === 'p' ? '<br>' : ''}`).join('')}</div>`;
      const X = $('abX'), Y = $('abY'), T = [...$('abB').querySelectorAll('.abT span')]; X.onplay = () => Y.pause(); Y.onplay = () => X.pause(); let on = -1;
      const t = setInterval(() => { if (!T[0].isConnected) return clearInterval(t); if (Y.paused && !Y.currentTime) return; const i = Y.ended ? -1 : y.cuts.findLastIndex(c => c <= Y.currentTime + .05); if (i === on) return; T[on]?.classList.remove('on'); on = i; T[i]?.classList.add('on'); T[i]?.scrollIntoView({ block: 'nearest' }); }, 80);
    } catch (e) { if ($('abS')) { $('abS').className = 'err'; $('abS').textContent = e.message; } }
  }
  async function makeDlg() {
    const b = C.book(), P = C.pdf(); if (run || job && !job.err) return liveDlg(b.id);
    const rd = C.rd, toc = (await C.toc()).filter(x => x.p != null).sort((x, y) => x.p - y.p), lv = toc.length ? Math.min(...toc.map(x => x.d)) : 0, mk = (l, a, z) => ({ title: l, a, z: Math.min(b.pages - 1, z) }), end = (i, f) => { const n = toc.slice(i + 1).find(x => x.p > toc[i].p && f(x)); return (n ? n.p : b.pages) - 1; };
    const chs = [...toc.map((x, i) => ({ ...mk(x.title, x.p, end(i, y => y.d <= x.d)), d: x.d - lv })), ...[10, 20].map(n => ({ ...mk(`${rd.cur + 1}ページから${n}ページ分`, rd.cur, rd.cur + n - 1), d: 0 }))]; let sel = chs.findLastIndex((c, i) => i < toc.length && c.a <= rd.last && c.z >= rd.cur); if (sel < 0) sel = toc.length;
    let est = 0, avS = ''; const starts = toc.map(x => [x.p, x.title]); if (avOf(b.id)?.on) { C.Ah().chaps(b.id, starts); avLine(b.id).then(s => { avS = s; if ($('eAs')) $('eAs').textContent = s; }); } const T = await S.texts(b.id), draw = () => {
      const o = opt(), c = chs[sel]; let n = 0, k = 0; for (let i = c.a; i <= c.z; i++) if (T.has(i)) { n += T.get(i).length; k++; } const N = c.z - c.a + 1, len = k ? n / k * N : N * 550, m = len / CPS / 60, _ = est = len, made = list().find(x => x.book === b.id && x.from === c.a && x.to === c.z);
      const mine = list().filter(x => x.book === b.id).sort((x, y) => x.from - y.from);
      dlg('耳で聞く', `<label class="sw"><span>続きを自動で用意する<small>この本の続きを、いつも約2時間分、先に音声にしておく。アプリを閉じていても進む</small></span><input type="checkbox" id="eAv" ${avOf(b.id)?.on ? 'checked' : ''}></label><p class="sub" id="eAs">${avS}</p>${mine.length ? `<h3>できた音声</h3>${mine.map(x => `<div class="er"><button class="ep" data-pl="${x.id}" aria-label="${esc(x.title)}を再生">${ic(now === x.id && !A.paused ? 'pause' : 'play')}</button><div><b>${esc(x.title)}</b><small>${x.done ? `聞き終えた・${mins(x.sec)}` : x.pos ? `あと${mins(x.sec - x.pos)}` : mins(x.sec)}${x.tier === 'light' ? '・軽い声' : ''}</small></div></div>`).join('')}<h3>新しく作る</h3>` : ''}<label>音声にする所<select id="eC">${chs.map((x, i) => `<option value="${i}" ${i === sel ? 'selected' : ''}>${'　'.repeat(x.d)}${esc(x.title)}（${x.a + 1}〜${x.z + 1}）</option>`).join('')}</select></label>
        <h3>声</h3><div class="seg">${[['Kore', '女性'], ['Charon', '男性']].map(([v, l]) => `<button data-v="${v}" class="${o.voice === v ? 'on' : ''}">${l}</button>`).join('')}</div><div class="seg" style="margin-top:8px">${[['natural', '自然な声'], ['light', '軽い声']].map(([v, l]) => `<button data-t2="${v}" class="${o.tier === v ? 'on' : ''}">${l}</button>`).join('')}</div>
        <div class="acts"><button data-k="try">出だしだけ試しに聞く</button><button data-k="ab">作り方を聞き比べる</button></div><div id="eT"></div>
        <p>${N}ページ・聞くと約${Math.max(1, Math.round(m))}分・約${man(Math.round(len))}</p><p id="eQ" class="sub"></p>${made ? '<p class="sub">この所の音声は、もう作ってあります。</p>' : ''}<p class="sub">文字をGoogleに送って声にします。作っている間は、この本を開いたままにしてください。読んでいて大丈夫です。長い所は、初めの約5分から順にできます。</p><p class="err" id="eE"></p><div class="acts"><button class="primary" data-k="go">この所を音声にする</button></div>`); quota(len, o);
      $('eC').onchange = e => { sel = +e.target.value; draw(); };
      $('eAv').onchange = async e => {
        const t = e.target, on = t.checked, line = s => { avS = s; if ($('eAs')) $('eAs').textContent = s; }; t.disabled = true;
        try {
          if (!on) { await C.Ah().stop(b.id); line('止めました。できた音声は残っています。'); show(); return; }
          line('準備しています…'); if (!Q) await ask(); if (!Q.ready) throw new Error('まだ使えません：' + Q.why); await C.need(rd.cur, line);
          let from = rd.cur; for (let go = true; go;) { const x = list().find(x => x.book === b.id && !x.done && x.from <= from && x.to >= from); go = !!x; if (x) from = x.to + 1; }
          await C.Ah().start(b.id, from, starts, opt()); line(`${from + 1}ページから用意します。文字の読み取りが済んだ所から、順に音声になります。`); show();
        } catch (x) { t.checked = !on; line(x.message); } finally { t.disabled = false; }
      };
      $('dBody').onclick = async e => {
        const t = e.target.closest('button'); if (!t) return; if (t.dataset.pl) { const id = t.dataset.pl; if (now === id && !A.paused) { A.pause(); return draw(); } shut(); return play(id); } if (t.dataset.v) { setOpt({ voice: t.dataset.v }); return draw(); } if (t.dataset.t2) { setOpt({ tier: t.dataset.t2 }); return draw(); } const c = chs[sel], o = opt(), k = t.dataset.k; if (!k) return;
        t.disabled = true; const say2 = s => { if ($('eE')) { $('eE').className = 'sub'; $('eE').textContent = s; } }, bad = x => { t.disabled = false; if ($('eE')) { $('eE').className = 'err'; $('eE').textContent = x.message; } else toast(x.message, 1); };
        try {
          if (!Q) await ask(); if (!Q.ready) throw new Error('まだ使えません：' + Q.why);
          const read = async (a, z) => { const o = []; for (let i = a; i <= z; i++) { if (C.pdf() !== P) throw new Error('本が閉じられたので、やめました'); say2(`文字を読んでいます（${i - a + 1} / ${z - a + 1}）`); o.push(await C.need(i, s => say2(`${i - a + 1} / ${z - a + 1}ページ目：${s}`))); } return o; };
          if (k === 'try') { let ps = [], cs = []; for (let i = c.a; i <= Math.min(c.z, c.a + 4) && !cs.length; i++) { ps.push(...await read(i, i)); cs = chunks(clean(ps), 180); } if (!cs.length) throw new Error('出だしに読み上げる文字がありませんでした'); say2('声を作っています…'); const r = await part(cs[0].t, o); if (!$('eT')) return; A.pause(); $('eT').innerHTML = `<audio controls src="${URL.createObjectURL(new Blob([r.b], { type: 'audio/wav' }))}"></audio>`; $('eT').firstChild.play().catch(() => {}); say2(''); t.disabled = false; }
          if (k === 'ab') { const ps = await read(rd.cur, Math.min(b.pages - 1, rd.cur + 1)); if (!$('eE')) return; shut(); return compare(b, ps, o); }
          if (k === 'go') {
            let un = 0; for (let i = c.a; i <= c.z; i++) if (!(await C.peek(i))?.text) un++;
            if (un > 8) { await C.need(c.a, say2); if (!$('eE')) return; let O = o; shut(); if (est > left(o.tier)) { const v = await overDlg(Math.round(est), o); if (!v) return; O = v === 'light' ? { ...o, tier: 'light' } : { ...o, over: true }; } toast('初めの約5分から順に作ります。できた所から聞けます'); inParts(b, c, O, P); return; }
            const ps = await read(c.a, c.z); if (!$('eE')) return; const n = size(chunks(clean(ps))); let O = o; if (n > left(o.tier)) { shut(); const v = await overDlg(n, o); if (!v) return; O = v === 'light' ? { ...o, tier: 'light' } : { ...o, over: true }; } else shut(); toast('音声を作り始めました'); make(b, c, ps, O).catch(x => toast('音声を作れませんでした：' + x.message, 1)); }
        } catch (x) { bad(x); }
      };
    }; draw(); ask().then(() => { if ($('eQ') && $('eC')) quota(est, opt()); }, e => { if ($('eQ')) { $('eQ').className = 'err'; $('eQ').textContent = e.message; } });
  }
  // ── 聞く ──
  let now = null, url = null, heard = null, tick = 0; const has = new Set(), getting = new Set();
  const pageOf = (a, t) => { let p = a.from; for (const [q, s] of a.marks ?? []) if (s <= t + .5) p = q; return p; }, pageAt = a => pageOf(a, A.currentTime);
  // 本（iPadなど）で、聞いた所より先まで読んでいたら、読んだページの頭から流す
  const readFrom = (a, pos) => {
    const b = S.book(a.book); if (!b || a.done || b.last - (b.earAt || 0) < 2000) return null; const p = b.pageA ?? b.page ?? 0;
    if (p < a.from || p > a.to || p <= pageOf(a, pos)) return null; const t = (a.marks ?? []).find(([q]) => q >= p)?.[1]; return t != null && t > pos + 5 ? { t, p } : null;
  };
  function keep(fin) {
    if (!now) return; const a = S.audio(now); if (!a) return; const pos = fin ? a.sec : Math.round(A.currentTime), p = fin ? a.to : pageAt(a), b = S.book(a.book); S.save('audio', now, { pos, done: fin || a.done && pos > a.sec - 20 || false });
    if (b && heard?.sec >= 10 && p > (b.page || 0) && !here()) S.save('book', b.id, { page: p, earAt: Date.now(), last: Date.now(), ...(b.status === 'done' ? {} : { status: 'reading', started: b.started ?? Date.now() }) });
    if (heard?.sec >= 15) S.save('session', heard.id, { book: a.book, start: heard.start, end: Date.now(), sec: heard.sec, from: heard.from, to: p, pages: 0, ear: 1 });
  }
  async function play(id, go = true, from = null) {
    if (now === id && from != null) A.currentTime = from; if (now !== id) { keep(); const a = S.audio(id), d = await S.get('blobs', 'a:' + id); if (!d) return fetchOne(id); if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(new Blob([d], { type: 'audio/mpeg' })); now = id; heard = null; A.src = url; A.playbackRate = A.defaultPlaybackRate = opt().rate; let at = from ?? (a.done || a.pos > a.sec - 5 ? 0 : a.pos || 0); const rf = from == null && readFrom(a, at); if (rf) { at = rf.t; toast(`本で読んだ${rf.p + 1}ページから流します`); } A.onloadedmetadata = () => { if (at) A.currentTime = at; A.playbackRate = opt().rate; }; meta(a); }
    if (go) await A.play().catch(e => { if (e.name !== 'AbortError') toast('もう一度、再生を押してください'); }); bar();
  }
  function meta(a) {
    if (!('mediaSession' in navigator)) return; const M = navigator.mediaSession, c = cover(a.book); M.metadata = new MediaMetadata({ title: a.title, artist: a.bt, album: 'Deepreader', artwork: c ? [{ src: c, sizes: '420x600', type: 'image/jpeg' }] : [] });
    const on = (k, f) => { try { M.setActionHandler(k, f); } catch {} }; on('play', () => A.play()); on('pause', () => A.pause()); on('seekbackward', e => skip(-(e?.seekOffset || 15))); on('seekforward', e => skip(e?.seekOffset || 30)); on('seekto', e => { A.currentTime = e.seekTime; }); on('previoustrack', () => skip(-15)); on('nexttrack', () => skip(30));
  }
  const skip = n => { A.currentTime = Math.max(0, Math.min((A.duration || 1e9) - .5, A.currentTime + n)); bar(); }, next = a => list().filter(x => x.book === a.book && x.from > a.from && has.has(x.id)).sort((x, y) => x.from - y.from)[0];
  A.onplay = () => { const a = S.audio(now); if (a && !heard) heard = { id: S.newId(), start: Date.now(), sec: 0, from: pageAt(a) }; show(); }; A.onpause = () => { keep(); show(); }; A.onseeked = () => bar();
  A.onended = () => { const a = S.audio(now); keep(true); heard = null; const n = a && next(a), w = a && coming(a); if (n && (!w || n.from <= w.from)) return void play(n.id); now = null; show(); if (a) follow(a); };
  // 続きがまだこの端末にないとき：受け取って、そのまま流す。サーバーで作っている途中なら、できるのを待つ
  const coming = a => list().filter(x => x.book === a.book && x.from > a.from && !x.done && x.up).sort((x, y) => x.from - y.from)[0];
  async function follow(a) {
    if (!avOf(a.book)?.on && !coming(a) && run?.book !== a.book) return; for (let k = 0; k < 40 && !now; k++) { const n = coming(a); if (n) { if (!has.has(n.id)) await fetchOne(n.id, true); if (now) return; if (has.has(n.id)) return void play(n.id); } else if (k === 0) { toast('続きの音声を用意しています。できたら流します'); await C.sync(); } await wait(n ? 5000 : 15000); if (!n) await C.sync(); }
  }
  A.onerror = () => { if (now) { toast('この音声を再生できませんでした', 1); now = null; show(); } };
  let lastT = Date.now(); setInterval(() => { const t = Date.now(), d = Math.min(5, (t - lastT) / 1000); lastT = t; if (A.paused || !now) return; if (here()) C.touch(); else if (heard) { heard.sec = Math.round((heard.sec + d) * 10) / 10; } if (++tick % 20 === 0) keep(); bar(); }, 1000);
  addEventListener('pagehide', () => keep()); document.addEventListener('visibilitychange', () => document.hidden && keep());
  async function fetchOne(id, quiet) {
    if (getting.has(id)) return; getting.add(id); show(); try { const { url } = await api({ action: 'get', id }, FN), r = await fetch(url); if (!r.ok) throw new Error('受け取れませんでした'); await S.put('blobs', await r.arrayBuffer(), 'a:' + id); has.add(id); if (!quiet) toast('受け取りました。再生を押すと聞けます'); } catch (e) { if (!quiet) toast('音声を受け取れませんでした：' + e.message, 1); } finally { getting.delete(id); show(); }
  }
  // 止めている間に、別の端末で本を読み進めた分が届いたとき
  function synced() { const a = now && A.paused && !here() && S.audio(now); if (!a) return; const rf = readFrom(a, A.currentTime); if (!rf) return; A.currentTime = rf.t; toast(`本で読んだ${rf.p + 1}ページから流します`); bar(); }
  // ── 音読：本を開いたまま聞いて、読んでいる所に色をつける ──
  let al = null;   // { id, us, S, Z, n, follow, want }
  const here = () => { const b = C.book(), a = now && S.audio(now); return a && b && a.book === b.id && C.reading() ? a : null; };
  async function prep(a) {
    if (al?.id === a.id) return; const me = al = { id: a.id, us: null, n: -1, follow: true };
    try {
      const ps = []; for (let i = a.from; i <= a.to; i++) { const p = await C.peek(i); if (al !== me) return; if (p) ps.push(p); } const cl = clean(ps), us = units(cl); if (!us.some(u => u.r.length)) throw new Error('文字の場所が分かりません');
      let r = await S.get('blobs', 'y:' + a.id); if (!r) { r = await level(await S.get('blobs', 'a:' + a.id)); await S.put('blobs', r, 'y:' + a.id).catch(() => {}); } if (al !== me) return; const cs = chunks(cl), cut = a.cuts?.length === cs.length ? a.cuts : joins(r, cs, a.marks ?? [], us); const mk = a.marks ?? [], far = res => { let c = 0, n = 0; for (const [p, t] of mk) { const i = us.findIndex(u => u.pp[0]?.[1] === p); if (i < 0) continue; n++; if (Math.abs(res.S[i] - t) > 8) c++; } return n ? c / n : 0; };
      let res = cut && alignBy(us, r, cs, cut), how = a.cuts ? 'cuts' : 'joins'; if (!res || far(res) > .2) { res = alignMarks(us, quiet(r), mk); how = 'marks'; } Object.assign(me, res, { us }); lit(); probe(a, me, { how, n: cs.length, cut, cs, r });
    } catch (e) { console.warn('along', e); if (al === me) toast('この音声では、読んでいる所に色をつけられません', 1); }
  }
  // ずれの原因を調べるための数字（本文は入れない）。10秒ほど聞いたあとに1回だけ残す
  async function probe(a, me, x) {
    const clk = []; for (let i = 0; i < 40 && clk.length < 12; i++) { await new Promise(o => setTimeout(o, 1000)); if (al !== me) return; if (!A.paused) clk.push([Math.round(performance.now()), Math.round(A.currentTime * 1000)]); } if (clk.length < 12) return;
    let z = 0, zn = 0; for (const v of x.r) { if (v < 4e-5) { if (++z === 20) zn++; } else z = 0; }
    await S.save('audio', a.id, { dbg: { v: 58, how: x.how, n: x.n, cut: x.cut, hit: me.hit, of: me.of, len: x.r.length, zn, dur: A.duration, rate: A.playbackRate, clk, cs: x.cs.map(c => [c.i, c.e, c.at]), u: me.us.map((u, i) => [u.a, Math.round(u.w * 100), u.k, Math.round(me.S[i] * 100)]), rms: [...x.r.slice(0, 3000)].map(v => Math.round(v * 1e5)) } });
  }
  // 聞こえている所を本文で押してもらい、色の時刻をそこに合わせる。adj = [[秒, ずれ]]。いちばん近い印のずれを使う
  let aim = 0; const tm = () => { const t = A.currentTime, L = al && S.audio(al.id)?.adj; if (!L?.length) return t; return t - L.reduce((b, x) => Math.abs(x[0] - t) < Math.abs(b[0] - t) ? x : b)[1]; };
  function aiming() { if (!here() || !al?.us) return toast('音読を始めてから押してください', 1); aim = Date.now(); if (A.paused) A.play(); C.ui(false); toast('いま聞こえている言葉を、本文で押してください'); }
  function spot(q) {
    if (!aim || Date.now() - aim > 3e4 || !al?.us || !here()) { aim = 0; return false; } const t = A.currentTime, a = S.audio(al.id), p = q?.d?._l?.i; let b = null;
    if (p != null) al.us.forEach((u, i) => { const L = u.r.map(k => Math.max(k.w, k.h)), W = L.reduce((n, x) => n + x, 0); let c = 0; u.r.forEach((k, j) => { const dx = Math.max(k.x - q.x, 0, q.x - k.x - k.w), dy = Math.max(k.y - q.y, 0, q.y - k.y - k.h), d = k.p === p ? dx + dy : 9, v = k.h > k.w, f = Math.max(0, Math.min(1, v ? (q.y - k.y) / k.h : (q.x - k.x) / k.w)); if (d < .03 && (!b || d < b.d)) b = { d, i, f: (c + f * L[j]) / W }; c += L[j]; }); });
    if (!b) { toast('文字の上を押してください', 1); return true; } aim = 0; const x = al.S[b.i] + b.f * (al.Z[b.i] - al.S[b.i]), d = Math.round((t - .4 * A.playbackRate - x) * 100) / 100;
    S.save('audio', a.id, { adj: [...(a.adj ?? []).filter(k => Math.abs(k[0] - t) > 20), [Math.round(t), d]].slice(-40) }); al.n = -1; al.key = null; al.follow = true; lit(); toast(Math.abs(d) < .3 ? 'ほぼ合っています' : `色を${Math.abs(d).toFixed(1)}秒${d > 0 ? '遅く' : '早く'}しました`); return true;
  }
  const pageNow = a => { if (al?.id !== a.id || !al.us) return pageAt(a); const u = al.us[Math.max(0, al.n)], f = Math.max(0, Math.min(1, (tm() - al.S[Math.max(0, al.n)]) / Math.max(.1, al.Z[Math.max(0, al.n)] - al.S[Math.max(0, al.n)]))) * u.w; let p = u.pp[0]?.[1] ?? a.from; for (const [w, q] of u.pp) if (w <= f) p = q; return p; };
  function lit() {
    const a = here(); if (!a) { if (al) { al = null; C.rd.setHot([]); } return; } if (al?.id !== a.id) { C.rd.setHot([]); prep(a); return; }
    if (al.us) { let x = 0, y = al.S.length - 1; const t = tm() + .05; while (x < y) { const m = (x + y + 1) >> 1; al.S[m] <= t ? x = m : y = m - 1; } const bw = opt().paint === 'w', s = al.us[x].sent, key = (bw ? 'w' + x : 's' + s); if (x !== al.n) al.n = x; if (key !== al.key) { al.key = key; const o = []; for (let i = x - 1; i >= 0 && al.us[i].sent === s; i--) o.push(...al.us[i].r); for (let i = x + 1; i < al.us.length && al.us[i].sent === s; i++) o.push(...al.us[i].r); C.rd.setHot(bw ? [...o, ...al.us[x].r.map(r => ({ ...r, on: 1 }))] : al.us.filter(u => u.sent === s).flatMap(u => u.r).map(r => ({ ...r, all: 1 }))); } }
    const p = pageNow(a), rd = C.rd; if (al.follow && !A.paused && (p < rd.cur || p > rd.last) && !$('dlg').open && !(al.want === p && Date.now() - al.at < 1500)) { al.want = p; al.at = Date.now(); p === rd.last + 1 ? rd.step(1) : rd.show(p); } const go = $('miniGo'); if (go) go.hidden = al.follow || p >= rd.cur && p <= rd.last;
  }
  setInterval(() => { if (now && (!A.paused || al)) lit(); }, 90);
  // 自分でめくったら追いかけるのをやめ、読んでいるページに戻ったらまた追いかける
  function turned(a, z) { const x = here(); if (!x || !al) return; const p = pageNow(x); al.follow = al.want != null && al.want >= a && al.want <= z || p >= a && p <= z; al.want = null; setTimeout(() => al && C.rd.setHot(C.rd.hot ?? []), 60); }
  async function read() {
    const b = C.book(), rd = C.rd; if (!b) return; if (here() && !A.paused) return A.pause(); const L = list().filter(x => x.book === b.id && has.has(x.id)), a = L.filter(x => x.from <= rd.last && x.to >= rd.cur).sort((x, y) => (now === y.id) - (now === x.id) || y.at - x.at)[0] ?? L.sort((x, y) => (x.done || 0) - (y.done || 0) || x.from - y.from)[0]; if (!a) return makeDlg();
    // 今見ているページの頭から。前に止めた所がこのページの中なら、その続きから
    const m = a.marks ?? [], s = m.find(([p]) => p >= rd.cur)?.[1] ?? 0, e = m.find(([p]) => p > rd.last)?.[1] ?? a.sec, inP = a.from <= rd.last && a.to >= rd.cur, pos = now === a.id ? A.currentTime : a.pos || 0; C.ui(false); al = al?.id === a.id ? Object.assign(al, { follow: true, n: -1, key: null }) : null; await play(a.id, true, !inP ? (a.done ? 0 : pos) : pos > s + 1 && pos < e - 2 && !a.done ? pos : s);
  }
  // ホームの「耳で聞く」
  let shown = '';
  // 音声1本分の行。押したときの動きは act
  const rows = (a, foot = () => '', bk) => a.map(x => { const on = now === x.id && !A.paused, r = x.done ? 0 : x.sec - (x.pos || 0), c = cover(x.book); return `<div class="er${x.done ? ' dn' : ''}"><button class="ep" ${has.has(x.id) ? `data-play="${x.id}"` : `data-get="${x.id}"`} ${getting.has(x.id) || !has.has(x.id) && !x.up ? 'disabled' : ''} aria-label="${has.has(x.id) ? (on ? '止める' : '再生') : '受け取る'}">${ic(has.has(x.id) ? (on ? 'pause' : 'play') : 'down')}</button>${c ? `<img src="${c}" alt="">` : ''}<div><b>${esc(x.title)}</b>${bk === false ? '' : `<small>${esc(x.bt)}</small>`}<small>${getting.has(x.id) ? '受け取っています…' : !has.has(x.id) ? (x.up ? `${mins(x.sec)}・この端末にはまだありません（${(x.size / 1e6).toFixed(1)}MB）` : '作った端末から、まだ送られていません') : x.done ? `聞き終えた・${mins(x.sec)}` : x.pos ? `あと${mins(r)}` : mins(x.sec)}${x.tier === 'light' ? '・軽い声' : ''}</small>${foot(x)}${has.has(x.id) && !x.up ? `<button class="link" data-up="${x.id}">iPhoneへ送り直す</button>` : ''}</div><button class="ghost" data-rm="${x.id}" aria-label="消す">${ic('x')}</button></div>`; }).join('');
  // 音声のある本・いま作っている本（ホームの「音読」の欄）
  function books() {
    const m = new Map(), put = id => { if (id && S.book(id) && !m.has(id)) m.set(id, []); return m.get(id); }; for (const x of list().sort((p, q) => q.at - p.at)) put(x.book)?.push(x); for (const v of onBooks()) put(v.book); put(job?.bid); put(run?.book);
    return [...m].map(([id, a]) => { const left = a.filter(x => !x.done).reduce((n, x) => n + x.sec - (x.pos || 0), 0), on = !!avOf(id)?.on; return { id, note: job?.bid === id ? (job.err ? '音声作りが止まりました' : `作っています（${job.n} / ${job.all}）`) : run?.book === id ? '作っています' : !a.length ? '用意しています' : `${left ? `あと${mins(left)}` : '聞き終えた'}${on ? '・続きも用意中' : ''}` }; });
  }
  // 「音読」の欄の本を押したとき：その本の音声の一覧
  function open(id) { const b = S.book(id); if (!b) return; const d = dlg(b.title, `<div id="erD" data-b="${id}"></div>`); d.onclick = act; inDlg(); show(); }
  function inDlg() {
    const e = $('erD'); if (!e || !$('dlg').open) return; const id = e.dataset.b, a = list().filter(x => x.book === id).sort((x, y) => (x.done || 0) - (y.done || 0) || x.from - y.from), j = job?.bid === id ? job : null, h = `${j ? `<div class="ej"><p>${j.err ? `音声作りが止まりました：${esc(j.err)}` : `「${esc(j.title)}」の音声を作っています（${j.n} / ${j.all}）`}</p>${j.err ? '<button data-e="x">閉じる</button>' : `<i><b style="width:${j.n / j.all * 100}%"></b></i>`}</div>` : run?.book === id ? `<div class="ej"><p>「${esc(run.title)}」を順に音声にしています。いま${run.p + 1}ページの文字を読んでいます</p></div>` : ''}${rows(a, undefined, false) || (j || run?.book === id ? '' : '<p class="sub">音声を用意しています。できると、ここに出ます。</p>')}<p class="sub">新しく作るときは、本を開いて「耳で聞く」のボタンから作れます。</p><div class="acts"><button data-info="${id}">本の情報</button></div>`;
    if (e._h !== h) { e._h = h; e.innerHTML = h; }
  }
  async function show() {
    const ks = await S.keys('blobs', IDBKeyRange.bound('a:', 'a:\uffff')); has.clear(); for (const k of ks) has.add(k.slice(2)); for (const k of ks) if (!S.audio(k.slice(2))) { S.del('blobs', k); S.del('blobs', 'y:' + k.slice(2)); } btn();
    let a = list().sort((x, y) => (x.done || 0) - (y.done || 0) || (y.pos > 0) - (x.pos > 0) || (x.book === y.book ? x.from - y.from : y.at - x.at)); box.hidden = !a.length && !job && !run && !onBooks().length; stateOnce();
    // 自動で用意している本は、次に聞く1本だけ出す
    const av = new Map(onBooks().map(v => [v.book, v])), inf = new Map(); for (const [id] of av) { const bk = S.book(id), L = a.filter(x => x.book === id && !x.done && x.to >= (bk.page || 0)).sort((x, y) => x.from - y.from); inf.set(id, { first: L[0]?.id, rest: L.slice(1).reduce((n, x) => n + x.sec - (x.pos || 0), 0), n: a.filter(x => x.book === id).length, bk }); }
    const all = a, hero = C.hero(); for (const id of [...av.keys()]) if (id !== hero) av.delete(id); const jb = job?.bid === hero ? job : null, rb = run?.book === hero ? run : null; a = a.filter(x => x.book === hero);   // ホームに出すのは、上に大きく出ている本の音声だけ
    box.hidden = !a.length && !jb && !rb && !av.size; a = a.filter(x => !av.has(x.book) || opened.has(x.book) || inf.get(x.book).first === x.id).sort((x, y) => (av.has(y.book) && inf.get(y.book).first === y.id) - (av.has(x.book) && inf.get(x.book).first === x.id)); const foot = x => { const f = av.has(x.book) && inf.get(x.book); return f && f.first === x.id ? `<small>${f.rest ? `このあと${mins(f.rest)}ほど用意ずみ` : '続きを用意しています'}</small>${f.n > 1 ? `<button class="link" data-all="${x.book}">${opened.has(x.book) ? '1本だけにする' : `全部の回（${f.n}本）`}</button>` : ''}` : ''; };
    const h = `${a.length || jb || rb || av.size ? '<h2>耳で聞く</h2>' : ''}${[...av].filter(([id]) => !inf.get(id).first).map(([id]) => `<div class="ej"><p>「${esc(inf.get(id).bk.title)}」の続きの音声を用意しています。できると、ここに出ます。</p></div>`).join('')}${avErr && av.size ? `<p class="err">${esc(avErr)}</p>` : ''}${rb && !jb ? `<div class="ej"><p>「${esc(rb.title)}」を順に音声にしています。いま${rb.p + 1}ページの文字を読んでいます（${rb.z + 1}ページまで）</p></div>` : ''}${jb ? `<div class="ej"><p>${jb.err ? `「${esc(jb.title)}」の音声作りが止まりました：${esc(jb.err)}` : `「${esc(jb.title)}」の音声を作っています（${jb.n} / ${jb.all}）`}</p>${jb.err ? '<p class="sub">もう一度作ると、できた所の続きから始まります。</p><button data-e="x">閉じる</button>' : `<i><b style="width:${jb.n / job.all * 100}%"></b></i>`}</div>` : ''}${rows(a, foot)}`;
    if (h !== shown) { shown = h; box.innerHTML = h; } bar(); C.earList(); inDlg(); live();
    // 聞いていない音声は、ホームを開いたときに受け取っておく
    if (navigator.onLine && cfg.get('in', 0)) { const g = [...all].sort((x, y) => x.book === y.book ? x.from - y.from : 0).find(x => x.up && !x.done && x.to >= (S.book(x.book)?.page || 0) && !has.has(x.id) && !tried.has(x.id)); if (g && !getting.size) { tried.add(g.id); fetchOne(g.id, true); } }
  }
  const tried = new Set(), opened = new Set(); let avErr = '', asked = 0;
  // 自動で用意している音声の様子
  const why = (st, id) => { const J = st.jobs.filter(j => !id || j.book === id), bad = J.find(j => j.state === 'err'), w = J.find(j => j.state === 'wait'); if (w && st.used[w.tier] + w.chars > st.max[w.tier]) return '今月の無料枠を使い切ったので、続きの音声は来月になったら作ります。'; if (bad) return `「${bad.title}」の音声を作れませんでした：${bad.err || ''}`; return ''; };
  async function avLine(id) { try { const st = await C.Ah().state(), v = avOf(id), J = st.jobs.filter(j => j.book === id), n = list().filter(x => x.book === id && !x.done).reduce((s, x) => s + x.sec - (x.pos || 0), 0); return why(st, id) || `${n ? `${mins(n)}ほど用意ずみ。` : ''}${J.some(j => j.state === 'making') ? 'いま続きを作っています。' : ''}${v?.eof ? '本の最後まで文字を預けました。' : `${v?.next ?? 0}ページまで文字を預けました。${await ocrHas() || (C.pdf() && (await S.get('blobs', `t:${id}:${v?.next}`)) != null) ? '' : '文字の情報がない本は、読み取りのデータ（約55MB）がこの端末に入ると先へ進みます。'}`}`; } catch (e) { return e.message; } }
  function stateOnce() { if (!onBooks().length) { avErr = ''; return; } if (!navigator.onLine || !cfg.get('in', 0) || Date.now() - asked < 6e5) return; asked = Date.now(); C.Ah().state().then(st => { const s = why(st); if (s !== avErr) { avErr = s; show(); } }).catch(() => {}); }
  // 読む画面の「音読」ボタン。この本の音声があるときだけ出す
  function btn() { const b = C.book(), h = !!b && list().some(x => x.book === b.id && has.has(x.id)); $('rRead').hidden = !h; const on = !!here() && !A.paused; $('rRead').innerHTML = `${ic(on ? 'pause' : 'play')}${on ? '止める' : '音読'}`; }
  function bar() {
    btn();
    const m = $('mini'), a = now && S.audio(now); m.hidden = !a; document.body.classList.toggle('hasmini', !!a); if (!a) return; if (!m.firstChild) m.innerHTML = `<button data-m="b" aria-label="15秒もどる">−15</button><button data-m="p"></button><button data-m="f" aria-label="30秒すすむ">+30</button><div><b></b><input type="range" min="0" step="1" aria-label="再生の位置"><small></small></div><button data-m="g" id="miniGo" hidden>読んでいる所へ</button><button data-m="s" id="miniFix" hidden>色を合わせる</button><button data-m="w" id="miniW" hidden></button><button data-m="r"></button><button data-m="x" aria-label="閉じる">${ic('x')}</button>`;
    m.querySelector('[data-m=p]').innerHTML = ic(A.paused ? 'play' : 'pause'); m.querySelector('[data-m=p]').setAttribute('aria-label', A.paused ? '再生' : '止める'); m.querySelector('b').textContent = a.title; const r = m.querySelector('input'), t = drag ?? A.currentTime; r.max = Math.floor(A.duration || a.sec); if (drag == null) r.value = t; m.querySelector('small').textContent = `${hms(t)} / ${hms(A.duration || a.sec)}　${pageAt(a) + 1}ページ`; m.querySelector('[data-m=r]').textContent = opt().rate + '倍'; $('miniFix').hidden = $('miniW').hidden = !here(); $('miniW').textContent = opt().paint === 'w' ? '色：細かく' : '色：一文ずつ';
    try { if (A.duration) navigator.mediaSession?.setPositionState?.({ duration: A.duration, position: Math.min(A.currentTime, A.duration), playbackRate: A.playbackRate }); } catch {}
  }
  let drag = null; $('mini').addEventListener('input', e => { drag = +e.target.value; bar(); }); $('mini').addEventListener('change', e => { A.currentTime = +e.target.value; drag = null; bar(); });
  $('mini').addEventListener('click', e => { const k = e.target.closest('[data-m]')?.dataset.m; if (k === 's') return aiming(); if (k === 'w') { setOpt({ paint: opt().paint === 'w' ? 's' : 'w' }); bar(); return lit(); } if (k === 'g' && al) { al.follow = true; lit(); } if (k === 'b') skip(-15); if (k === 'f') skip(30); if (k === 'p') A.paused ? A.play() : A.pause(); if (k === 'r') { const R = [1, 1.2, 1.4, 1.6, 1.8, 2, .8], v = R[(R.indexOf(opt().rate) + 1) % R.length]; setOpt({ rate: v }); A.playbackRate = v; bar(); } if (k === 'x') { stop(); lit(); show(); } });
  async function act(e) {
    const t = e.target.closest('button'), d = t?.dataset; if (!d) return; if (d.info) return C.info(d.info); if (d.play) { if (now === d.play && !A.paused) A.pause(); else play(d.play); } if (d.all) { opened.has(d.all) ? opened.delete(d.all) : opened.add(d.all); show(); } if (d.get) fetchOne(d.get); if (d.e) { job = null; show(); } if (d.up) { t.disabled = true; upload(d.up).then(() => toast('送りました'), x => toast(x.message, 1)).finally(show); }
    if (d.rm) { const a = S.audio(d.rm); dlg('音声を消す', `<p>「${esc(a.title)}」の音声を、全部の端末から消します。本と読んだ記録は残ります。</p><div class="acts"><button class="danger" id="erY">消す</button></div>`); $('erY').onclick = async () => { shut(); if (now === a.id) stop(); await S.save('audio', a.id, { deleted: true }); await S.del('blobs', 'a:' + a.id); if (a.up) api({ action: 'del', id: a.id }, FN).catch(() => {}); show(); }; }
  }
  box.addEventListener('click', act);
  // 再生をやめて片づける。聞いた所は残す
  function stop() { A.pause(); keep(); now = heard = null; A.removeAttribute('src'); A.load(); if ('mediaSession' in navigator) navigator.mediaSession.metadata = null; }
  // 別の本を開いたら、前の本の音声は片づける
  function enter(id) { const a = now && S.audio(now); if (!a || a.book === id) return; const on = !A.paused; stop(); show(); if (on) toast(`「${a.bt.slice(0, 20)}」の音声を止めました。続きはホームから聞けます`); }
  new ResizeObserver(() => document.body.style.setProperty('--mini', $('mini').offsetHeight + 'px')).observe($('mini'));
  // 本を閉じるとき
  function close() { if (here()) A.pause(); al = null; C.rd.setHot([]); }
  // ストレージの画面から消すとき（クラウドの本体は、もう消してある）
  async function drop(id) { if (now === id) stop(); if (S.audio(id)) await S.save('audio', id, { deleted: true }); await S.del('blobs', 'a:' + id); show(); }
  return { books, open, drop, synced, read, turned, close, enter, btn, show, makeDlg, busy: () => run || job && !job.err, playing: () => !A.paused, state: () => al, ct: () => A.currentTime, spot };
}
