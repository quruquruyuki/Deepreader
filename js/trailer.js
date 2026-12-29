// 読む前の「予告編」5枚と、読み終わった後の「答え合わせ」5枚。
// 本の文字を12,000字くらいずつ関数 deepbook-trailer に渡して要点を拾い（安いAI）、最後まで来たら予告編を作る。答え合わせは読み終えたときに、同じ要点から作る
import * as S from './store.js';
import * as O from './ocr.js';
import { openPdf, pageText, look } from './pdf.js';
import { page } from './ahead.js';
import { hush } from './calm.js';
import { clean } from './ear.js';
const FAST = 'deepbook-trailer-scan', IMGS = 10, SIDE = 3;   // はやく作るとき：1回に見せるページの画像の数と、同時に頼む数
const FN = 'deepbook-trailer', key = b => 'tr-' + b, PART = 12000;
export const of = b => { const r = S.items.get(key(b)); return r && !r.data.deleted ? r.data : null; };
export function trailer(C) {
  const { $, esc, api, toast } = C, box = $('trail');
  let act = false, now = null, view = null;   // now：いま進めている本 {id, p, say}
  const save = (id, p) => S.save('trailer', key(id), p), fresh = () => { if (view?.wait) draw(); let same = true; for (const w of document.querySelectorAll('[data-trb]')) if (w.dataset.s !== mode(w.dataset.trb)) same = false; if (same && document.querySelector('[data-trb]')) return void tick(); C.changed?.(); };
  // 進み具合が変わっただけのときは、文字だけを書きかえる（ホームを作り直すと画面がピクッと動くため）
  const mode = id => { const v = of(id); return !v ? '' : v.pre ? (S.book(id)?.status === 'done' ? 'post' : 'pre') : v.err ? 'err' : v.on ? v.fast ? 'fast' : 'slow' : 'off'; }, said = new Map();
  async function tick() { for (const w of document.querySelectorAll('[data-trb]')) { const id = w.dataset.trb, e = w.querySelector('[data-trs]'); if (!S.book(id)) { w.remove(); continue; } if (w.dataset.s !== mode(id)) { w.outerHTML = card(id); continue; } if (!e) continue; const t = await say(id); if (t) { said.set(id, t); if (e.isConnected && e.textContent !== t) e.textContent = t; } } }

  // ── 作る ──
  const slow = id => { const v = of(id); return v?.on && !v.fast; };   // 途中で「はやく作る」に切り替えたら、文字の読み取りはやめる
  async function feed(id, P, { go, ocr, note }) {
    const n = P.numPages;
    while (of(id)?.next < n) {
      const v = of(id); if (!v.on || v.fast || !go()) return 'stop'; const ps = []; let i = v.next, len = 0;
      while (i < n && len < PART) { if (!go() || !slow(id)) return 'stop'; const p = await page(id, P, i, ocr(i), note); if (!p) return 'wait'; ps.push(p); len += p.text.replace(/\s/g, '').length; i++; if (now) now.p = i; }
      const pages = clean(ps).filter(x => x.t).map(x => ({ p: x.p + 1, t: x.t })), b = S.book(id); if (!b || !slow(id)) return 'stop';
      let r = { notes: [], yen: 0 }; if (pages.reduce((s, x) => s + x.t.length, 0) > 80) r = await api({ action: 'digest', title: b.title, pages }, FN);
      const w = of(id); if (w?.on && !w.fast && w.next === v.next) await save(id, { notes: [...(w.notes ?? []), ...r.notes], next: i, yen: (w.yen || 0) + r.yen, err: '', tries: 0 }); fresh();
    }
    return build(id, now);
  }
  const joining = new Set();
  async function build(id, now) {
    if (joining.has(id)) return 'stop'; joining.add(id); try { return await built(id, now); } finally { joining.delete(id); }
  }
  async function built(id, now) {
    const v = of(id), b = S.book(id); if (!v?.on || v.pre || !b) return 'stop'; if (now) now.say = '予告編を組み立てています';  fresh();
    const { pre, yen } = await api({ action: 'pre', title: b.title, author: b.author, toc: (b.guide?.toc ?? []).map(t => t.title), notes: v.notes }, FN); if (!of(id)?.on) return 'stop';
    await save(id, { pre, on: false, err: '', tries: 0, yen: (of(id).yen || 0) + yen, preAt: Date.now() }); C.renew(id);
    C.sync(); fresh(); if (!view) toast(`「${b.title.slice(0, 20)}」の予告編ができました`); return 'done';
  }
  // はやく作る：ページの画像をそのままAIに見せる。端末の中の文字読み取りを待たない。本を読んでいる間も進む
  let quick = null; const nap = t => new Promise(o => setTimeout(o, t));
  // 予告編のために先に見るページ：「はじめに」のあたり・途中から均等に3ページずつ10か所・「おわりに」のあたり。薄い本は全部
  const plan = n => { if (n <= 70) return [...Array(n).keys()]; const q = new Set(), put = (a, z) => { for (let i = a; i <= z; i++) q.add(i); }; put(1, 22); put(n - 14, n - 5); for (let k = 0; k < 10; k++) { const a = Math.round(23 + (n - 15 - 23 - 3) * (k + .5) / 10); put(a, a + 2); } return [...q].sort((x, y) => x - y); };
  const restOf = (v, n) => { const had = new Set(v.look); return Array.from({ length: n - v.next }, (_, k) => v.next + k).filter(i => !had.has(i)); };
  // Q：見るページの並び。i 番目から、1回に頼む分をまとめる
  async function part(id, P, Q, i, go) {
    const pages = []; let imgs = 0, len = 0;
    while (i < Q.length && imgs < IMGS && len < PART) {
      await hush(); if (!go()) return null; const x = Q[i];
      let t = await pageText(P, x).catch(() => ''); if (t.length < 6) t = await S.get('blobs', `t:${id}:${x}`);
      if (t == null) { pages.push({ p: x + 1, img: await look(P, x) }); imgs++; await nap(30); } else { const s = clean([{ p: x, text: t }])[0]?.t ?? ''; if (s) pages.push({ p: x + 1, t: s }); len += s.length; } i++;
    }
    return { pages, imgs, len, next: i };
  }
  // k：どこまで進んだかを入れる名前（ln＝予告編の分、rn＝残りの分）
  async function rush(id, P, Q, k, side, go) {
    const done = new Map(), run = new Set(), at0 = of(id)[k] || 0; let i = at0, bad = null, seq = Promise.resolve(); quick = { id, k, p: i, from: i, t0: Date.now(), n: Q.length };
    // できた分から、順に保存する（途中で止まっても、そこから続けられる）
    const keep = () => { seq = seq.then(async () => { for (let v; (v = of(id)) && done.has(v[k] || 0);) { const d = done.get(v[k] || 0); done.delete(v[k] || 0); await save(id, { notes: [...(v.notes ?? []), ...d.notes], [k]: d.next, yen: (v.yen || 0) + d.yen, err: '', tries: 0 }); if (quick) quick.p = d.next; } fresh(); }); return seq; };
    while (i < Q.length && !bad && go()) {
      const c = await part(id, P, Q, i, go); if (!c) break; const at = i; i = c.next;
      const ask = async n => { try { if (!c.imgs && c.len < 80) return { notes: [], yen: 0 }; return await api({ ...(c.imgs ? {} : { action: 'digest' }), title: S.book(id)?.title ?? '', pages: c.pages }, c.imgs ? FAST : FN); } catch (e) { if (!n || !go() || /ログイン/.test(e.message)) throw e; await nap(4000); return ask(n - 1); } };
      const job = ask(2).then(r => { done.set(at, { notes: r.notes, yen: r.yen, next: c.next }); return keep(); }).catch(e => { bad ??= e; }).finally(() => { c.pages.length = 0; run.delete(job); }); run.add(job); if (run.size >= side) await Promise.race(run);
    }
    await Promise.all(run); await seq; if (bad) throw bad; return (of(id)?.[k] || 0) >= Q.length && go();
  }
  // 残りのページは答え合わせにしか使わないので、本を半分読んだころ（か、答え合わせを開いたとき）に見る
  let force = null; const part2 = v => { const b = S.book(v.book); return !!(b && v.pre && v.look && !v.full && !v.post && (force === v.book || C.rest() && !(v.rt >= 3) && (b.status === 'done' || (b.page + 1) >= b.pages * .5))); };
  async function fast() {
    if (quick || !navigator.onLine || !C.ready() || C.halt()) return; quick = {}; let id, lock, P, rest;
    try {
      const L = [...S.items.values()].filter(r => r.kind === 'trailer' && !r.data.deleted && S.book(r.data.book) && (r.data.on && r.data.fast && !r.data.pre && !(r.data.tries >= 3) || part2(r.data))).map(r => r.data).sort((a, b) => (b.book === force) - (a.book === force) || !!a.pre - !!b.pre || a.at - b.at); if (!L.length) return;
      const have = new Map((await S.all('files')).map(f => [f.id, f])); let v = L.find(v => have.has(v.book)); if (!v) return;
      id = v.book; rest = !!v.pre; lock = await navigator.wakeLock?.request('screen').catch(() => null); P = await openPdf(id, have.get(id).size); const n = P.numPages, on = () => !C.halt() && navigator.onLine;
      if (rest) { if (await rush(id, P, restOf(v, n), 'rn', SIDE, () => { const w = of(id); return !!w && part2(w) && on(); })) await save(id, { full: true, notes: [...of(id).notes].sort((a, b) => a.p - b.p) }); return; }
      if (!v.look) { await save(id, { look: plan(n).filter(i => i >= (v.next || 0)), ln: 0 }); v = of(id); }
      if (await rush(id, P, v.look, 'ln', 6, () => { const w = of(id); return !!w?.on && w.fast && on(); })) { if (!restOf(of(id), n).length) await save(id, { full: true }); await build(id, quick); }
    } catch (e) { console.warn('trailer fast', e); const v = id && of(id); if (v && navigator.onLine && !document.hidden && !/つながっていません/.test(e.message)) { if (rest) await save(id, { rt: (v.rt || 0) + 1 }); else if (v.on) await save(id, { err: e.message, tries: (v.tries || 0) + 1 }); } fresh(); if (rest && force === id) throw e; } finally { quick = null; P?.destroy(); lock?.release().catch(() => {}); }
  }
  // 本棚では足りない文字を読みながら、読む画面では開いている本の読み取りずみの分だけ進める
  async function all() {
    if (act || !navigator.onLine || !C.ready()) return; act = true; let id, lock;
    try {
      const cur = C.cur(), have = new Map((await S.all('files')).map(f => [f.id, f])), L = [...S.items.values()].filter(r => r.kind === 'trailer' && r.data.on && !r.data.fast && !r.data.deleted && !(r.data.tries >= 3) && have.has(r.data.book) && S.book(r.data.book)).map(r => r.data).sort((a, b) => a.at - b.at);
      if (cur) { const v = L.find(v => v.book === cur.id); if (v) { id = v.book; now = { id, p: v.next }; await feed(id, C.pdf(), { ocr: i => i < C.rd.cur, go: () => C.cur()?.id === id }); } return; }
      const can = !S.cfg.get('ahOff', 0);
      for (const v of L) { let P; id = v.book; const go = () => !C.cur() && !C.busy(); if (!go()) break; now = { id, p: v.next }; try { P = await openPdf(id, have.get(id).size); const n = P.numPages, tl = (S.book(id)?.title ?? '').slice(0, 24); if (can) { S.cfg.set('ahRun', 1); lock ??= await navigator.wakeLock?.request('screen').catch(() => null); } await feed(id, P, { ocr: () => can, go, note: i => { C.note(`「${tl}」の予告編を作るため、文字を読んでいます（${i + 1} / ${n}ページ）`); if (now) now.p = i; } }); } finally { S.cfg.set('ahRun', 0); P?.destroy(); C.note(''); } }
    } catch (e) { console.warn('trailer', e); const v = id && of(id); if (v?.on && navigator.onLine) await save(id, { err: e.message, tries: (v.tries || 0) + 1 }); fresh(); } finally { act = false; now = null; lock?.release().catch(() => {}); }
  }
  async function start(id, q) { const v = of(id); await save(id, { book: id, on: true, fast: q ?? !!v?.fast, next: v?.next || 0, notes: v?.notes ?? [], at: Date.now(), err: '', tries: 0, deleted: false }); C.sync(); fresh(); of(id).fast ? fast() : all(); }
  const stop = id => save(id, { on: false });
  const drop = id => of(id) ? save(id, { deleted: true, on: false, next: 0, notes: [], pre: null, post: null, look: null, ln: 0, rn: 0, full: false }) : null;
  // 今の様子を1文で
  async function say(id) {
    const v = of(id), b = S.book(id); if (!v || !b) return ''; if (v.err) return `止まりました：${v.err}`; if (now?.id === id && now.say || quick?.id === id && quick.say) return '予告編を組み立てています（1分ほど）'; if (!v.on) return '';
    if (v.fast) return `AIが「はじめに」や途中のページを見ています（${v.ln || 0} / ${v.look?.length ?? '…'}ページ）。1分ほどで出ます`;
    const n = Math.max(v.next, now?.id === id ? now.p : 0, (await S.texts(id)).size), tool = await O.has(), own = v.next > 0;
    return n >= b.pages ? '本の要点を拾っています' : !tool && !own ? '文字の読み取りデータ（約55MB）を受け取ると、進みます（設定から）' : `本の文字を読んでいます（${Math.min(n, b.pages)} / ${b.pages}ページ）`;
  }
  const PRE = 8, late = b => Math.max(0, Math.round((b.pages - 62) * .05));   // 料金の目安（円）。予告編と、残りのページ。文字が入っている本はこれより安い
  // 案内や本の情報に置くひとかたまり
  function card(id) {
    if (!S.book(id)) return '';
    const v = of(id), b = S.book(id), post = v?.pre && b.status === 'done';
    const inner = v?.pre ? `<div class="acts"><button class="primary grow" data-tr="pre">予告編を見る</button>${post ? `<button class="grow" data-tr="post">答え合わせ</button>` : ''}</div>` : v?.on || v?.err ? `<p class="sub" data-trs>${esc(v.err ? `止まりました：${v.err}` : said.get(id) ?? '用意しています…')}</p><div class="acts">${v.err ? '<button data-tr="go">もう一度やってみる</button>' : ''}${!v.fast ? `<button class="primary" data-tr="quick">はやく作る（1分ほど・約${PRE}円）</button>` : ''}<button data-tr="no">やめる</button></div>` : `<p class="sub">読む前に見る5枚を、1分ほどで作ります。AIが見るのは「はじめに」「おわりに」と、途中の30ページほどです。</p><div class="acts"><button class="primary" data-tr="quick">予告編を作る（約${PRE}円）</button></div>${late(b) ? `<p class="sub">残りのページは答え合わせに使います。本を半分読んだころに見ます（約${late(b)}円）。</p>` : ''}`;
    if (v && !v.pre) setTimeout(tick, 0);
    return `<div class="trb" data-trb="${id}" data-s="${mode(id)}"><b>予告編</b>${inner}</div>`;
  }
  document.addEventListener('click', async e => { const t = e.target.closest('[data-tr]'); if (!t) return; const w = t.closest('[data-trb]'), id = w.dataset.trb, k = t.dataset.tr; if (k === 'pre' || k === 'post') { C.shut(); return open(id, k); } t.disabled = true; if (k !== 'no') { await start(id, k === 'quick' ? true : k === 'slow' ? false : undefined); toast('用意を始めました。できたら知らせます'); } else await stop(id); if (w.isConnected) w.outerHTML = card(id); });
  setInterval(() => { if (!document.hidden) tick(); }, 3000);

  // ── 見る ──
  // 大きな字は、言葉の途中で行が変わらないように、文節らしい所にだけ切れ目を入れる
  const seg = globalThis.Intl?.Segmenter ? new Intl.Segmenter('ja', { granularity: 'word' }) : null;
  const ph = s => { if (!seg) return esc(s); let o = '', was = ''; for (const { segment: w } of seg.segment(s)) { if (was && !/^[ぁ-んー、。，．！？」』）〜%]+$/.test(w) && !/[「『（]$/.test(was) && !(/[ァ-ヶー]$/.test(was) && /^[ァ-ヶー]/.test(w)) && !(/[一-龥0-9０-９]$/.test(was) && /^[一-龥0-9０-９]/.test(w))) o += '<wbr>'; o += esc(w); was = w; } return `<span class="kp">${o}</span>`; };
  const pgs = (id, p) => p ? `<button class="tpp" data-p="${p - 1}">${C.label(id, p - 1)}ページ</button>` : '';
  // この本で分かること（答えのページが本にあるものだけ）。選んだものを、読む目的（book.question）にする
  const goals = (id, v) => v.pre.gains.map((x, i) => `<button data-g="${i}" aria-pressed="${S.book(id).question === x.t}">${ph(x.t)}</button>`).join('');
  async function choose(id, i) { await S.save('book', id, { question: of(id).pre.gains[i].t }); await save(id, { goal: i }); C.renew(id); C.sync(); }
  const goal = id => { const b = S.book(id), q = b?.question; return q && of(id)?.pre && !(b.guide?.questions ?? []).includes(q) ? q : ''; };   // 目次だけから作った前の問いは、本に答えがあるとは限らないので使わない
  // 本を開いたとき、本文の上に読む目的を数秒だけ出す（待たせない・めくるじゃまをしない）
  function greet(id) {
    const q = goal(id); if (!q) return; $('greet')?.remove(); const d = document.createElement('div'); d.id = 'greet'; d.setAttribute('role', 'status'); d.innerHTML = `<small>読む目的</small>${ph(q)}`; $('reader').append(d);
    setTimeout(() => { d.classList.add('off'); setTimeout(() => d.remove(), 400); }, 4000);
  }
  function preSlides(id, v) {
    const p = v.pre, b = S.book(id), u = C.cover(id), pk = v.picks ?? [];
    return [
      `<div class="t1">${u ? `<img src="${u}" alt="">` : ''}<div><h2>${ph(p.big.q)}</h2><p>${esc(p.big.s)}</p><p class="tbk">${esc(b.title)}${b.author ? `<br>${esc(b.author)}` : ''}</p></div></div>`,
      `<h3>この本に書いてあること</h3><ol class="tl">${p.shocks.map(x => `<li>${ph(x.t)}</li>`).join('')}</ol><p class="tn">なぜそうなるのかは、本の中にあります。</p>`,
      `<h3>この本で分かること。何を知るために読む？</h3><div class="tq goal">${goals(id, v)}</div><p class="tn">1つ選ぶと、それが読む目的になります。答えは、必ずこの本の中にあります。</p>`,
      `<h3>こんな場面、ありませんか</h3>${p.you.map(x => `<div class="ty"><h4>${ph(x.s)}</h4><p>${esc(x.t)}</p></div>`).join('')}`,
      `<h3>先に、答えを予想する</h3>${p.quiz.map((q, i) => `<div class="tq"><p>${esc(q.q)}</p><div>${q.o.map((o, j) => `<button data-q="${i}" data-o="${j}" aria-pressed="${pk[i] === j}">${esc(o)}</button>`).join('')}</div></div>`).join('')}<p class="tn">当たりかどうかは、読み終わった後の答え合わせで分かります。</p>${goal(id) ? '' : '<p class="tn">読む目的は、3枚目で選べます。</p>'}<div class="ta"><button class="go" data-k="read">${b.page > 0 && b.status !== 'done' ? '続きから読む' : '1ページ目から読む'}</button><button data-k="toc">目次を見る</button></div>`,
    ];
  }
  function postSlides(id, v) {
    const p = v.pre, a = v.post, pk = v.picks ?? [], ans = p.quiz.filter((_, i) => pk[i] != null).length, hit = p.quiz.filter((q, i) => pk[i] === q.a).length, ms = S.marks(id).filter(m => m.text).slice(0, 4);
    return [
      `<h3>予想の答え合わせ</h3>${ans ? `<p class="tz"><b>${hit}</b> / ${p.quiz.length}問 当たり</p>` : '<p class="tn">予想はまだ選んでいませんでした。答えはこちらです。</p>'}${p.quiz.map((q, i) => `<div class="tr"><p>${esc(q.q)}</p><p class="ok">${esc(q.o[q.a])}</p>${pk[i] != null && pk[i] !== q.a ? `<p class="no">あなたの予想：${esc(q.o[pk[i]])}</p>` : ''}<p class="tw">${esc(q.w)}${pgs(id, q.p)}</p></div>`).join('')}`,
      `${a.mine ? `<h3>読む目的：${ph(a.mine.q)}</h3><h2>${ph(a.mine.s)}</h2><p class="lg">${esc(a.mine.l)}${a.mine.p.map(x => pgs(id, x)).join('')}</p><div class="ty"><h4>${ph(p.big.q)}</h4><p><b>${esc(a.s)}</b></p><p>${esc(a.l)}</p></div>` : `<h3>${ph(p.big.q)}</h3><h2>${ph(a.s)}</h2><p class="lg">${esc(a.l)}</p>`}${a.because.map(x => `<p class="tw">${esc(x.t)}${pgs(id, x.p)}</p>`).join('')}`,
      `<h3>あの話の種明かし</h3>${p.shocks.map(x => `<div class="tr"><p class="ok">${esc(x.t)}</p><p class="tw">${esc(x.r)}${pgs(id, x.p)}</p></div>`).join('')}`,
      `<h3>覚えておきたいこと</h3><ol class="tl sm">${a.keys.map(x => `<li>${ph(x.t)}${pgs(id, x.p)}</li>`).join('')}</ol>${ms.length ? `<h3 class="t2">あなたが線を引いた所</h3>${ms.map(m => `<p class="tm">${esc(m.text.slice(0, 90))}${m.text.length > 90 ? '…' : ''}${pgs(id, m.page + 1)}</p>`).join('')}` : ''}`,
      `<h3>明日からやること</h3><h2>${ph(a.act.t)}</h2><p class="lg">${esc(a.act.n)}</p><p class="tn">${esc(a.act.w)}</p><div class="ta"><button class="go" data-k="note">読書ノートを作る</button><button data-k="x">閉じる</button></div>`,
    ];
  }
  const kids = () => [...box.querySelectorAll('.ts')], pos = () => { const t = $('trS'); return t ? Math.round(t.scrollLeft / t.clientWidth) : 0; };
  function mark() { const n = kids().length, i = pos(); box.querySelectorAll('.td i').forEach((d, j) => d.classList.toggle('in', j <= i)); $('trP').disabled = i <= 0; $('trN').disabled = i >= n - 1; $('trC').textContent = `${i + 1} / ${n}`; kids().forEach((s, j) => { s.inert = j !== i; if (j === i) s.classList.add('in'); }); }
  const to = i => { const t = $('trS'); t.scrollTo({ left: i * t.clientWidth, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); };
  function draw() {
    const { id, k } = view, v = of(id); if (!v?.pre) return close(); const a = k === 'pre' ? preSlides(id, v) : v.post ? postSlides(id, v) : null; view.wait = !a;
    box.className = k; box.innerHTML = `<header><b>${k === 'pre' ? '予告編' : '答え合わせ'}</b><button data-k="x" aria-label="閉じる">閉じる</button></header>${a ? `<div id="trS">${a.map(h => `<section class="ts"><div>${h}</div></section>`).join('')}</div><footer><button id="trP" data-k="p">前へ</button><div class="td" aria-hidden="true">${a.map(() => '<i></i>').join('')}</div><span id="trC"></span><button id="trN" data-k="n">次へ</button></footer>` : `<div class="tg"><p>${view.err ? esc(view.err) : v.look && !v.full ? `残りのページをAIが見ています（${v.rn || 0} / ${restOf(v, S.book(id).pages).length}ページ）。1〜3分かかります。閉じても進みます。` : '読み終えたので、答え合わせを作っています。30秒ほどかかります。'}</p>${view.err ? '<div class="ta"><button class="go" data-k="again">もう一度作る</button><button data-k="note">読書ノートへ</button></div>' : '<div class="tk"><i></i></div>'}</div>`}`;
    if (a) { let f; $('trS').onscroll = () => { cancelAnimationFrame(f); f = requestAnimationFrame(() => view && $('trS') && mark()); }; mark(); }
  }
  async function open(id, k = 'pre') { if (!of(id)?.pre) return; view = { id, k }; box.hidden = false; box.className = k; C.dark(true); draw(); if (k === 'pre' && !of(id).seen) save(id, { seen: Date.now() }); if (k === 'post' && !of(id).post) await makePost(id); C.changed?.(); }
  const making = new Set();
  async function makePost(id) {
    if (making.has(id)) return; making.add(id); const v = of(id), b = S.book(id); if (view) { view.err = ''; draw(); }
    try {
      if (v.look && !v.full && await S.get('files', id)) { force = id; try { for (let n = 0; n < 400 && !of(id).full; n++) { if (!navigator.onLine) throw new Error('インターネットにつながっていません'); if (quick || document.hidden) { await nap(500); continue; } await fast(); if (!of(id).full) await nap(500); } } finally { force = null; } }
      const { post, yen } = await api({ action: 'post', title: b.title, question: goal(id), pre: { big: v.pre.big }, notes: of(id).notes, marks: S.marks(id).filter(m => m.text).map(m => ({ text: m.text, memo: m.memo })) }, FN); await save(id, { post, yen: (of(id).yen || 0) + yen, postAt: Date.now() }); C.sync(); if (view?.id === id) draw(); else toast('答え合わせができました'); }
    catch (e) { if (view?.id === id) { view.err = `作れませんでした：${e.message}`; draw(); } else toast(e.message, 1); } finally { making.delete(id); }
  }
  function close() { view = null; box.hidden = true; box.innerHTML = ''; C.dark(false); }
  box.addEventListener('click', async e => {
    const t = e.target.closest('button'); if (!t || !view) return; const { id, k: w } = view, d = t.dataset;
    if (d.q) { const pk = [...(of(id).picks ?? [])]; pk[+d.q] = +d.o; await save(id, { picks: Array.from({ length: of(id).pre.quiz.length }, (_, i) => pk[i] ?? null) }); t.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === t)); return; }
    if (d.g) { await choose(id, +d.g); t.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === t)); return; }
    if (d.p) { close(); return C.go(id, +d.p); }
    if (d.k === 'n') to(pos() + 1); if (d.k === 'p') to(pos() - 1); if (d.k === 'x') close(); if (d.k === 'again') makePost(id);
    if (d.k === 'note') { close(); C.noteDlg(id); } if (d.k === 'read') { close(); C.read(id); } if (d.k === 'toc') { close(); C.toc(id); }
  });
  document.addEventListener('keydown', e => { if (!view) return; if (e.key === 'Escape') { close(); e.stopImmediatePropagation(); } else if (!view.wait && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { to(pos() + (e.key === 'ArrowRight' ? 1 : -1)); e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  addEventListener('resize', () => { if (view && !view.wait) mark(); });
  return { close, greet, goal, choose, all, fast, start, stop, drop, card, open, of, on: () => !!view, ready: id => !!of(id)?.pre, isNew: id => !!of(id)?.pre && !of(id).seen };
}
