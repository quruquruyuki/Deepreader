import { hush, calm } from './calm.js';
import * as S from './store.js';
import { openPdf, draw, free, jpeg, findCrop, findDir, warm } from './pdf.js';
import { Reader, cropMark } from './reader.js';
import { menu, readerOpt, rs, setRs, vs, ic } from './menu.js';

const SB = 'https://oqtyorwlrnrcyjxiassg.supabase.co';
const sb = supabase.createClient(SB, 'sb_publishable_5KRsDfHG07lsUL7uUr6zpQ_2ehucxbJ');
import { log, span } from './log.js';
import * as O from './ocr.js';
import { ear } from './ear.js';
import * as I from './isbn.js';
import { ahead } from './ahead.js';
import { trailer } from './trailer.js';
import { nudge } from './nudge.js';
import { pick, touch, unite, glue } from './pick.js';
const $ = id => document.getElementById(id), cfg = S.cfg;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toast = (m, bad) => window.Motion?.toast ? Motion.toast(m, { type: bad ? 'error' : 'ok' }) : console.log(m);
const show = id => { for (const s of ['login', 'shelf', 'reader']) $(s).hidden = s !== id; $('boot').hidden = true; tint(); };
// 画面の上の端の色を、今の画面に合わせる
// 画面のいちばん上（時計のある所）の色。本棚は木の色、読む画面は本のまわりの色
const night = matchMedia('(prefers-color-scheme: dark)');
// iOS 26からは、いちばん上に固定された部品の色が時計の所の色になる。しかも部品が増えたときしか見直さないので、色を変えるたびに作り直す。
// 部品そのものは透明（塗ると、下のボタンや本のページに重なる）
function edge(c) { document.getElementById('edge')?.remove(); const d = document.createElement('div'); d.id = 'edge'; d.setAttribute('aria-hidden', 'true'); d.style.backgroundColor = c; document.body.append(d); }
let tintT; function tint() {
  const c = !$('trail').hidden ? ($('trail').className === 'pre' ? '#12161c' : '#f6f1e6') : !$('shelf').hidden ? ($('shelf').classList.contains('wood') ? '#683b19' : '#ffffff') : !$('reader').hidden ? deskC() : '#ffffff', put = () => { document.documentElement.style.background = document.body.style.background = c; const o = document.querySelector('meta[name=theme-color]'), m = o.cloneNode(); m.content = c; o.replaceWith(m); edge(c); };   // 入れ直さないと、iPhoneが前の画面の色を残すことがある
  put(); clearTimeout(tintT); tintT = setTimeout(put, 350);
}
night.addEventListener('change', tint);
// 読む画面では、上の色を本のまわりの色（背景の設定。ダイナミックならページの端の色）にそろえる。メニューを出している間は、メニューの白
function deskC() { const r = $('reader'); return readC = r.classList.contains('ui') ? 'rgb(255, 255, 255)' : getComputedStyle(r).backgroundColor; }
let readC = ''; new MutationObserver(() => { const old = readC; if (!$('reader').hidden && $('trail').hidden && deskC() !== old) tint(); }).observe($('reader'), { attributes: true, attributeFilter: ['class', 'style', 'data-bg'] });
const day = (t = Date.now()) => new Date(t).toLocaleDateString('sv-SE');
const md = t => { const d = new Date(t); return `${d.getMonth() + 1}月${d.getDate()}日`; };
const mins = s => s < 60 ? '1分未満' : s < 3600 ? `${Math.round(s / 60)}分` : `${Math.floor(s / 3600)}時間${Math.round(s % 3600 / 60)}分`;
const blockMin = () => cfg.get('min', 5);

// ── サーバー ──
async function api(body, fn = 'deepbook') {
  const { data } = await sb.auth.getSession(); const t = data.session?.access_token;
  if (!t) { if (navigator.onLine) { cfg.set('in', 0); } throw new Error(navigator.onLine ? 'ログインし直してください（設定から）' : 'インターネットにつながっていません'); }
  const form = body instanceof FormData;
  let r; try { r = await fetch(`${SB}/functions/v1/${fn}`, { method: 'POST', headers: { Authorization: 'Bearer ' + t, ...(form ? {} : { 'Content-Type': 'application/json' }) }, body: form ? body : JSON.stringify(body) }); }
  catch { throw new Error('インターネットにつながっていません'); }
  const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || `エラー（${r.status}）`);
  spend(d.yen); return d;
}
// 答えを少しずつ受け取る（1行ずつのJSON）。on に文字の切れ端を渡す
async function stream(body, on, signal) {
  const { data } = await sb.auth.getSession(); const t = data.session?.access_token;
  if (!t) { if (navigator.onLine) { cfg.set('in', 0); } throw new Error(navigator.onLine ? 'ログインし直してください（設定から）' : 'インターネットにつながっていません'); }
  let r; try { r = await fetch(`${SB}/functions/v1/deepbook`, { method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal }); }
  catch (e) { if (signal?.aborted) throw e; throw new Error('インターネットにつながっていません'); }
  if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d.error || `エラー（${r.status}）`); }
  const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '', end = null;
  for (;;) {
    const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true });
    for (let i = buf.indexOf('\n'); i >= 0; i = buf.indexOf('\n')) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!l) continue; const o = JSON.parse(l); if (o.error) throw new Error(o.error); if (o.t) on(o.t); if (o.done) end = o; }
  }
  if (!end) throw new Error('答えが途中で切れました。もう一度試してください'); spend(end.yen); return end;
}
function spend(yen) { if (!yen) return; const m = day().slice(0, 7), c = cfg.get('yen', {}); cfg.set('yen', { m, v: (c.m === m ? c.v : 0) + yen }); }
let syncing, syncT, again;
function syncSoon(ms = 3000) { clearTimeout(syncT); syncT = setTimeout(sync, ms); }
async function sync() {
  if (syncing) { again = true; return; } if (!navigator.onLine || !cfg.get('in', 0)) return; syncing = true;
  try {
    for (let more = true, n = 0; more && n < 30; n++) {
      const rows = S.dirtyRows(), r = await api({ action: 'sync', since: cfg.get('rev', 0), rows: rows.map(({ id, kind, data, updated }) => ({ id, kind, data, updated })) });
      const ch = await S.applyRemote(rows, r.rows); cfg.set('rev', r.rev); more = r.more || rows.length === 300;
      if (ch && !$('shelf').hidden) renderShelf(); if (ch) { heardOn(); Ear.synced(); }
    }
  } catch (e) { console.warn('sync', e); } finally { syncing = false; if (again) { again = false; syncSoon(); } }
}
S.setOnDirty(() => syncSoon());
// 本棚を開いたままのとき、ほかの端末の変更を1分ごとに受け取る（読んでいる間・窓が出ている間・触っている間はしない）
setInterval(() => { if (!document.hidden && !cur && !importing && !$('shelf').hidden && !$('dlg').open && calm()) sync(); }, 60000);
// 別の端末で耳で聞いた分が届いたとき（本を開いている途中に届いたときも）。1回の聞いた分につき1度だけ知らせる
const byEar = b => !!b?.earAt && b.last - b.earAt < 2000;   // 最後に進めたのが耳で聞いたとき
function heardOn(open = false) {
  const b = cur && S.book(cur.id); if (!b || !rdy || !byEar(b) || $('dlg').open) return; const seen = cfg.get('earSeen', {}); if (seen[b.id] === b.earAt) return;
  cfg.set('earSeen', { ...seen, [b.id]: b.earAt }); const p = b.page; cur = b; if (p < rd.cur) return;
  if (p <= rd.last) return void toast(open ? `耳で聞いた続きの${p + 1}ページから開きました` : `耳で${p + 1}ページまで聞いています。このページからです`);
  dlg('続きから読む', `<p>耳で${p + 1}ページまで聞いています。そこから読みますか？</p><div class="acts"><button class="primary" id="hoY">${p + 1}ページへ移る</button><button id="hoN">今のページのまま</button></div>`); $('hoY').onclick = () => { shut(); jump(p); }; $('hoN').onclick = shut;
}

// ── ダイアログ ──
let onClose, openedAt = 0;
function dlg(title, html, close) { $('dTitle').textContent = title; $('dBody').onclick = $('dBody').onchange = null; $('dBody').innerHTML = html; $('dBody').scrollTop = 0; onClose = close; if (!$('dlg').open) { $('dlg').showModal(); openedAt = Date.now(); } return $('dBody'); }
// 閉じたときの処理は、close イベント（遅れて届く）を待たずにここで行う
const shut = () => { if (!$('dlg').open) return; const f = onClose; onClose = null; f?.(); $('dlg').close(); tint(); };
$('dClose').onclick = shut; $('dlg').addEventListener('cancel', e => { e.preventDefault(); shut(); });
$('dlg').addEventListener('click', e => { if (e.target === $('dlg') && Date.now() - openedAt > 400) shut(); });

// ── 読む速さと読了予定 ──
function pace(b) {
  const all = S.sessions().filter(s => !s.ear), own = all.filter(s => s.book === b.id), sum = (a, k) => a.reduce((t, s) => t + (s[k] || 0), 0);
  const src = sum(own, 'pages') >= 5 ? own : sum(all, 'pages') >= 10 ? all : null;
  const perMin = src ? Math.min(6, Math.max(.2, sum(src, 'pages') / Math.max(1, sum(src, 'sec') / 60))) : 1;
  const left = Math.max(0, b.pages - 1 - (b.page || 0));
  const from = Date.now() - 14 * 864e5, rec = own.filter(s => s.start > from);
  let perDay = perMin * blockMin();
  if (sum(rec, 'pages') >= 5) { const d0 = Math.min(...rec.map(s => s.start)); perDay = sum(rec, 'pages') / Math.max(1, Math.round((new Date(day()) - new Date(day(d0))) / 864e5) + 1); }
  const days = Math.max(0, Math.ceil(left / Math.max(.5, perDay)) - (own.some(s => day(s.start) === day()) ? 0 : 1));
  return { block: Math.max(1, Math.round(perMin * blockMin())), left, eta: Date.now() + days * 864e5, sec: sum(own, 'sec') };
}
// 目次に印刷されたページ番号 → PDFのページ
function toPdf(b, printed) {
  const p = (b.guide?.printed ?? []).filter(x => x.pdf > 0 && x.page > 0).sort((x, y) => x.pdf - y.pdf); if (!p.length || !printed) return null;
  const a = p[0], z = p[p.length - 1], k = z.pdf > a.pdf && (z.page - a.page) / (z.pdf - a.pdf) > 1.5 ? 2 : 1;
  const i = a.pdf - 1 + Math.floor((printed - a.page) / k) + (b.shift || 0); return i >= 0 && i < b.pages ? i : null;
}
function label(b, i) {
  const p = (b.guide?.printed ?? []).filter(x => x.pdf > 0 && x.page > 0).sort((x, y) => x.pdf - y.pdf); if (!p.length) return i + 1;
  const a = p[0], z = p[p.length - 1], k = z.pdf > a.pdf && (z.page - a.page) / (z.pdf - a.pdf) > 1.5 ? 2 : 1, v = a.page + (i - (b.shift || 0) - (a.pdf - 1)) * k; return v > 0 ? v : i + 1;
}

// ── 本棚 ──
// fol = 開いているフォルダ、sel = 選んでいる本、into = 選び終わったら入れるフォルダ
let fol = null, sel = null, into = null, shown = [];
const cov = new Map(), noCov = new Set(); let have = new Set();
// 表紙は、端末の中（c:）が元の大きさ、クラウド（記録の cover）が小さい控え。端末にないときは控えを出す。自分で選んだ表紙（pick）は、選んだ端末と同じものをほかの端末でも出す
const cvOf = id => { const r = S.items.get('cv-' + id); return r && !r.data.deleted && r.data.img && r.data.v === 2 ? r.data : null; }, cvMine = () => cfg.get('cvAt', {});
async function coverOf(id) { const r = cvOf(id); if (r?.pick && cvMine()[id] !== r.at) cov.set(id, r.img); else if (!cov.get(id)) cov.set(id, await S.get('blobs', 'c:' + id) ?? r?.img); return cov.get(id); }
// iPhoneとiPadは、描いたつもりで何も描けていないことがある（透明のまま保存すると真っ黒になる）。描けたのを確かめてから渡す。v:2 が確かめずみの印
async function smallCover(url) {
  const im = new Image(); im.src = url; await im.decode(); const k = Math.min(1, 280 / im.naturalWidth), c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); const x = c.getContext('2d', { willReadFrequently: true });
  for (let n = 0; n < 8; n++) { await hush(); x.drawImage(im, 0, 0, c.width, c.height); const d = x.getImageData(0, 0, c.width, c.height).data; let ok = true; for (let i = 3; i < d.length && ok; i += 4 * 97) ok = d[i] > 0; if (ok) return c.toDataURL('image/jpeg', .6); await new Promise(o => setTimeout(o, 150 * (n + 1))); }
  throw new Error('表紙を小さくできませんでした');
}
async function setCover(id, url) { const at = Date.now(), img = await smallCover(url); await S.put('blobs', url, 'c:' + id); cfg.set('cvAt', { ...cvMine(), [id]: at }); cov.delete(id); await S.save('cover', 'cv-' + id, { book: id, img, at, v: 2, pick: true, deleted: false }); }
// まだ控えのない表紙を、1枚ずつクラウドへ
let sending = false; const cvNg = new Set();
async function sendCovers() {
  if (sending || !cfg.get('in', 0) || !navigator.onLine) return; sending = true;
  try { for (const b of S.books()) { if (cur || document.hidden) break; if (cvOf(b.id) || cvNg.has(b.id)) continue; const u = await S.get('blobs', 'c:' + b.id); if (!u) continue; try { const img = await smallCover(u); if (S.book(b.id) && !cvOf(b.id)) await S.save('cover', 'cv-' + b.id, { book: b.id, img, at: S.items.get('cv-' + b.id)?.data.at ?? Date.now(), v: 2, deleted: false }); } catch (e) { console.warn('cover', e); cvNg.add(b.id); } } } finally { sending = false; }
}
let flt = '', fq = ''; const inF = (b, k) => !k || (k[0] === 's' && k[1] === ':') ? !k || (b.status || 'unread') === k.slice(2) : (k === 'fav' ? b.fav : k === 'bm' ? b.bm?.length : k[0] === 'g' ? b.genre === k.slice(2) : (b.tags ?? []).includes(k.slice(2)));
const Log = log({ esc, mins, cfg, box: $('week'), cover: b => cov.get(b.id) ? `<img src="${cov.get(b.id)}" alt="">` : `<span class="nc">${esc(b.title.slice(0, 8))}</span>` });
// 中身が前と同じなら触らない（作り直すと、絵が描き直されて画面がちらつく）
function paint(id, h) { const e = $(id); if (e._h === h && !e.querySelector(':disabled')) return; const x = e.querySelector('.row')?.scrollLeft; e._h = h; e.innerHTML = h; if (x) { const w = e.querySelector('.row'); if (w) w.scrollLeft = x; } }
// 「音読」の欄：音声がある本と、いま作っている本。押すと、その本の音声の一覧
let heroId = null;
// ホームの各欄は1段で、横に送って見る（.row）
function earList() { const a = Ear.books(); paint('earL', a.length ? `<h2>音読<span>${a.length}冊</span></h2><div class="grid row">${a.map(({ id, note }) => { const b = S.book(id); return `<button class="bk" data-ear="${id}">${cov.get(id) ? `<img class="cov" src="${cov.get(id)}" alt="">` : `<div class="cov none">${esc(b.title)}</div>`}<span>${esc(b.title)}</span><small>${esc(note)}</small></button>`; }).join('')}</div>` : ''); }
async function renderShelf() {
  showNamed();
  have = new Set((await S.all('files')).map(f => f.id));
  const bs = S.books(); for (const b of bs) await coverOf(b.id);
  const im = b => cov.get(b.id) ? `<img class="cov" src="${cov.get(b.id)}" alt="">` : `<div class="cov none">${esc(b.title)}</div>`;
  const rd = bs.filter(b => b.status === 'reading').sort((a, b) => (b.last || 0) - (a.last || 0)), un = bs.filter(b => !b.status || b.status === 'unread').sort((a, b) => b.added - a.added), dn = bs.filter(b => b.status === 'done').sort((a, b) => b.finished - a.finished);
  const h = rd[0];
  if (!bs.length) paint('hero', `<div class="empty"><h3>最初の1冊を入れましょう</h3><p class="sub">自炊したPDFを選ぶと、AIが目次を読み取って、章へすぐ飛べるようにします。読む前に見る「予告編」も作れます。</p><ol><li>「本を追加」を押す</li><li>「ファイル」アプリの画面で、NASかiPadのフォルダを開く</li><li>PDFを選ぶ（何冊でも一度に選べます）</li></ol><div class="acts"><button class="primary" data-add>本を追加</button><button class="link" data-nas>NASのつなぎ方</button></div></div>`);
  else if (h) {
    const p = pace(h), pc = (h.page + 1) / h.pages * 100;
    paint('hero', `<div class="hero"><button class="bk" data-open="${h.id}" aria-label="続きを読む">${im(h)}</button><div><h3>${esc(h.title)}</h3><p class="sub">${esc(h.author || '')}</p>${h.question ? `<p class="q">${esc(h.question)}</p>` : ''}<div class="depth"><i style="width:${pc}%"></i>${(h.guide?.toc ?? []).map(t => toPdf(h, t.page)).filter(x => x).map(x => `<b style="left:${x / h.pages * 100}%"></b>`).join('')}</div><p class="sub">${Math.round(pc)}%・残り${p.left}ページ・このペースなら${md(p.eta)}に読了</p><div class="acts"><button class="primary" data-open="${h.id}">続きを読む</button><button data-info="${h.id}">詳細</button></div>${Tr.of(h.id) ? Tr.card(h.id) : ''}</div></div>`);
  } else paint('hero', '');
  heroId = h?.id ?? null; Log.draw(); Ear.show();
  const sec = (t, a, f) => a.length ? `<h2>${t}<span>${a.length}冊</span></h2><div class="grid row">${a.map(b => `<button class="bk${b.fav ? ' fav' : ''}" data-info="${b.id}">${im(b)}${b.fav ? ic('heart', 1) : ''}<span>${esc(b.title)}</span><small>${have.has(b.id) ? f(b) : 'PDFはこの端末にありません'}</small></button>`).join('')}</div>` : '';
  paint('lists', sec('読書中', rd.slice(1), b => `${Math.round((b.page + 1) / b.pages * 100)}%`)); earList(); paint('lists2', sec('未読', un, b => `${b.pages}ページ`) + (un.length > 5 || dn.length ? `<button class="link more" data-tab="all">本棚で全部見る（${bs.length}冊）</button>` : ''));
  // 本棚：全部の本を並べる
  const st = b => b.status || 'unread', gs = [...new Set(bs.map(b => b.genre).filter(Boolean))], ts = [...new Set(bs.flatMap(b => b.tags ?? []))], chips = [['', 'すべて'], ['s:reading', '読書中'], ['s:unread', '未読'], ['s:done', '読了'], ['fav', 'お気に入り'], ['bm', 'しおりあり'], ...gs.map(g => ['g:' + g, g]), ...ts.map(t => ['t:' + t, '#' + t])].map(([k, l]) => [k, l, bs.filter(b => inF(b, k)).length]).filter(([k, , n]) => !k || n);
  if (!chips.some(([k]) => k === flt)) flt = '';
  paint('chips', chips.map(([k, l, n]) => `<button data-f="${esc(k)}" class="${k === flt ? 'on' : ''}">${esc(l)} <small>${n}</small></button>`).join(''));
  const by = cfg.get('sort', 'last'), size = cfg.get('size', 'm'), nm = b => b.yomi || b.title, ja = (x, y) => x.localeCompare(y, 'ja', { numeric: true }), by1 = { last: (a, b) => (b.last || 0) - (a.last || 0) || b.added - a.added, added: (a, b) => b.added - a.added, title: (a, b) => ja(nm(a), nm(b)), author: (a, b) => !a.author - !b.author || ja(a.author || '', b.author || '') || ja(nm(a), nm(b)) }[by];
  const fs = S.folders(), fid = new Set(fs.map(f => f.id)), inn = b => fid.has(b.folder) ? b.folder : null, wide = !!(flt || fq); if (fol && !fid.has(fol)) fol = null;
  // 絞りこみ・検索のときはフォルダの中もまとめて出す
  const off = b => have.has(b.id) ? 0 : 1, cmp = (x, y) => off(x) - off(y) || by1(x, y);   // PDFがこの端末にある本を先に。その中は選んだ順
  const a = bs.filter(b => inF(b, flt) && (wide || inn(b) === fol) && (!fq || (b.title + (b.author || '') + (b.yomi || '')).normalize('NFKC').toLowerCase().includes(fq))).sort(cmp); shown = a.map(b => b.id);
  $('fs').value = by; for (const x of $('fz').children) x.classList.toggle('on', x.dataset.z === size);
  const one = b => { const h = have.has(b.id), rdy = h && st(b) !== 'done'; return `<div class="sb${h ? '' : ' off'}${sel?.has(b.id) ? ' pk' : ''}"><button class="bk" ${sel ? `data-sel="${b.id}" aria-pressed="${sel.has(b.id)}"` : `${rdy ? 'data-open' : 'data-info'}="${b.id}"`} aria-label="${esc(b.title)}${sel ? 'を選ぶ' : rdy ? 'を読む' : 'を見る'}"><i class="cv"><span class="w">${im(b)}${b.fav ? ic('heart', 1) : ''}${st(b) === 'done' ? '<em>読了</em>' : ''}${sel ? '<s></s>' : ''}</span></i></button><button class="cap" ${sel ? 'data-sel' : 'data-info'}="${b.id}" data-id="${b.id}" aria-label="${esc(b.title)}の情報">${esc(b.title)}</button></div>`; };
  const box = f => { const c = bs.filter(b => b.folder === f.id).sort(cmp); return `<div class="sb fo"><button class="bk" data-fol="${f.id}" aria-label="フォルダ ${esc(f.name)}を開く"><i class="cv"><span class="w bx">${c.slice(0, 4).map(b => `<i>${im(b)}</i>`).join('') || '<small>空</small>'}</span></i></button><button class="cap" data-fol="${f.id}">${esc(f.name)}（${c.length}）</button></div>`; };
  const cells = (fol || wide || sel ? '' : fs.map(box).join('')) + a.map(one).join('');
  paint('all', `<div class="shelf ${size}">${cells || `<p class="sub">${wide ? '合う本がありません。' : fol ? 'まだ空です。「この棚に本を入れる」で選べます。' : bs.length ? '本は全部フォルダに入っています。' : '「本を追加」からPDFを入れると、ここに並びます。'}</p>`}</div>`);
  const fo = fs.find(f => f.id === fol); $('fHead').hidden = !fo || wide; if (fo) paint('fHead', `<button data-up>‹ 本棚</button><b>${esc(fo.name)}</b><button data-fadd>この棚に本を入れる</button><button data-fren>名前を変える</button><button data-fdel>フォルダをなくす</button>`);
  $('mkF').hidden = !!fol; $('edB').textContent = sel ? 'やめる' : '選ぶ'; $('pick').hidden = !sel; if (sel) $('pick').innerHTML = `<b>${sel.size}冊</b><button data-psel>${a.length && a.every(b => sel.has(b.id)) ? '全部外す' : '全部選ぶ'}</button><span class="sp"></span>${into ? `<button class="primary" data-pin ${sel.size ? '' : 'disabled'}>「${esc(fs.find(f => f.id === into)?.name ?? '')}」に入れる</button>` : `${[...sel].some(id => inn(S.book(id) ?? {})) ? '<button data-pout>フォルダから出す</button>' : ''}<button class="primary" data-pmove ${sel.size ? '' : 'disabled'}>フォルダに入れる</button>`}`;
  const all = cfg.get('tab', 'home') === 'all'; for (const k of ['hero', 'earW', 'week', 'lists', 'earL', 'lists2']) $(k).hidden = all; $('all').hidden = !all; $('shelf').classList.toggle('wood', all); tint(); if (!all) { $('fHead').hidden = true; $('pick').hidden = true; } $('filt').hidden = !all || !bs.length; for (const x of $('tab').children) x.setAttribute('aria-selected', (x.dataset.tab === 'all') === all);
  heal(bs).then(sendCovers);
}
// 表紙がない本は、1ページ目から作る
let healing = false;
async function heal(bs) {
  if (healing) return; const q = bs.filter(b => have.has(b.id) && !cov.get(b.id) && !noCov.has(b.id)); if (!q.length) return; healing = true; let n = 0;
  for (const b of q) { noCov.add(b.id); try { const p = await openPdf(b.id, b.size); try { await S.put('blobs', await jpeg(p, 0, 420, .8), 'c:' + b.id); cov.delete(b.id); n++; } finally { p.destroy(); } } catch (e) { console.warn(e); } }
  healing = false; if (n && !$('shelf').hidden) renderShelf();
}
$('shelf').addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  const D = t.dataset; if (D.fol || D.sel || ['up', 'fadd', 'fren', 'fdel', 'psel', 'pin', 'pout', 'pmove'].some(k => k in D)) return shelfAct(D);
  if (t.dataset.ear) return void Ear.open(t.dataset.ear);
  if (t.dataset.tab) { sel = into = null; if (t.dataset.tab === 'all') fol = null; cfg.set('tab', t.dataset.tab); scrollTo(0, 0); renderShelf(); } else if (t.dataset.z) { cfg.set('size', t.dataset.z); renderShelf(); } else if ('f' in t.dataset) { flt = t.dataset.f; renderShelf(); } else if (t.dataset.open) openBook(t.dataset.open); else if (t.dataset.info) bookInfo(t.dataset.info); else if ('add' in t.dataset) $('file').click(); else if ('nas' in t.dataset) nasHelp(); else if ('hide' in t.dataset) $('imp').hidden = true;
});
// 表紙を長押しすると、本の情報
{ let tm, skip = false; const off = () => clearTimeout(tm); $('all').addEventListener('pointerdown', e => { const t = e.target.closest('.sb:not(.fo)'); skip = false; if (!t || sel) return; off(); tm = setTimeout(() => { skip = true; bookInfo(t.querySelector('.cap').dataset.id); }, 550); }); for (const k of ['pointerup', 'pointercancel', 'pointermove']) $('all').addEventListener(k, e => { if (k !== 'pointermove' || Math.abs(e.movementX) + Math.abs(e.movementY) > 4) off(); }); addEventListener('scroll', off, { passive: true }); $('all').addEventListener('contextmenu', e => e.preventDefault()); $('all').addEventListener('click', e => { if (skip) { skip = false; e.stopPropagation(); e.preventDefault(); } }, true); }
// ── フォルダ ──
const putIn = async (ids, f) => { for (const id of ids) if ((S.book(id)?.folder ?? null) !== f) await S.save('book', id, { folder: f }); };
function nameDlg(title, val, btn, done) {
  dlg(title, `<form id="nf"><label>フォルダの名前<input id="nN" maxlength="40" value="${esc(val)}" placeholder="例：仕事、小説、読み返す本"></label><p class="err" id="nE"></p><div class="acts"><button class="primary grow">${btn}</button></div></form>`); $('nN').focus();
  $('nf').onsubmit = async e => { e.preventDefault(); const n = $('nN').value.trim(); if (!n) return void ($('nE').textContent = '名前を入れてください'); if (n !== val && S.folders().some(f => f.name === n)) return void ($('nE').textContent = '同じ名前のフォルダがあります'); shut(); await done(n); renderShelf(); };
}
const newFolder = async n => { const id = S.newId(); await S.save('folder', id, { name: n, at: Date.now() }); return id; };
$('mkF').onclick = () => nameDlg('フォルダを作る', '', '作る', async n => { const id = await newFolder(n); if (sel?.size) { await putIn(sel, id); sel = null; toast(`「${n}」に入れました`); } else { fol = id; sel = null; flt = fq = $('fq').value = ''; } });
$('edB').onclick = () => { if (sel && into) { fol = into; } sel = sel ? null : new Set(); into = null; renderShelf(); };
async function shelfAct(D) {
  const f = S.folders().find(x => x.id === fol);
  if (D.fol) { fol = D.fol; scrollTo(0, 0); }
  if ('up' in D) { fol = null; sel = into = null; }
  if (D.sel) sel.has(D.sel) ? sel.delete(D.sel) : sel.add(D.sel);
  if ('psel' in D) { const all = shown.every(id => sel.has(id)); for (const id of shown) all ? sel.delete(id) : sel.add(id); }
  if ('fadd' in D) { into = fol; fol = null; sel = new Set(); }
  if ('pin' in D) { const n = sel.size; await putIn(sel, into); fol = into; sel = into = null; toast(`${n}冊入れました`); }
  if ('pout' in D) { const n = sel.size; await putIn(sel, null); sel = null; toast(`${n}冊をフォルダから出しました`); }
  if ('pmove' in D) return moveDlg([...sel]);
  if ('fren' in D) return nameDlg('フォルダの名前を変える', f.name, '変える', n => S.save('folder', f.id, { name: n }));
  if ('fdel' in D) { dlg('フォルダをなくす', `<p>「${esc(f.name)}」をなくします。中の本は消えず、本棚に戻ります。</p><div class="acts"><button class="danger" id="fdY">フォルダをなくす</button></div>`); $('fdY').onclick = async () => { shut(); await putIn(S.books().filter(b => b.folder === f.id).map(b => b.id), null); await S.save('folder', f.id, { deleted: true }); fol = null; renderShelf(); }; return; }
  renderShelf();
}
function moveDlg(ids) {
  const fs = S.folders(); if (!fs.length) return $('mkF').onclick();
  dlg('どのフォルダに入れますか', `<div class="toc">${fs.map(f => `<button data-f="${f.id}"><span>${esc(f.name)}</span><small>${S.books().filter(b => b.folder === f.id).length}冊</small></button>`).join('')}</div><div class="acts"><button data-new>新しいフォルダを作る</button></div>`).onclick = async e => { const t = e.target.closest('button'); if (!t) return; if ('new' in t.dataset) { shut(); return $('mkF').onclick(); } if (!t.dataset.f) return; shut(); await putIn(ids, t.dataset.f); sel = null; toast(`${ids.length}冊入れました`); renderShelf(); };
}
$('fs').onchange = () => { cfg.set('sort', $('fs').value); renderShelf(); };
$('fq').oninput = () => { fq = $('fq').value.normalize('NFKC').toLowerCase().trim(); renderShelf(); };
$('addBtn').onclick = () => $('file').click(); $('setBtn').onclick = settings;
function nasHelp() {
  dlg('NASのつなぎ方', `<ol><li>iPadの「ファイル」アプリを開く</li><li>左の一覧の「…」から「サーバへ接続」を選ぶ</li><li><b>smb://</b> のあとにNASのアドレスを入れる（例：smb://192.168.1.10）</li><li>「登録ユーザ」を選び、NASのユーザー名とパスワードを入れる</li></ol><p class="sub">一度つなぐと、「本を追加」で開く画面の左にもNASが出ます。取り込みは家のWi-Fiの中で行い、取り込んだ本は外でも読めます。</p>`);
}
const bookInfo = id => M.info(id);

// ── 本を入れる ──
let importing = false;
$('file').onchange = async e => {
  const fs = [...e.target.files]; e.target.value = ''; if (!fs.length) return; if (importing) return toast('いまの取り込みが終わってから選んでください', 1);
  importing = true; show('shelf'); navigator.storage?.persist?.(); const box = $('imp'), bad = [], added = []; let ok = 0; box.hidden = false;
  for (const [i, f] of fs.entries()) {
    const st = p => { box.innerHTML = `取り込み中（${i + 1}/${fs.length}）　${esc(f.name)}<div class="bar"><i style="width:${p * 100}%"></i></div>`; }; st(0);
    let id;
    try {
      if (!new TextDecoder('latin1').decode(await f.slice(0, 1024).arrayBuffer()).includes('%PDF')) throw new Error('PDFではありません');
      const old = S.books().find(b => b.file === f.name && b.size === f.size) ?? S.books().find(b => b.size === f.size);
      if (old && await S.get('files', old.id)) { ok++; continue; }
      id = old?.id ?? S.newId(); await S.saveFile(id, f, st);
      const pdf = await openPdf(id, f.size);
      try { if (!cvOf(id)?.pick) { await S.put('blobs', await jpeg(pdf, 0, 420, .8), 'c:' + id); cov.delete(id); } if (!old) { const m = f.name.replace(/\.pdf$/i, '').normalize('NFC').match(/^\s*[\[［【(（](.+?)[\]］】)）]\s*(.+)$/); await S.save('book', id, { title: m ? m[2].trim() : f.name.replace(/\.pdf$/i, '').normalize('NFC'), author: m ? m[1].trim() : '', file: f.name, size: f.size, pages: pdf.numPages, page: 0, status: 'unread', added: Date.now(), folder: fol, rtl: true, spread: 'auto', cropMode: 'auto' }); } }
      finally { pdf.destroy(); }
      ok++; if (!old) added.push(id);
    } catch (x) { console.warn(x); if (id) await S.dropFile(id).catch(() => {}); bad.push(`${f.name}：${x.message || '読めませんでした'}`); }
  }
  importing = false; box.hidden = !bad.length; box.innerHTML = bad.length ? `<b>入れられなかった本</b><br>${bad.map(esc).join('<br>')}<br><button class="link" data-hide>閉じる</button>` : ''; await renderShelf();
  if (ok) toast(`${ok}冊入れました`); if (rs().pre) for (const id of added) await Tr.start(id, true); setTimeout(nameAll, 1500);
};

// ── 読む ──
let cur, pdf, ses, rdy = false, blockSec = 0, lastAct = 0, wake;
const rd = new Reader($('stage'), {
  onPage(a, z) {
    if (!cur) return; lastAct = Date.now(); M.endLive(); if (rdy) barOff(); const from = cur.page; cur = S.book(cur.id);
    if (rdy && resumed && from !== a) { resumed = false; ui(false); }
    if (rdy) { if (ses) { const o = ses; ses.to = z; setTimeout(() => { if (ses === o && rd.pdf && rd.cur === a) { o.seen.add(a); o.seen.add(z); } }, 2000); } if (from !== a) { S.save('book', cur.id, { page: z, pageA: a, status: cur.status === 'done' ? 'done' : 'reading', last: Date.now(), started: cur.started || Date.now() }); cur = S.book(cur.id); } }
    $('rRange').value = a; pos(a, z); M.bmBtn(); M.bar(); M.dyn(); Ear.turned(a, z);
    if (rdy && blockSec >= blockMin() * 60 && z > from && !Ear.playing()) breakCard();
  },
  onTap: () => barId ? barOff() : ui(), onEnd: () => finishCard(), onStroke: addStroke, lines: i => linesOf(i), onMark: id => markBar(id, '', true),
  onHold: (h, e) => M.hold(h, e), onDouble: p => M.onDouble(p), onUp: () => M.onUp(), onThree: d => M.goBook(d), onDraw: () => M.dyn(),
});
rd.marks = i => cur ? S.marks(cur.id).filter(m => m.page === i) : [];
const ui = (on = !$('reader').classList.contains('ui')) => $('reader').classList.toggle('ui', on);
function pos(a, z) { const p = pace(cur); $('rPos').textContent = `${a + 1}${z > a ? '–' + (z + 1) : ''} / ${cur.pages}ページ（${Math.round((z + 1) / cur.pages * 100)}%）`; $('rEta').textContent = p.left ? `このペースなら${md(p.eta)}に読了` : '最後のページです'; }
function head() { $('rGuide').hidden = !rs().guide && !Tr.of(cur.id); $('rTitle').textContent = cur.title; $('rQ').textContent = cur.question || cur.author || ''; $('rRange').style.direction = cur.rtl !== false ? 'rtl' : 'ltr'; }
let resumed = false;   // 起動時に自動で開いたとき：めくるまでメニューを出しておく
async function openBook(id, auto = false) {
  const f = await S.get('files', id); cur = S.book(id); if (!cur) return;
  if (!f) { show('shelf'); await renderShelf(); return bookInfo(id); }
  show('reader'); Ear.enter(id); ui(false); $('load').hidden = false; rdy = false; M.reset(); head(); M.look(); M.tools(); cfg.set('last', id); const cover = rs().art && !auto && cur.page === 0 ? splash(id) : null;   // 表紙は、開くのを待つ間だけ出す
  try {
    pdf = await openPdf(id, f.size); $('rRange').max = pdf.numPages - 1;
    const fresh = !cur.guide && cur.status === 'unread';
    cur = S.book(id) ?? cur;   // 開いている間に届いた、耳で聞いた所も使う
    await rd.load(pdf, { page: cur.page, ...readerOpt(cur), sizes: await S.get('blobs', 's:' + id) });
    { const P = pdf; if (!rd.sizes[cur.pages - 1]) rd.scan().then(z => z && P === pdf && S.put('blobs', z, 's:' + id)).catch(() => {}); }
    blockSec = 0; back = null; showBack(); startSes(); rdy = true; $('load').hidden = true; resumed = auto; if (auto) { ui(true); toast('前回の続きを開きました'); } else if (!Tr.isNew(id) && !Tr.goal(id)) M.holdTip(); heardOn(true); try { wake = await navigator.wakeLock?.request('screen'); } catch {}
    cover?.off(); if (cur?.id !== id) return; settle(id, pdf);
    // 本文をすぐ出すのが一番。予告編や案内は、こちらからは開かない
    if (Tr.isNew(id)) toast('予告編ができています。下の「予告編と目次」のボタンから見られます'); else if (rs().greet !== false && Tr.goal(id)) Tr.greet(id);
    if (fresh && rs().guide && navigator.onLine && !guiding.has(id)) setTimeout(() => cur?.id === id && !cur.guide && !guiding.has(id) && quietGuide(id), 12000);
    readMarks(); M.auto(); Ear.show(); nameOpen(id);
  } catch (e) { console.error(e); await leave(); toast('開けませんでした：' + e.message, 1); }
}
function splash(id) { const d = document.createElement('div'); d.id = 'splash'; $('reader').append(d); coverOf(id).then(u => { if (u && d.isConnected) d.innerHTML = `<img src="${u}" alt="">`; }); return { off() { d.classList.add('off'); setTimeout(() => d.remove(), 300); } }; }
// 余白と、縦書き・横書きを調べる。何ページも描くので、本文を出した後か、本棚を出している間にやる
async function shape(id, P, go) {
  let b = S.book(id), n = {}; if (!b) return null; if (b.crop === undefined) n.crop = await findCrop(P).catch(() => null); if (!go()) return null;
  if (b.dir === undefined && !b.rtlSet) { const v = await findDir(P).catch(() => null); n.dir = v; if (v !== null) n.rtl = v; } if (!go() || !Object.keys(n).length) return null;
  b = S.book(id); if (b.rtlSet) delete n.rtl; await S.save('book', id, n); return n;
}
async function settle(id, P) {
  const go = () => pdf === P && cur?.id === id; await new Promise(ok => setTimeout(ok, 600)); if (!go()) return; const was = cur.rtl !== false, n = await shape(id, P, go).catch(() => null); if (!n || !go()) return;
  cur = S.book(id); const turn = n.dir != null && n.dir !== was; if (!n.crop && !turn) return; while (go() && (rd.anim || rd.drawing || rd.touching)) await new Promise(ok => setTimeout(ok, 200)); if (!go()) return;
  await rd.set(readerOpt(cur)); head(); M.tools(); if (turn) toast(n.dir ? '縦書きの本なので、左へ進む向きにしました' : '横書きの本なので、右へ進む向きにしました');
}
let prepping = false;
async function prep() {   // 本棚を出している間に、まだ開いていない本を調べておく
  if (prepping) return; prepping = true;
  try { for (const f of await S.all('files')) { const b = S.book(f.id), go = () => !cur && !importing && !document.hidden; if (!go()) break; if (!b || b.crop !== undefined && (b.dir !== undefined || b.rtlSet)) continue; const P = await openPdf(f.id, f.size).catch(() => null); if (!P) continue; try { await shape(f.id, P, go); } finally { P.destroy(); } } } catch (e) { console.warn('prep', e); } finally { prepping = false; }
}
async function quietGuide(id) { guiding.add(id); try { await makeGuide(id); if (cur?.id === id && !$('dlg').open) toast('目次ができました。「予告編と目次」から章へ飛べます'); } catch (e) { console.warn('guide', e); } finally { guiding.delete(id); } }
async function swap(id) { Ear.close(); saveSes(); ses = null; rdy = false; rd.close(); pdf = null; await openBook(id); }
async function leave() { barOff(); Ear.close(); saveSes(); ses = null; rdy = false; M.reset(); rd.close(); pdf = null; cur = null; cfg.set('last', null); wake?.release?.().catch(() => {}); shut(); show('shelf'); await renderShelf(); sync(); setTimeout(nameAll, 1500); setTimeout(swap2, 2500); }
function startSes() { ses = { id: S.newId(), book: cur.id, start: Date.now(), sec: 0, from: rd.cur, to: rd.last, seen: new Set() }; lastAct = Date.now(); }
function saveSes() { if (!ses || ses.sec < 15) return; const { id, seen, ...r } = ses; S.save('session', id, { ...r, end: Date.now(), pages: seen.size }); }
setInterval(() => {
  if (!ses || document.hidden || Date.now() - lastAct > 180000 || ($('dlg').open && !$('dBody').dataset.reading)) return;
  if (day(ses.start) !== day()) { saveSes(); startSes(); }
  ses.sec++; blockSec++; $('block').firstElementChild.style.width = Math.min(100, blockSec / (blockMin() * 60) * 100) + '%'; if (ses.sec % 15 === 0) saveSes();
}, 1000);
document.addEventListener('visibilitychange', () => { if (document.hidden) cfg.set('isbnRun', 0); else setTimeout(nameAll, 2000); });
document.addEventListener('visibilitychange', async () => { if (document.hidden) { saveSes(); sync(); } else { if (ses) { if (Date.now() - lastAct > 18e5) { startSes(); blockSec = 0; } lastAct = Date.now(); try { wake = await navigator.wakeLock?.request('screen'); } catch {} } sync(); } });
addEventListener('pagehide', () => { saveSes(); cfg.set('isbnRun', 0); }); addEventListener('online', () => { sync(); readMarks(); });
function breakCard() {
  const p = pace(cur), n = ses.seen.size, m = blockMin(); blockSec = 0; saveSes();
  dlg('今回の区切り', `<p>${n}ページ進みました。残りは${p.left}ページ、このペースなら${md(p.eta)}に読了です。</p><div class="acts"><button class="primary grow" data-k="go">あと${m}分読む（約${p.block}ページ）</button><button class="grow" data-k="end">今日はここまで</button></div>`).onclick = e => { const k = e.target.dataset.k; if (k === 'go') shut(); if (k === 'end') leave(); };
}
async function finishCard() {
  if ($('dlg').open) return; const nx = await M.near(1);
  if (cur.status === 'done' && nx && rs().navEnd) return M.goBook(1);
  const dn = cur.status === 'done';
  dlg('最後のページです', `<p>${dn ? '読了ずみの本です。' : '読み終えたら、線を引いた所から読書ノートを作れます。'}</p><div class="acts">${dn ? '<button class="primary grow" data-k="shelf">本棚に戻る</button>' : '<button class="primary grow" data-k="y">読み終えた</button>'}<button class="grow" data-k="n">まだ読む</button></div>${nx ? `<div class="acts"><button class="grow" data-k="next">次の本へ：${esc(nx.title)}</button></div>` : ''}`).onclick = async e => { const k = e.target.dataset.k; if (k === 'n') shut(); if (k === 'y') finish(); if (k === 'shelf') leave(); if (k === 'next') { shut(); M.goBook(1); } };
}
async function finish() { const id = cur.id; await S.save('book', id, { status: 'done', finished: Date.now() }); endAudio(id); await leave(); try { window.Motion?.confetti?.(); } catch {} Tr.ready(id) ? Tr.open(id, 'post') : noteDlg(id); }
$('rBack').onclick = leave; $('rDone').onclick = finishCard; $('rGuide').onclick = () => Tr.isNew(cur.id) ? Tr.open(cur.id) : guideDlg(); $('rThumb').onclick = thumbs;
$('rRange').oninput = e => { $('rPos').textContent = `${+e.target.value + 1} / ${cur.pages}ページ`; }; $('rRange').onchange = e => jump(+e.target.value);
let back = null;
function jump(i) { if (back == null && Math.abs(i - rd.cur) > 1) back = rd.cur; rd.show(i); showBack(); }
function showBack() { $('rRet').hidden = back == null; if (back != null) $('rRet').textContent = `${back + 1}ページに戻る`; }
$('rRet').onclick = () => { const b = back; back = null; showBack(); rd.show(b); };
$('rPen').onclick = () => { rd.drawing = !rd.drawing; $('rPen').setAttribute('aria-pressed', rd.drawing); $('reader').classList.toggle('drawing', rd.drawing); if (rd.drawing) { ui(false); toast('文字をなぞると線が引けます。真ん中を押すと戻せます'); } };
function thumbs() {
  const P = pdf, el = dlg('ページ一覧', `<div class="th" style="direction:${cur.rtl ? 'rtl' : 'ltr'}">${[...Array(cur.pages)].map((_, i) => `<button data-p="${i}" class="${i === rd.cur ? 'on' : ''}"><span class="im"></span>${i + 1}</button>`).join('')}</div>`, () => { io.disconnect(); q.length = 0; });
  const q = []; let busy = 0; const pump = async () => { if (busy) return; busy = 1; while (q.length && pdf === P) { const b = q.pop(); if (b.dataset.ok) continue; b.dataset.ok = 1; try { const im = new Image(); im.alt = ''; im.src = await jpeg(P, +b.dataset.p, 180, .6); b.firstElementChild.append(im); } catch {} } busy = 0; };
  const io = new IntersectionObserver(es => { for (const x of es) if (x.isIntersecting) { q.push(x.target); io.unobserve(x.target); } pump(); }, { root: $('dBody'), rootMargin: '200px' });
  el.querySelectorAll('button').forEach(b => io.observe(b)); el.querySelector('.on')?.scrollIntoView({ block: 'center' });
  el.onclick = e => { const b = e.target.closest('[data-p]'); if (b) { shut(); jump(+b.dataset.p); } };
}

// ── 奥付のISBNから書名を入れる ──
// 分かった書名は、読んだことを確かめて閉じるまで本棚に残す（下のほうに一瞬出るだけだと見逃すため）
const named = (id, c, x) => { if (c) toast(`「${c.from.slice(0, 18)}」の書名を「${c.to.slice(0, 40)}」にしました`); cfg.set('named', [...cfg.get('named', []).filter(n => n.id !== id), { id, from: c?.from ?? '', to: c?.to ?? S.book(id)?.title ?? x.title, by: [x.author, x.publisher].filter(Boolean).join('・') }].slice(-30)); showNamed(); };
function showNamed() {
  const L = cfg.get('named', []).filter(n => S.book(n.id)), e = $('named'); e.hidden = !L.length; if (!L.length) { e.innerHTML = ''; return; }
  e.innerHTML = `<b>奥付から書名が分かりました${L.length > 1 ? `（${L.length}冊）` : ''}</b>${L.slice(-5).reverse().map(n => `<button class="nmi" data-id="${esc(n.id)}"><span>${esc(n.to)}</span><small>${esc(n.by)}${n.from ? `${n.by ? '　' : ''}前の名前：${esc(n.from)}` : ''}</small></button>`).join('')}${L.length > 5 ? `<p class="sub">ほか${L.length - 5}冊</p>` : ''}<div class="acts"><button data-k="ok">閉じる</button></div>`;
  e.onclick = x => { if (x.target.closest('[data-k=ok]')) { cfg.set('named', []); showNamed(); } const b = x.target.closest('.nmi'); if (b) bookInfo(b.dataset.id); };
}
const nameQ = I.queue({ api, on: () => rs().isbn && cfg.get('in', 0), busy: () => !!cur || importing || document.hidden, done: (id, c, x) => { named(id, c, x); if (!$('shelf').hidden && !$('dlg').open) renderShelf(); }, note: (b, k, n) => { if (importing) return; const e = $('imp'); if (!b && k && !cur && !cfg.get('isbnLater', 0)) return needData(e, k); if (b) { e.hidden = false; e.dataset.i = 1; e.innerHTML = `奥付から書名を調べています　${esc(b.title)}（${k}/${n}ページ目）`; } else if (e.dataset.i) { delete e.dataset.i; e.hidden = true; e.innerHTML = ''; } } });
// スキャンした本は、読み取りのデータがないと調べられない。受け取るかどうかをたずねる
function needData(e, n) {
  delete e.dataset.i; e.hidden = false; e.innerHTML = `スキャンした本${n}冊の書名を調べるには、文字の読み取りデータ（約55MB）が要ります。この端末に一度だけ受け取ります。<div class="acts"><button class="primary" data-k="get">受け取る</button><button data-k="later">あとで</button></div>`;
  e.onclick = async x => {
    const k = x.target.dataset.k; if (k === 'later') { cfg.set('isbnLater', 1); e.hidden = true; e.innerHTML = ''; toast('設定の「文字の読み取り」から、いつでも受け取れます'); }
    if (k === 'get') { try { await getData(t => { e.innerHTML = t; }); e.hidden = true; e.innerHTML = ''; nameAll(); } catch (z) { needData(e, n); toast(z.message, 1); } }
  };
}
async function getData(say) { if (!navigator.onLine) throw new Error('電波のある所で受け取ってください'); say('文字の読み取りデータを受け取っています…'); await O.warm(p => say(`文字の読み取りデータを受け取っています…${Math.round(p * 100)}%`)); if (!await O.has()) throw new Error('データを受け取れませんでした。もう一度試してください'); }
const nameAll = async () => { await prep(); await Tr.fast(); await nameQ(); await Tr.all(); await Ah.all(); };
async function nameOpen(id) {
  const P = pdf, ok = () => pdf === P && cur?.id === id; if (!rs().isbn || !I.due(S.book(id)) || !navigator.onLine) return; await new Promise(o => setTimeout(o, 6000)); if (!ok()) return;
  try { const r = await I.run(id, P, api, { go: ok }); if (r.ok) { named(id, r.changed, r.book); if (r.changed && ok()) { cur = S.book(id); head(); } } } catch (e) { console.warn('isbn', e); }
}

// ── 予告編と目次 ──
const guiding = new Set();
// 目次のページを読む（安いAI）。目次が続いていれば、続きのページも読む
async function readToc(id) {
  const P = pdf, n = P.numPages, file = S.book(id).file, shot = async ix => { const o = []; for (const i of ix) { if (P !== pdf) throw new Error('本を閉じたので止めました'); o.push({ n: i + 1, img: (await jpeg(P, i, 850, .7)).split(',')[1] }); } return o; };
  let to = Math.min(14, n); const mid = [.35, .6].map(f => Math.min(n - 1, Math.round(n * f))).filter(i => i >= to), r = (await api({ action: 'toc', fileName: file, total: n, pages: await shot([...new Set([...Array(to).keys(), ...mid])]) })).read; r.toc ??= []; r.tocPages ??= []; r.printed ??= [];
  const key = t => String(t.title).normalize('NFKC').replace(/\s/g, '');
  for (let k = 0; k < 4 && to < Math.min(n, n * .4 + 14); k++) {
    if (r.toc.length || r.tocPages.length ? !(r.tocPages.some(p => p >= to && p <= to + 1) || (k === 0 && r.more)) : k > 0) break;
    const a = to; to = Math.min(n, to + 10); const x = (await api({ action: 'toc', fileName: file, total: n, before: r.toc.map(t => t.title), pages: await shot(Array.from({ length: to - a }, (_, i) => a + i)) })).read, had = new Set(r.toc.map(key));
    r.toc.push(...(x.toc ?? []).filter(t => !had.has(key(t)))); r.tocPages.push(...(x.tocPages ?? [])); r.printed.push(...(x.printed ?? [])); if (!r.gist || r.gist.length < 200) r.gist = [r.gist, x.gist].filter(Boolean).join('\n'); if (!(x.tocPages ?? []).length) break;
  }
  return r;
}
async function makeGuide(id) {
  // 自動で作るのは目次だけ。読む目的は、本の中身を見て作る予告編の「この本で分かること」から選ぶ
  const { gist, more, ...r } = await readToc(id), guide = { ...r, questions: [], first: [] }, b = S.book(id);
  await S.save('book', id, { guide, ...(guide.title && !b.titleSet ? { title: guide.title, titleSet: true } : {}), ...(guide.author && !(b.isbn && b.author) ? { author: guide.author } : {}), ...(b.rtlSet || b.dir != null ? {} : { rtl: !!guide.vertical }) });
  if (cur?.id === id) { cur = S.book(id); head(); rd.repaint(); M.tools(); if (rd.rtl !== (cur.rtl !== false)) rd.set(readerOpt(cur)); }
}
// 目次を読み直す
async function redoToc(id) {
  const { toc, tocPages, printed } = await readToc(id), g = S.book(id).guide; if (!toc.length) throw new Error('目次のページが見つかりませんでした');
  const t0 = g.toc ?? [], k = t => String(t?.title).normalize('NFKC').replace(/\s/g, ''), first = (g.first ?? []).map(f => ({ ...f, index: toc.findIndex(t => k(t) === k(t0[f.index])) })).filter(f => f.index >= 0);
  await S.save('book', id, { guide: { ...g, toc, tocPages, printed, first }, at: null }); if (cur?.id === id) cur = S.book(id);
}
function guideDlg(auto) {
  const id = cur.id, g = cur.guide, p = pace(cur);
  if (!g) {
    dlg('予告編と目次', `<p>${guiding.has(id) ? 'AIが目次を読んでいます。1分ほどかかることがあります。待たずに読み始めても大丈夫です。' : 'AIが目次のページを読み取って、章へ飛べるようにします（約1円）。'}</p><div class="acts">${guiding.has(id) ? '' : '<button data-k="make">目次を読んでもらう</button>'}<button class="primary" data-k="read">このまま読み始める</button></div>${Tr.card(id)}`).onclick = e => { const k = e.target.dataset.k; if (k === 'read') shut(); if (k === 'make') run(); };
    const run = async () => { guiding.add(id); guideDlg(); try { await makeGuide(id); guiding.delete(id); if (cur?.id === id && $('dlg').open && $('dTitle').textContent === '予告編と目次') guideDlg(); else if (cur?.id === id) toast('目次ができました。「予告編と目次」から章へ飛べます'); } catch (e) { guiding.delete(id); if (cur?.id === id && $('dlg').open && $('dTitle').textContent === '予告編と目次') { guideDlg(); $('dBody').insertAdjacentHTML('afterbegin', `<p class="err">${esc(e.message)}</p>`); } else toast(e.message, 1); } };
    if (auto && navigator.onLine && !guiding.has(id)) run(); return;
  }
  const tg = Tr.ready(id) ? Tr.of(id).pre.gains.map(x => x.t) : null, qs = tg ?? [], own = (g.questions ?? []).includes(cur.question) || qs.includes(cur.question) ? '' : cur.question || '';
  dlg('予告編と目次', `${Tr.card(id)}<h3>${tg ? 'この本で分かること。読む目的を、1つ選ぶ' : '読む目的（なくてもいい）'}</h3>${tg ? `<div class="pick">${qs.map((q, i) => `<button data-q="${i}" class="${q === cur.question ? 'on' : ''}">${esc(q)}</button>`).join('')}</div>` : ''}<label>${tg ? '自分の言葉で書く' : '何を知るために読むか。書いておくと、開くたびに数秒だけ出ます'}<input id="gQ" value="${esc(own)}" placeholder="例：部下への聞き方を変えたい"></label><div class="acts"><button class="primary grow" data-k="read">読み始める（${blockMin()}分で約${p.block}ページ）</button></div>
  ${g.toc.length ? `<h3>目次</h3><div class="toc">${g.toc.map((t, i) => { const x = toPdf(cur, t.page) ?? cur.at?.p?.[i]; return `<button ${x == null ? 'disabled' : `data-p="${x}"`}><span>${esc(t.title)}</span><small>${t.page || (x != null ? x + 1 : '')}</small></button>`; }).join('')}</div>${g.printed?.length && g.toc.some(t => t.page) ? `<p class="sub">押した章とページがずれるときは、ここで直せます（今は${cur.shift || 0}ページ）。</p><div class="seg"><button data-h="-1">1ページ前へ</button><button data-h="1">1ページ後ろへ</button></div>` : '<p class="sub" id="gAt"></p>'}` : '<p class="sub">目次のページは見つかりませんでした。</p>'}<button class="link" data-k="toc">目次を読み直す（約1円）</button>`, () => { const v = $('gQ')?.value.trim(); if (v && cur?.id === id) { S.save('book', id, { question: v }); cur = S.book(id); head(); } }).onclick = async e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.q) { $('gQ').value = ''; await (tg ? Tr.choose(id, +t.dataset.q) : S.save('book', id, { question: qs[t.dataset.q] })); cur = S.book(id); head(); $('dBody').querySelectorAll('[data-q]').forEach(b => b.classList.toggle('on', b === t)); }
    if (t.dataset.k === 'toc') { t.disabled = true; t.textContent = '目次を読んでいます…'; try { await redoToc(id); if (cur?.id === id && t.isConnected) guideDlg(); else toast('目次を読み直しました'); } catch (x) { t.disabled = false; t.textContent = '目次を読み直す（約1円）'; toast(x.message, 1); } return; }
    if (t.dataset.k) shut(); if (t.dataset.p) { shut(); jump(+t.dataset.p); }
    if (t.dataset.h) { const y = $('dBody').scrollTop; await S.save('book', id, { shift: (cur.shift || 0) + +t.dataset.h }); cur = S.book(id); guideDlg(); $('dBody').scrollTop = y; }
  };
  if ($('gAt')) (async () => {
    const box = $('gAt'), was = JSON.stringify(cur.at?.p ?? null), a = await M.toc(), { n, all, tool } = await M.readN(); if (!box.isConnected || cur?.id !== id) return; if (JSON.stringify(cur.at?.p ?? null) !== was && document.activeElement !== $('gQ')) { const y = $('dBody').scrollTop; guideDlg(); $('dBody').scrollTop = y; return; }
    const miss = a.filter(x => x.p == null).length; box.textContent = !miss ? '章の場所は、本の文字から探しました。' : n < all ? (tool ? `目次にページ番号がないので、本の文字から章の場所を探しています。読み取りが進むと、飛べる章が増えます（いま ${n} / ${all}ページ）。` : '目次にページ番号がありません。文字の読み取りデータを受け取ると（設定から）、本の文字から章の場所を探します。') : '薄い色の章は、場所が見つかりませんでした。';
  })().catch(e => console.warn(e));
}

// ── 線 ──
let lastMark, linesC = { k: '', L: null };
// そのページの文字の場所（読み取りずみのときだけ）。線を引き始めたときと引き終わりで使う
async function linesOf(i) { const k = cur?.id + ':' + i; if (linesC.k === k && linesC.L) return linesC.L; const L = await M.peek(i).then(p => p?.lines ?? p?.boxes).catch(() => null); if (L?.length) linesC = { k, L }; return L; }
async function addStroke(page, k) {
  lastAct = Date.now(); const P = pdf, bk = cur.id;
  // コピーは指を離した瞬間に始めないとiPadに断られるので、文字は後から渡す
  let give; const text = new Promise(ok => { give = ok; }); if (rs().copy) clip(text);
  const L = await linesOf(page); let g = pick(L, k); if (g) k = g.k;
  const mine = () => S.marks(bk).filter(m => m.page === page && m.strokes?.length), hit = g && mine().find(m => m.strokes.some(q => touch(q, k) === 2)), near = lastMark && Date.now() - lastMark.t < 4000 && mine().find(m => m.id === lastMark.id && !m.memo && (g ? m.strokes.some(q => touch(q, k)) : !m.text)); let m = hit || near, st = [k];
  if (hit) { st = hit.strokes.filter(q => touch(q, k) !== 2); let u = k; for (const q of hit.strokes) if (touch(q, k) === 2) u = unite(u, q); st.push(pick(L, u)?.k ?? u); } else if (near) st = [...near.strokes, k];
  const V = k.o === 'v'; if (g) st.sort((a, b) => V ? (Math.abs(a.x - b.x) > a.w * .5 ? b.x - a.x : a.y - b.y) : (Math.abs(a.y - b.y) > a.h * .5 ? a.y - b.y : a.x - b.x));
  const t = g ? glue(st.map(q => pick(L, q)?.text)) : ''; give(t); const id = m?.id ?? S.newId(); lastMark = { id, t: Date.now() };
  await S.save('mark', id, m ? { strokes: st, ...(t ? { text: t } : {}) } : { book: bk, page, strokes: st, at: Date.now(), text: t }); rd.repaint(); markBar(id, t && rs().copy ? 'コピーしました' : ''); if (t) return;
  clearTimeout(addStroke['t' + id]);
  addStroke['t' + id] = setTimeout(async () => {
    const d = S.items.get(id)?.data; if (!d || d.deleted || d.text) return;
    // まだ読み取っていないページは、iPadの中で読み取ってから取り出す。だめならAIに読んでもらう
    try { if (P === pdf && await O.has()) { const p = await M.need(page), q = d.strokes.map(z => pick(p.lines, z)); if (q.some(Boolean)) { await S.save('mark', id, { text: glue(q.map(z => z?.text)), strokes: d.strokes.map((z, i) => q[i]?.k ?? z) }); rd.pdf && rd.repaint(); if (barId === id) markBar(id); return; } } } catch (e) { console.warn(e); }
    try { if (P === pdf) await S.put('blobs', await cropMark(P, d.page, d.strokes), 'm:' + id); } catch (e) { console.warn(e); } readMarks();
  }, 4200);
}
async function clip(t) {
  try { if (typeof t !== 'string' && window.ClipboardItem) await navigator.clipboard.write([new ClipboardItem({ 'text/plain': t.then(x => { if (!x) throw new Error('文字なし'); return new Blob([x], { type: 'text/plain' }); }) })]); else { const x = await t; if (x) await navigator.clipboard.writeText(x); else return false; } return true; } catch (e) { console.warn('copy', e); return false; }
}
// 線を引いたあと・線を押したときに出る帯：コピー、メモ、消す
let barId = null, barT;
const barOff = () => { clearTimeout(barT); barId = null; $('mkb').hidden = true; };
function markBar(id, note, stay) {
  const m = S.items.get(id)?.data; if (!m || m.deleted) return barOff(); barId = id; clearTimeout(barT); const e = $('mkb'); e.hidden = false;
  e.innerHTML = `<p>${note ? `<b>${note}</b>` : ''}${m.text ? esc(m.text) : '文字を読んでいます…'}</p><button data-k="copy" ${m.text ? '' : 'disabled'}>コピー</button><button data-k="memo">メモ</button><button class="danger" data-k="del">消す</button>`; if (!stay) barT = setTimeout(barOff, 6000);
  e.onclick = async x => {
    const k = x.target.dataset.k; if (!k) return; if (k === 'copy') { const ok = await clip(S.items.get(id).data.text); return markBar(id, ok ? 'コピーしました' : 'コピーできませんでした'); } if (k === 'memo') { barOff(); return markDlg(id); }
    if (k === 'del') { await S.save('mark', id, { deleted: true }); if (lastMark?.id === id) lastMark = null; rd.repaint(); clearTimeout(barT); e.innerHTML = '<p>線を消しました</p><button data-k="undo">元に戻す</button>'; barT = setTimeout(barOff, 5000); } if (k === 'undo') { await S.save('mark', id, { deleted: false }); rd.repaint(); markBar(id); }
  };
}
let reading = false; const failed = new Map();
// only：「読み直す」を押した線。自動のほうは、設定で切れる
async function readMarks(only) {
  if (reading || !navigator.onLine || !only && rs().mark === false) return; reading = true;
  try {
    for (;;) {
      const r = [...S.items.values()].find(r => r.kind === 'mark' && !r.data.deleted && !r.data.text && (!only || r.id === only) && Date.now() - r.data.at > 4000 && !(lastMark?.id === r.id && Date.now() - lastMark.t < 4000) && (failed.get(r.id) || 0) < 2 && (r.data.book === cur?.id || r.hasCrop !== false)); if (!r) break;
      let im = await S.get('blobs', 'm:' + r.id); if (!im && cur?.id === r.data.book && pdf) im = await cropMark(pdf, r.data.page, r.data.strokes).catch(() => null);
      if (!im) { r.hasCrop = false; if (r.data.book === cur?.id) failed.set(r.id, 9); continue; }
      try { const { text } = await api({ action: 'readMark', img: im }); if (!text) { failed.set(r.id, 9); continue; } if (!S.items.get(r.id).data.text) await S.save('mark', r.id, { text }); await S.del('blobs', 'm:' + r.id); rd.pdf && rd.repaint(); }
      catch (e) { failed.set(r.id, (failed.get(r.id) || 0) + 1); console.warn(e); if (!navigator.onLine) break; }
    }
  } finally { reading = false; }
}
function markDlg(id) {
  const m = S.items.get(id).data, b = S.book(m.book);
  dlg(`${label(b, m.page)}ページの線`, `<label>線を引いた文<textarea id="mT" placeholder="${failed.has(id) ? '文字を読めませんでした。自分で入れるか、読み直してください' : rs().mark === false ? 'まだ文字にしていません。「読み直す」を押すと、AIが読みます' : 'AIが文字にしています'}">${esc(m.text)}</textarea></label><label>ひとことメモ<textarea id="mM" placeholder="思ったことを一言">${esc(m.memo)}</textarea></label><div class="acts"><button class="primary grow" data-k="ok">保存</button>${m.text ? '' : '<button data-k="re">読み直す</button>'}<button class="danger" data-k="del">線を消す</button></div>`).onclick = async e => {
    const k = e.target.dataset.k; if (!k) return;
    if (k === 'ok') { const t = $('mT').value.trim(), o = $('mM').value.trim(); if (t !== (S.items.get(id).data.text || '') && t || o !== (m.memo || '')) await S.save('mark', id, { ...(t ? { text: t } : {}), memo: o }); }
    if (k === 're') { failed.delete(id); readMarks(id); toast('もう一度読んでいます'); }
    if (k === 'del') { await S.save('mark', id, { deleted: true }); await S.del('blobs', 'm:' + id); }
    shut(); if (cur) rd.repaint();
  };
}
function marksDlg(id) {
  const b = S.book(id), ms = S.marks(id); readMarks();
  dlg('線を引いた所', ms.length ? ms.map(m => `<div class="mi"><p>${m.text ? esc(m.text) : failed.has(m.id) ? '（文字を読めませんでした）' : rs().mark === false ? '（まだ文字にしていません）' : '（文字にしています）'}</p>${m.memo ? `<p class="memo">${esc(m.memo)}</p>` : ''}<div class="row"><span>${label(b, m.page)}ページ</span>${cur ? `<button class="link" data-p="${m.page}">ページを開く</button>` : ''}${m.text ? `<button class="link" data-c="${m.id}">コピー</button>` : ''}<button class="link" data-m="${m.id}">直す・メモ・消す</button></div></div>`).join('') + '<div class="acts"><button data-ca>全部コピー</button><button data-n>読書ノートを作る</button></div>' : '<p>まだ線がありません。Apple Pencilで文字をなぞると、そのまま線になります。指で引くときは、下の「指で線を引く」を押してください。</p>').onclick = e => { const t = e.target.dataset; if (t.p) { shut(); jump(+t.p); } if (t.m) markDlg(t.m); if ('n' in t) noteDlg(id); if (t.c || 'ca' in t) { const a = S.marks(id).filter(m => m.text && (!t.c || m.id === t.c)); clip(t.c ? a[0]?.text ?? '' : a.map(m => `${m.text}（${label(b, m.page)}ページ）${m.memo ? '\n　' + m.memo : ''}`).join('\n\n')).then(ok => toast(ok ? (t.c ? 'コピーしました' : `${a.length}件コピーしました`) : 'コピーできませんでした', !ok)); } };
}

// ── 読書ノート → Book List ──
const norm = s => String(s).normalize('NFKC').toLowerCase().replace(/[\s　・:：\-―—~〜!！?？「」『』()（）【】\[\]]/g, '');
async function noteDlg(id) {
  const b = S.book(id), ms = S.marks(id), n = b.note ?? {}, p = pace(b), wait = ms.filter(m => !m.text && !failed.has(m.id)).length;
  const el = dlg('読書ノート', `<p class="sub">線 ${ms.length}本${p.sec ? '・読んだ時間 ' + mins(p.sec) : ''}${b.noteAt ? '・' + md(b.noteAt) + 'に保存済み' : ''}</p>${wait ? `<p class="sub">まだ文字になっていない線が${wait}本あります。</p>` : ''}
  <div class="acts"><button data-k="ai" ${ms.some(m => m.text) ? '' : 'disabled'}>線から下書きを作る</button></div>${ms.length ? '' : '<p class="sub">線がないので下書きは作れません。自分で書いて保存できます。</p>'}
  <label>この本から受け取ったこと<textarea id="n1">${esc(n.summary)}</textarea></label><label>要点（1行に1つ）<textarea id="n2" rows="5">${esc((n.points ?? []).map(x => x.text + (x.page ? `（p.${x.page}）` : '')).join('\n'))}</textarea></label>
  ${b.question ? `<label>読む目的への答え：${esc(b.question)}<textarea id="n3">${esc(n.answer)}</textarea></label>` : ''}<label>試すこと（1行に1つ）<textarea id="n4">${esc((n.actions ?? []).join('\n'))}</textarea></label>
  <label>評価</label><div class="seg" id="nS">${[1, 2, 3, 4, 5].map(i => `<button data-star="${i}" class="${n.star === i ? 'on' : ''}">${'☆'.repeat(i)}</button>`).join('')}</div><label>読み終えた日<input type="date" id="nD" value="${b.finished ? day(b.finished) : ''}"></label>
  <h3>保存先（NotionのBook List）</h3><div class="pick" id="nB"><p class="sub">${b.notion ? 'この本のページに保存します。' : 'Book Listを調べています…'}</p></div><p class="err" id="nE"></p><div class="acts"><button class="primary grow" data-k="save" ${b.notion ? '' : 'disabled'}>Book Listに保存</button></div>`, () => keep());
  let star = n.star, to = b.notion ? { id: b.notion, url: b.url } : null, dead = false, busy = false; const lines = v => v.split('\n').map(s => s.replace(/^\s*[-・]\s*/, '').trim()).filter(Boolean);
  const read = () => ({ summary: $('n1').value.trim(), points: lines($('n2').value).map(t => { const m = t.match(/^(.*?)（p\.(\d+)）$/); return m ? { text: m[1], page: +m[2] } : { text: t }; }), answer: $('n3')?.value.trim() || '', actions: lines($('n4').value), star });
  const keep = () => { dead = true; const v = JSON.stringify(read()); if (v !== JSON.stringify(S.book(id)?.note ?? {}) && (read().summary || read().points.length || read().actions.length || star)) S.save('book', id, { note: read() }); };
  el.onclick = async e => {
    const t = e.target.closest('button'); if (!t || busy) return;
    if (t.dataset.star) { star = star === +t.dataset.star ? undefined : +t.dataset.star; $('nS').querySelectorAll('button').forEach(x => x.classList.toggle('on', +x.dataset.star === star)); }
    if (t.dataset.b) { to = t.dataset.b === 'new' ? { fresh: true } : { id: t.dataset.b, url: t.dataset.u }; $('nB').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === t)); el.querySelector('[data-k=save]').disabled = false; }
    if (t.dataset.k === 'ai') {
      if ((read().summary || read().points.length) && !t.dataset.sure) { t.dataset.sure = 1; t.textContent = 'もう一度押すと、今の文を書きかえます'; return; }
      busy = true; t.disabled = true; t.textContent = '下書きを作っています…'; $('nE').textContent = '';
      try { const r = (await api({ action: 'note', title: b.title, author: b.author, question: b.question, marks: S.marks(id).filter(m => m.text).map(m => ({ page: label(b, m.page), text: m.text, memo: m.memo })) })).note; if (dead) S.save('book', id, { note: { ...r, star } }); else { $('n1').value = r.summary ?? ''; $('n2').value = (r.points ?? []).map(x => x.text + (x.page ? `（p.${x.page}）` : '')).join('\n'); if ($('n3')) $('n3').value = r.answer ?? ''; $('n4').value = (r.actions ?? []).join('\n'); } }
      catch (x) { if (!dead) $('nE').textContent = x.message; } busy = false; if (!dead) { t.disabled = false; t.textContent = '線から下書きを作る'; delete t.dataset.sure; }
    }
    if (t.dataset.k === 'save') {
      busy = true; t.disabled = true; t.textContent = '保存しています…'; $('nE').textContent = ''; const v = read(), date = $('nD').value;
      try { const r = await saveNotion(id, to, v, star, date); busy = false; onClose = null; shut(); renderShelf(); toast(r); } catch (x) { console.error(x); busy = false; if (!dead) { $('nE').textContent = x.message; t.disabled = false; t.textContent = 'Book Listに保存'; if (S.book(id).notion) to = { id: S.book(id).notion, url: S.book(id).url }; } }
    }
  };
  if (!b.notion) try {
    const key = norm(b.title), q = b.title.split(/[\s　:：―—(（【]/)[0].slice(0, 12), r = await api({ action: 'books', q }, 'book-clip'); if (dead) return;
    const hit = r.books.filter(x => { const k = norm(x.title); return k && (k.includes(key) || key.includes(k)); }), oth = r.books.filter(x => !hit.includes(x)).slice(0, 4);
    $('nB').innerHTML = `<button data-b="new">新しいページを作る</button>` + [...hit, ...oth].map(x => `<button data-b="${esc(x.id)}" data-u="${esc(x.url)}">「${esc(x.title)}」に追記する${x.app ? `<br><small class="sub">${esc(x.app)}${x.finish ? '・' + esc(x.finish) + ' 読了' : ''}</small>` : ''}</button>`).join('');
    (hit.length === 1 ? $('nB').children[1] : hit.length ? null : $('nB').children[0])?.click();
  } catch (x) { if (!dead) $('nB').innerHTML = `<p class="err">${esc(x.message)}</p>`; }
}
// 途中で失敗しても、もう一度押せば続きから保存できるように、1段ごとに記録する
async function saveNotion(id, to, note, star, date) {
  let b = S.book(id); await S.save('book', id, { note }); const score = star ? '☆'.repeat(star) : '';
  if (!to.id) {
    let hit = {}; try { const r = await api({ action: 'searchBooks', q: b.title }, 'book-clip'); hit = r.items.find(x => { const a = norm(x.title), k = norm(b.title); return a && (a.includes(k) || k.includes(a)); }) ?? {}; } catch {}
    const { book } = await api({ action: 'newBook', title: b.title, author: b.author || hit.author || '', year: +(b.issued || '').slice(0, 4) || hit.year, app: '自炊', finishDay: date, description: hit.description || '' }, 'book-clip');
    to = { id: book.id, url: book.url }; await S.save('book', id, { notion: to.id, url: to.url });
    try { const c = await coverOf(id); if (c) { const f = new FormData(); f.append('action', 'uploadCover'); f.append('pageId', to.id); f.append('file', await (await fetch(c)).blob(), 'cover.jpg'); await api(f, 'book-clip'); } } catch (e) { console.warn('cover', e); }
    if (score) await api({ action: 'updateBook', pageId: to.id, info: { score } }, 'book-clip');
  } else {
    await S.save('book', id, { notion: to.id, url: to.url }); const { info } = await api({ action: 'bookInfo', pageId: to.id }, 'book-clip'), up = { ...(score ? { score } : {}), ...(date && !info.finish ? { finish: date } : {}) };
    if (Object.keys(up).length) await api({ action: 'updateBook', pageId: to.id, info: up }, 'book-clip');
  }
  b = S.book(id); const ms = S.marks(id).filter(m => m.text && !m.sent);
  for (let i = 0; i < ms.length; i += 40) { const g = ms.slice(i, i + 40); await api({ action: 'save', pageId: to.id, clips: g.map(m => ({ quote: m.text, points: m.memo || '', note: `p.${label(b, m.page)}` })) }, 'book-clip'); for (const m of g) await S.save('mark', m.id, { sent: true }); }
  if (note.summary || note.points.length || note.answer || note.actions.length) { const p = pace(b), r = await api({ action: 'saveNote', pageId: to.id, note, question: b.question, oldBlocks: b.noteBlocks ?? [], stats: [`線 ${S.marks(id).length}本`, p.sec ? `読んだ時間 ${mins(p.sec)}` : ''].filter(Boolean).join('・') }); await S.save('book', id, { noteBlocks: r.blocks }); }
  await S.save('book', id, { noteAt: Date.now() }); return 'Book Listに保存しました';
}

const M = menu({ autoDlg: b => autoDlg(b), trail: id => Tr.card(id), trailOn: id => !!Tr.of(id), trailDrop: id => Tr.drop(id), endAudio: id => endAudio(id), idle: () => Date.now() - lastAct, from: b => { const s = span(b); return s && !s.only ? s.a : null; }, when: b => { const s = span(b); return s && Log.say(b, s); }, toast, dlg, shut, rd, api, stream, cur: () => cur, setCur: b => { cur = b; }, pdf: () => pdf, head, ui, leave, openBook, swap, jump, guideDlg, marksDlg, noteDlg, toPdf, pace, md, mins, renderShelf, cov, coverOf, setCover, firstPage: async (id, size) => { const p = await openPdf(id, size); try { return await jpeg(p, 0, 420, .8); } finally { p.destroy(); } } });
function shelfNote(s) { if (importing) return; const e = $('imp'); if (s) { e.hidden = false; e.dataset.i = 1; e.textContent = s; } else if (e.dataset.i) { delete e.dataset.i; e.hidden = true; e.innerHTML = ''; } }
const Ah = ahead({ api, sync, ready: () => cfg.get('in', 0), cur: () => rdy ? cur : null, pdf: () => pdf, busy: () => !!cur || importing || document.hidden, note: s => shelfNote(s) });
if (cfg.get('ahRun', 0)) { cfg.set('ahRun', 0); cfg.set('ahOff', 1); }   // 文字を読んでいる途中でアプリが止まったら、本棚での読み取りはやめる（本を開けば読める）
setInterval(() => { if (cur && rdy && !document.hidden) { Ah.all(); Tr.all(); } }, 45000); setInterval(() => { if (!document.hidden) Tr.fast(); }, 8000);
const Tr = trailer({ $, esc, api, sync, toast, shut, rd, ready: () => cfg.get('in', 0), cur: () => rdy ? cur : null, pdf: () => pdf, busy: () => !!cur || importing || document.hidden, note: s => shelfNote(s), halt: () => importing || document.hidden, rest: () => rs().rest !== false, cover: id => cov.get(id), label: (id, i) => label(S.book(id), i), noteDlg: id => noteDlg(id),
  dark: v => { tint(); if (v) lastAct = Date.now(); }, changed: () => { if (!$('shelf').hidden && !Tr.on()) renderShelf(); }, renew: id => { if (cur?.id === id) { cur = S.book(id); head(); } },
  read: async id => { if (cur?.id !== id) { if (S.book(id).status === 'done') await S.save('book', id, { status: 'reading', page: 0 }); await openBook(id); } }, toc: async id => { if (cur?.id !== id) await openBook(id); if (cur?.id === id) guideDlg(); }, go: async (id, p) => { if (cur?.id !== id) await openBook(id, true); if (cur?.id === id) jump(p); } });
const Ear = ear({ hero: () => heroId, earList: () => earList(), info: id => { shut(); bookInfo(id); }, Ah: () => Ah, $, esc, toast, dlg, shut, cfg, api, mins, ic, sb, SB, spend, sync, rd, book: () => cur, pdf: () => pdf, cover: id => cov.get(id), toc: () => M.toc(), need: (i, f) => M.need(i, f), peek: i => M.peek(i), ui: v => ui(v), reading: () => !$('reader').hidden && rdy, touch: () => { lastAct = Date.now(); } });
$('rRead').onclick = () => Ear.read();
$('rEar').onclick = () => Ear.makeDlg();

// ── 設定・ログイン ──
const mb = n => n >= 1e9 ? (n / 1e9).toFixed(2) + 'GB' : n >= 1e5 ? (n / 1e6).toFixed(1) + 'MB' : n ? Math.max(1, Math.round(n / 1e3)) + 'KB' : '0';
// 消してよいもの（また作れるもの）だけを選んで消す。本・線・記録には触れない
// ── ストレージ：端末に入っている本と大きさ。読んでいない本のPDFを、まとめて消せる ──
let stSort = 'big';
// クラウド（Supabase）にある音声。本ごとにまとめて、いらないものを消す
const CLOUD = 'deepbook-audio';
// 本ごとの記録（読んだページ・線・しおり・読んだ時間・予告編など）。本棚から削除した本の残りも出す
function records() {
  const G = new Map(), enc = new TextEncoder();
  for (const r of S.items.values()) { if (r.kind === 'folder' || Object.keys(r.data).every(k => k === 'deleted')) continue; const id = r.kind === 'book' ? r.id : r.data.book; if (!id) continue; if (!G.has(id)) G.set(id, { id, size: 0, n: {} }); const g = G.get(id), d = r.data; g.size += enc.encode(JSON.stringify(d)).length;
    if (r.kind === 'book') { g.b = d; if (d.bm?.length) g.n.bm = d.bm.length; } else if (r.kind === 'mark' && d.deleted) g.n.old = (g.n.old || 0) + 1; else if (r.kind === 'session') { g.n.sec = (g.n.sec || 0) + (d.sec || 0); } else if (!d.deleted) g.n[r.kind] = (g.n[r.kind] || 0) + 1; }
  return [...G.values()].map(g => ({ ...g, t: g.b?.title ?? '名前の記録がない本', gone: !g.b || !!g.b.deleted })).sort((x, y) => y.gone - x.gone || x.t.localeCompare(y.t, 'ja', { numeric: true }));
}
// 読み終えた本・消した本の音声は、クラウドにためておかない（続きの用意も止める）
async function endAudio(id) {
  const L = [...S.items.values()].filter(r => r.kind === 'audio' && !r.data.deleted && r.data.book === id).map(r => ({ id: r.id })), av = S.items.get('av-' + id)?.data; if (!L.length && !av?.on) return;
  try { if (av?.on) await Ah.stop(id); for (const a of L) { await api({ action: 'del', id: a.id }, 'deepbook-voice'); await Ear.drop(a.id); } if (L.length) toast(`この本の音声${L.length}本も、クラウドから消しました`); }
  catch (e) { console.warn(e); toast('この本の音声を消せませんでした。設定の「クラウドの中を見る・消す」から消せます', 1); }
}
async function cloudDlg() {
  const seg = '<div class="seg"><button data-c="dev">この端末</button><button class="on" data-c="cloud">クラウド</button></div>', back = () => { $('dBody').onclick = e => { if (e.target.dataset.c === 'dev') storageDlg(); }; };
  dlg('ストレージ', seg + '<p class="sub" id="clW">クラウドを調べています…</p>'); back(); let F;
  try { const { data } = await sb.auth.getSession(), u = data.session?.user?.id; if (!u) throw new Error(navigator.onLine ? 'ログインし直してください' : '電波のある所で見られます'); F = []; for (let o = 0; ; o += 1000) { const { data: d, error } = await sb.storage.from(CLOUD).list(u, { limit: 1000, offset: o }); if (error) throw new Error('クラウドを調べられませんでした'); F.push(...d.filter(x => x.id).map(x => ({ id: x.name.replace(/\.mp3$/, ''), path: `${u}/${x.name}`, size: x.metadata?.size ?? 0 }))); if (d.length < 1000) break; } } catch (e) { if ($('clW')) { $('clW').className = 'err'; $('clW').textContent = e.message; } return; }
  if (!$('clW')) return; const G = new Map(); for (const f of F) { const a = S.audio(f.id), k = a ? a.book : ''; if (!G.has(k)) G.set(k, { t: a ? S.book(a.book)?.title ?? a.bt : '記録のない音声', L: [] }); G.get(k).L.push({ ...f, a }); }
  const B = [...G.entries()].map(([k, g]) => ({ k, ...g, size: g.L.reduce((n, f) => n + f.size, 0) })).sort((x, y) => y.size - x.size), all = F.reduce((n, f) => n + f.size, 0), on = new Set(), heard = F.filter(f => { const a = S.audio(f.id); return !a || a.done; }), recs = records(), ron = new Set();
  const row = f => `<label class="stb"><input type="checkbox" data-f="${f.id}" ${on.has(f.id) ? 'checked' : ''}><span><b>${esc(f.a?.title ?? f.id)}</b><small>${f.a ? `${mins(f.a.sec)}・${f.a.done ? '聞き終えた' : f.a.pos ? '途中まで聞いた' : 'まだ聞いていない'}` : '本棚の記録にはない音声です'}</small></span><em>${mb(f.size)}</em></label>`;
  dlg('ストレージ', `${seg}<p class="stT"><b>${mb(all + recs.reduce((n, g) => n + g.size, 0))}</b>を使っています<span class="sub">　音声 ${F.length}本・本の記録 ${recs.length}冊</span></p><p class="sub">クラウド（Supabase）にあるのは、耳で聞く音声と、本の記録です。本のPDFと、読み取った文字の控えは置いていません。Supabaseの無料の上限は、ほかの自作アプリの分も合わせて、音声が1GB、記録が500MBです。</p><div id="clA"><h2>音声</h2>${heard.length ? `<div class="acts"><button data-c="heard">聞き終えた音声を選ぶ（${heard.length}本・${mb(heard.reduce((n, f) => n + f.size, 0))}）</button></div>` : ''}<div id="clR"></div>${F.length ? '<div class="stF"><p class="sub" id="stN"></p><button class="danger" id="clY" disabled>選んだ音声を消す</button></div><p class="sub">全部の端末から消えます。本と、読んだ記録は残ります。</p>' : '<p class="sub">まだ音声はありません。</p>'}</div>
    <div id="clB"><h2>本の記録</h2>${recs.length ? `<p class="sub">線・しおり・読んだページ・読んだ時間・予告編・小さい表紙などです。小さいので、空きを作るために消す必要はありません。</p><div id="rcR"></div><div class="stF"><p class="sub" id="rcN"></p><button class="danger" id="rcY" disabled>選んだ本の記録を消す</button></div><p class="sub">本棚からも、全部の端末から消えます。この端末のPDFと、その本の音声も消えます。ホームの読んだ時間からも引かれます。元には戻せません。</p>` : '<p class="sub">まだありません。</p>'}</div>`);
  const draw = () => { $('clR').innerHTML = B.map(g => `<h3>${esc(g.t)}　${mb(g.size)}</h3>${g.L.sort((x, y) => (x.a?.from ?? 0) - (y.a?.from ?? 0)).map(row).join('')}`).join(''); foot(); }, foot = () => { const y = $('clY'); if (!y) return; y.disabled = !on.size; delete y.dataset.ok; y.textContent = '選んだ音声を消す'; $('stN').textContent = on.size ? `${on.size}本・${mb(F.filter(f => on.has(f.id)).reduce((n, f) => n + f.size, 0))}` : '消す音声を選んでください'; };
  const what = g => [g.gone ? '本棚から削除ずみ' : '', g.n.mark ? `線 ${g.n.mark}本` : '', g.n.bm ? `しおり ${g.n.bm}` : '', g.n.sec ? `読んだ時間 ${mins(g.n.sec)}` : '', g.n.trailer ? '予告編' : '', g.n.cover ? '表紙' : '', g.n.old ? `消した線の残り ${g.n.old}` : ''].filter(Boolean).join('・') || '書名とページだけ';
  const rfoot = () => { const y = $('rcY'); if (!y) return; y.disabled = !ron.size; delete y.dataset.ok; y.textContent = '選んだ本の記録を消す'; $('rcN').textContent = ron.size ? `${ron.size}冊` : '消す本を選んでください'; };
  if (recs.length) $('rcR').innerHTML = recs.map(g => `<label class="stb"><input type="checkbox" data-r="${g.id}"><span><b>${esc(g.t)}</b><small>${what(g)}</small></span><em>${mb(g.size)}</em></label>`).join('');
  draw(); rfoot(); $('dBody').onchange = e => { const rc = e.target.dataset.r; if (rc) { e.target.checked ? ron.add(rc) : ron.delete(rc); return rfoot(); } const id = e.target.dataset.f; if (!id) return; e.target.checked ? on.add(id) : on.delete(id); foot(); };
  $('dBody').onclick = async e => {
    const c = e.target.dataset.c; if (c === 'dev') return storageDlg(); if (c === 'heard') { for (const f of heard) on.add(f.id); return draw(); } if (e.target.id === 'rcY') return wipeBooks(e.target, [...ron]); if (e.target.id !== 'clY') return; const y = e.target; if (!y.dataset.ok) { y.dataset.ok = 1; y.textContent = `もう一度押すと、${on.size}本を消します`; return; }
    y.disabled = true; const L = F.filter(f => on.has(f.id)); try { for (let i = 0; i < L.length; i += 100) { const { error } = await sb.storage.from(CLOUD).remove(L.slice(i, i + 100).map(f => f.path)); if (error) throw new Error('クラウドから消せませんでした'); } for (const f of L) await Ear.drop(f.id); toast(`${L.length}本を消して、${mb(L.reduce((n, f) => n + f.size, 0))}空けました`); } catch (x) { toast(x.message, 1); } cloudDlg();
  };
}
async function wipeBooks(y, L) {
  if (Ear.busy()) return toast('音声を作り終わってから消してください', 1); if (!y.dataset.ok) { y.dataset.ok = 1; y.textContent = `もう一度押すと、${L.length}冊の記録を全部消します`; return; }
  y.disabled = true; let n = 0;
  try {
    for (const id of L) {
      await endAudio(id); if (S.audios().some(a => a.book === id)) throw new Error('音声をクラウドから消せなかったので、途中で止めました');
      await Tr.drop(id); await S.wipe(id); await S.dropFile(id); await S.dropTexts(id); await S.del('blobs', 'c:' + id); await S.del('blobs', 's:' + id); cov.delete(id); if (cfg.get('last', null) === id) cfg.set('last', null); n++;
    }
  } catch (e) { toast(e.message, 1); }
  for (let i = 0; syncing && i < 50; i++) await new Promise(o => setTimeout(o, 100)); await sync(); await renderShelf(); if (n === L.length) toast(S.dirtyRows().length ? `${n}冊の記録を消しました。クラウドからは、次につながったときに消えます` : `${n}冊の記録を、クラウドからも消しました`, S.dirtyRows().length ? 1 : 0); cloudDlg();
}
async function storageDlg() {
  dlg('ストレージ', '<p class="sub">大きさを調べています…</p>'); const mine = $('dBody').firstChild; const [fs, x, tool, q, ak] = await Promise.all([S.all('files'), S.textSize(), O.toolSize(), navigator.storage?.estimate?.().catch(() => null), S.keys('blobs', IDBKeyRange.bound('a:', 'a:\uffff'))]); if (!mine.isConnected) return;
  const pdfs = fs.reduce((a, f) => a + f.size, 0), au = ak.reduce((a, k) => a + (S.audio(k.slice(2))?.size || 0), 0), all = pdfs + au + x.bytes + tool, seen = b => Math.max(b.last || 0, b.finished || 0), W = 864e5;
  const parts = [['本のPDF', pdfs, '#1f4e6b'], ['音声', au, '#c98a3c'], ['読み取った文字', x.bytes, '#6d9b7b'], ['OCRの本体', tool, '#a9a49a']], L = fs.map(f => ({ f, b: S.book(f.id) ?? { title: '記録を消した本', pages: 1 } })), on = new Set();
  const ago = t => { if (!t) return 'まだ読んでいない'; const d = Math.floor((Date.now() - t) / W); return d < 1 ? '今日読んだ' : d < 30 ? `${d}日前に読んだ` : d < 365 ? `${Math.floor(d / 30)}か月前に読んだ` : `${Math.floor(d / 365)}年以上読んでいない`; };
  const st = b => b.status === 'done' ? '読了' : b.status === 'reading' ? `読書中 ${Math.round(((b.page || 0) + 1) / b.pages * 100)}%` : '未読';
  dlg('ストレージ', `<div class="seg"><button class="on" data-c="dev">この端末</button><button data-c="cloud">クラウド</button></div><p class="stT"><b>${mb(all)}</b>を使っています${q?.quota ? `<span class="sub">　残りの目安 ${mb(Math.max(0, q.quota - q.usage))}</span>` : ''}</p><div class="stB">${parts.map(([, n, c]) => n ? `<i style="flex:${n / (all || 1)};background:${c}"></i>` : '').join('')}</div><ul class="stL">${parts.map(([l, n, c]) => `<li><i style="background:${c}"></i>${l}<span>${mb(n)}</span></li>`).join('')}</ul>
    <h3>この端末にある本　${L.length}冊</h3>${L.length ? `<div class="seg"><button data-o="big">大きい順</button><button data-o="old">長く読んでいない順</button></div><div id="stR"></div><div class="stF"><p class="sub" id="stN"></p><button class="danger" id="stY" disabled>選んだ本のPDFを消す</button></div><p class="sub">消えるのは、この端末のPDFだけです。本棚の表示・線・メモ・読んだ記録は残り、同じPDFを入れ直すと続きから読めます。もう一度読む本は、元のPDFがNASなどにあるか確かめてから消してください。</p>` : '<p class="sub">まだありません。</p>'}`);
  $('dBody').onclick = e => { if (e.target.dataset.c === 'cloud') cloudDlg(); }; if (!L.length) return;
  const draw = () => {
    L.sort((a, b) => stSort === 'big' ? b.f.size - a.f.size : seen(a.b) - seen(b.b) || b.f.size - a.f.size); $('dBody').querySelectorAll('[data-o]').forEach(b => b.classList.toggle('on', b.dataset.o === stSort));
    $('stR').innerHTML = L.map(({ f, b }) => `<label class="stb"><input type="checkbox" data-b="${f.id}" ${on.has(f.id) ? 'checked' : ''}>${cov.get(f.id) ? `<img src="${cov.get(f.id)}" alt="">` : '<i></i>'}<span><b>${esc(b.title)}</b><small>${st(b)}・${ago(seen(b))}</small></span><em>${mb(f.size)}</em></label>`).join('');
  };
  const foot = () => { const n = L.filter(o => on.has(o.f.id)).reduce((a, o) => a + o.f.size, 0), y = $('stY'); y.disabled = !on.size; delete y.dataset.ok; y.textContent = '選んだ本のPDFを消す'; $('stN').textContent = on.size ? `${on.size}冊・${mb(n)}` : '消す本を選んでください'; return n; };
  await Promise.all(L.map(o => coverOf(o.f.id).catch(() => null))); if (!$('stR')) return; draw(); foot();
  $('dBody').onchange = e => { const id = e.target.dataset.b; if (!id) return; e.target.checked ? on.add(id) : on.delete(id); foot(); };
  $('dBody').onclick = async e => {
    if (e.target.dataset.c === 'cloud') return cloudDlg(); if (e.target.dataset.o) { stSort = e.target.dataset.o; return draw(); } if (e.target.id !== 'stY') return; const y = e.target; if (Ear.busy()) return toast('音声を作り終わってから消してください', 1);
    if (!y.dataset.ok) { y.dataset.ok = 1; y.textContent = `もう一度押すと、${on.size}冊のPDFを消します`; return; }
    y.disabled = true; const n = L.filter(o => on.has(o.f.id)).reduce((a, o) => a + o.f.size, 0), c = on.size; try { for (const id of on) { await coverOf(id); await S.dropFile(id); } toast(`${c}冊のPDFを消して、${mb(n)}空けました`); } catch (z) { toast('消せませんでした：' + z.message, 1); } await renderShelf(); storageDlg();
  };
}
async function cacheDlg() {
  dlg('キャッシュを消す', '<p class="sub">大きさを調べています…</p>'); const mine = $('dBody').firstChild, x = await S.textSize(); if (!mine.isConnected) return;
  const row = (k, l, n, note, on) => `<label class="sw"><span>${l}　${mb(n)}<small>${note}</small></span><input type="checkbox" data-c="${k}" ${on && n ? 'checked' : ''} ${n ? '' : 'disabled'}></label>`;
  dlg('キャッシュを消す', `${row('text', '読み取った文字', x.bytes, x.pages ? `${x.books}冊・${x.pages}ページ分。消すと、検索やコピーの前にもう一度読み取ります${x.ai ? `。うち${x.ai}ページはAIで読んだ分で、AIで読み直すと料金がかかります` : ''}` : 'まだありません', true)}<label class="sw"><span>自動の読み取りも切る<small>切らないと、次に本を開いたときにまた読み取りが始まります</small></span><input type="checkbox" data-c="off" ${rs().auto ? 'checked' : 'disabled'}></label><p class="sub">OCRの本体、本のPDF、線、しおり、フォルダ、読書の記録は消えません。</p><div class="acts"><button class="danger" id="czY" ${x.bytes ? '' : 'disabled'}>選んだものを消す</button><button id="czN">やめる</button></div>`);
  const on = k => !!$('dBody').querySelector(`[data-c=${k}]`)?.checked; $('czN').onclick = settings;
  $('czY').onclick = async () => { const c = on('off'); if (!on('text')) return toast('消すものを選んでください', 1); $('czY').disabled = true; try { O.halt(); await S.dropAllTexts(); if (c) cfg.set('rs', { ...cfg.get('rs', {}), auto: false }); toast(`${mb(x.bytes)}を消しました`); settings(); } catch (e) { toast('消せませんでした：' + e.message, 1); $('czY').disabled = false; } };
}
const sw = (k, label, on, note = '') => `<label class="sw"><span>${label}${note ? `<small>${note}</small>` : ''}</span><input type="checkbox" data-k="${k}" ${on ? 'checked' : ''}></label>`;
const Ng = nudge({ $, dlg, api, toast });
// 通知を押したとき：その本の続きへ
async function fromPush(url) {
  const id = new URL(url, location.href).searchParams.get('b'); if (!id || !cfg.get('in', 0) || cur?.id === id) { if (cur?.id === id) { shut(); if (Tr.on()) Tr.close(); } return; }
  if (!S.book(id) || !await S.get('files', id)) return; if (Tr.on()) Tr.close(); shut(); have = new Set((await S.all('files')).map(f => f.id)); cur ? swap(id) : openBook(id, true);
}
navigator.serviceWorker?.addEventListener('message', e => { if (e.data?.open) fromPush(e.data.open); });
// ── 自動でやること：勝手に動くものを、料金つきで1か所にまとめる ──
const AUTO = [
  ['本棚を開いている間', [['isbn', '奥付から書名と著者を入れる', '無料。iPadの中で、最後と初めの最大17ページだけ読む。自分で直した書名は変えない']]],
  ['本を開いて読んでいる間', [['auto', '本の文字を読み取っておく', '無料。iPadの中で読む。検索やコピーに使う。電池は少し多く使う'], ['greet', '開くたびに、読む目的を出す', '無料。予告編で選んだか、自分で書いた目的を、数秒だけ']]],
  ['AIを使うもの（料金がかかる）', [['pre', '追加した本の予告編を作っておく', '1冊約8円。追加して1分ほどで、読む前に見られる'], ['rest', '予告編を作った本の、残りのページを見ておく', '300ページで約12円。答え合わせに使う。本を半分読んだころに1回だけ。オフなら、答え合わせを開いたときに見る'], ['guide', '新しい本の目次を読み取る', '1冊約1円。章へ飛ぶ・章ごとに音声を作るのに使う。初めて開いて12秒ほどあとに、1回だけ'], ['mark', 'iPadで読めなかった線の文を、AIで読む', '1か所1円まで。線はまずiPadの中で無料で読むので、使うのはまれ']]],
];
const autoSum = () => { const on = k => rs()[k] !== false, n = AUTO.flatMap(g => g[1]).filter(x => on(x[0])).length, ai = AUTO[2][1].filter(x => on(x[0])).length; return `${n}つオン。${ai ? `そのうちAIを使うもの（料金がかかる）は${ai}つ` : 'AIは自動では動きません（料金0円）'}`; };
// 裏で動くことの一覧。ふだんは閉じておき、押したときだけ開く。スイッチのある所には、いまオンかオフかも出す
function flow() {
  const li = (t, d, k) => `<li><b>${t}${k ? `<i class="${rs()[k] !== false ? 'on' : ''}">${rs()[k] !== false ? 'オン' : 'オフ'}</i>` : ''}</b><span>${d}</span></li>`, ol = a => `<ul class="fl2">${a.join('')}</ul>`;
  return `<details class="how"><summary>本を追加してから読み終わるまでの動き</summary>
    <h4>追加したとき</h4>${ol([li('表紙を作り、余白と縦書き・横書きを調べる', '無料。iPadの中で。小さい表紙だけクラウドにも置いて、ほかの端末でも出す'), li('予告編を作っておく', '約8円。1分ほど', 'pre')])}
    <h4>本棚を開いている間</h4>${ol([li('奥付から書名と著者を入れる', '無料。iPadの中で、最大17ページ。分かったら本棚の上に知らせが出る', 'isbn')])}
    <h4>本を開いたとき</h4>${ol([li('すぐ本文を出す', '下のことは全部裏でやるので、待たずに読めます'), li('読む目的を数秒出す', '無料。予告編で目的を選ぶか、自分で書いた本だけ', 'greet'), li('5秒ほどあと：本の文字を読み取り始める', '無料。検索やコピーに使う。文字入りのPDFではしない。本を閉じると止まり、次は続きから', 'auto'), li('12秒ほどあと：目次を読み取る', '約1円。初めて開いたときに1回だけ。章へ飛ぶ・章ごとの音声に使う', 'guide')])}
    <h4>読んでいる間</h4>${ol([li('線を引いた文を文字にする', '無料。まずiPadの中で読む'), li('iPadで読めなかった線を、AIで読む', '1か所1円まで', 'mark'), li('半分読んだころ：残りのページを見る', '300ページで約12円。予告編を作った本だけ。答え合わせに使う', 'rest')])}
    <h4>ボタンを押したときだけ</h4>${ol([li('予告編を作る', '約8円。本の情報から'), li('答え合わせ', '数円。読み終わったあと、本の情報から'), li('段落を長押ししてAIに聞く', '1回1〜2円'), li('読書ノートの下書き', '線が多いほど上がる'), li('AIで本の文字を速く読み取る', '1ページ約0.13円。検索の画面から'), li('音声を作る', '無料枠の中で。用意を始めた本は、続きも自動で作る')])}
    <h4>止まるとき</h4>${ol([li('ほかのアプリに切り替えたとき', '全部止まります。戻ると続きから。音声の続きだけは、クラウドで進みます'), li('ページをめくっているとき', '重い作業は、指を離して0.9秒は始めません')])}
    <p class="sub">金額は目安です。今月使った分は、この設定の「今月のAIの料金」に出ます。</p></details>`;
}
function autoDlg(back) {
  dlg('自動でやること', `<p id="auS" class="lead"></p>${AUTO.map(([t, a]) => `<h3>${t}</h3>${a.map(([k, l, d]) => sw(k, l, rs()[k] !== false, d)).join('')}`).join('')}${flow()}${back ? '<div class="acts"><button data-k="back">設定に戻る</button></div>' : ''}`).onclick = e => { if (e.target.dataset.k === 'back') back(); };
  const sum = () => { $('auS').textContent = `いま${autoSum()}。`; }; sum();
  $('dBody').onchange = e => { const k = e.target.dataset.k, on = e.target.checked; if (!k) return; setRs({ [k]: on }); sum(); M.autoSet(k, on); $('rGuide').hidden = !rs().guide && !(cur && Tr.of(cur.id)); if (k === 'isbn' && on) nameAll(); if (k === 'mark' && on) readMarks(); };
}
async function settings() {
  const q = await navigator.storage?.estimate?.().catch(() => null), y = cfg.get('yen', {}), fs = await S.all('files'), used = fs.reduce((a, f) => a + f.size, 0), { data } = await sb.auth.getSession();
  dlg('設定', `<h3>1回の長さ</h3><div class="seg">${[5, 10, 15, 25].map(m => `<button data-min="${m}" class="${m === blockMin() ? 'on' : ''}">${m}分</button>`).join('')}</div><h3>アプリを開いたとき</h3><div class="seg"><button data-res="1" class="${cfg.get('res', 1) ? 'on' : ''}">前回のページをすぐ開く</button><button data-res="0" class="${cfg.get('res', 1) ? '' : 'on'}">本棚を出す</button></div><h3>自動でやること</h3><p class="sub">${autoSum()}</p><div class="acts"><button data-k="autos">見る・切り替える</button></div>${flow()}<h3>お知らせ</h3><div class="acts"><button data-k="nudge">買い物の前のお知らせ</button></div><h3>ストレージ</h3><p>本 ${fs.length}冊・${(used / 1e9).toFixed(2)}GB${q?.quota ? `<br><span class="sub">使える残りの目安：${((q.quota - q.usage) / 1e9).toFixed(1)}GB</span>` : ''}</p><div class="acts"><button data-k="store">この端末の中を見る・消す</button><button data-k="cloud">クラウドの中を見る・消す</button></div><p class="sub">PDFはこの端末の中だけに入ります。読んだ所・線・記録は、ほかの端末と同じになります。</p><h3>文字の読み取り（OCR）のデータ</h3><p id="czT" class="sub">大きさを調べています…</p><div class="acts"><button data-k="ocrGet" id="ocG" hidden>読み取りデータを受け取る（約55MB）</button><button data-k="cache">キャッシュを消す</button></div><h3>今月のAIの料金</h3><p>約${(y.m === day().slice(0, 7) ? y.v : 0).toFixed(1)}円<span class="sub">（この端末で使った分）</span></p><div class="acts"><button data-k="nas">NASのつなぎ方</button><button data-k="sync">今すぐ同期</button><button data-k="log">${data.session ? 'ログアウト' : 'ログインし直す'}</button></div><p class="sub">${esc(data.session?.user?.email ?? '')}</p>`).onclick = async e => {
    const t = e.target.dataset; if (t.min) { cfg.set('min', +t.min); settings(); renderShelf(); } if (t.res) { cfg.set('res', +t.res); settings(); }
    if (t.k === 'autos') autoDlg(settings); if (t.k === 'nudge') Ng.open(); if (t.k === 'store') storageDlg(); if (t.k === 'cloud') cloudDlg(); if (t.k === 'cache') cacheDlg(); if (t.k === 'ocrGet') { $('ocG').disabled = true; getData(s => { if ($('czT')) $('czT').textContent = s; }).then(() => { toast('受け取りました'); if ($('ocG')) settings(); nameAll(); }, x => { toast(x.message, 1); if ($('ocG')) settings(); }); } if (t.k === 'nas') nasHelp(); if (t.k === 'sync') { await sync(); toast(S.dirtyRows().length ? 'まだ送れていない記録があります' : '同期しました', S.dirtyRows().length); } if (t.k === 'log') { await sync(); await sb.auth.signOut().catch(() => {}); cfg.set('in', 0); shut(); show('login'); }
  };
  $('dBody').onchange = null;
  Promise.all([S.textSize(), O.toolSize()]).then(([x, t]) => { if ($('ocG') && !$('ocG').disabled) $('ocG').hidden = !!t; if ($('czT') && !$('ocG')?.disabled) $('czT').innerHTML = `読み取った文字：${mb(x.bytes)}${x.pages ? `（${x.books}冊・${x.pages}ページ）` : ''}<br>OCRの本体：${t ? mb(t) + '（一度入れたらそのまま使います）' : 'まだ受け取っていません'}`; }).catch(() => {});
}
$('loginForm').onsubmit = async e => {
  e.preventDefault(); $('lBtn').disabled = true; $('lMsg').textContent = '';
  const { data, error } = await sb.auth.signInWithPassword({ email: $('lEmail').value.trim(), password: $('lPass').value }).catch(x => ({ error: x })); $('lBtn').disabled = false;
  if (error) { $('lMsg').textContent = 'ログインできませんでした。メールとパスワードを確かめてください'; return; }
  $('lPass').value = ''; const u = cfg.get('user', null); if (u && u !== data.user.id) { for (const s of ['items', 'files', 'chunks', 'blobs']) await S.tx(s, 'readwrite', o => o.clear()); S.items.clear(); cfg.set('rev', 0); cfg.set('last', null); }
  cfg.set('user', data.user.id); cfg.set('in', 1); start();
};
async function start() {
  warm(); await S.loadItems(); const push = new URLSearchParams(location.search).get('b'); if (push) history.replaceState(null, '', location.pathname);   // 通知から開いた
  const l = push && S.book(push) ? push : cfg.get('last', null), go = l && (push || cfg.get('res', 1)) && S.book(l) && S.book(l).status !== 'done' && await S.get('files', l);
  if (go) { have = new Set((await S.all('files')).map(f => f.id)); openBook(l, true); } else { show('shelf'); await renderShelf(); }   // 続きを開くときは、本棚を作らずにまっすぐ開く
  sync().then(readMarks).finally(() => { setTimeout(nameAll, 3000); setTimeout(sendCovers, 2000); });
  if (cfg.get('isbnRun', 0)) { cfg.set('isbnRun', 0); setRs({ isbn: false }); setTimeout(() => toast('前回、書名を調べている途中でアプリが止まったようなので、自動で調べるのを切りました（設定で戻せます）', 1), 2500); }
}
for (const t of ['gesturestart', 'dblclick']) document.addEventListener(t, e => e.preventDefault());
// 手前に窓や一覧が出ている間は、後ろの画面を動かさない。窓の中で送れる所（その向きに続きがある所）だけ通す
{ let x0 = 0, y0 = 0, on = null, ok = true;
  const layer = () => $('dlg').open ? $('dlg') : !$('trail').hidden ? $('trail') : document.querySelector('.popw');
  const can = (t, L, side) => { for (let e = t; e && L.contains(e); e = e.parentElement) { if (e.matches('input[type=range],textarea')) return true; const c = getComputedStyle(e), v = side ? c.overflowX : c.overflowY; if (/auto|scroll/.test(v) && (side ? e.scrollWidth - e.clientWidth : e.scrollHeight - e.clientHeight) > 1) return true; } return false; };
  document.addEventListener('touchstart', e => { on = null; ok = true; if (e.touches.length === 1) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; } }, { passive: true, capture: true });
  document.addEventListener('touchmove', e => { const L = layer(); if (!L || e.touches.length > 1) return; if (on === null) { const dx = Math.abs(e.touches[0].clientX - x0), dy = Math.abs(e.touches[0].clientY - y0); if (dx + dy < 1) return; on = dx > dy; ok = can(e.target, L, on); } if (!ok && e.cancelable) e.preventDefault(); }, { passive: false, capture: true });
  document.addEventListener('wheel', e => { const L = layer(); if (L && !can(e.target, L, Math.abs(e.deltaX) > Math.abs(e.deltaY))) e.preventDefault(); }, { passive: false, capture: true }); }
// 新しい版が届いたら、じゃまにならない時に入れ替える（開きっぱなしだと、いつまでも古い版のままになるため）
if ('serviceWorker' in navigator) {
  const sw = navigator.serviceWorker, had = !!sw.controller; let reg, off = 0; sw.register('sw.js').then(r => { reg = r; }).catch(() => {});
  sw.addEventListener('controllerchange', () => { if (had) { newer = true; swap2(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { off = Date.now(); return; } if (navigator.onLine) reg?.update().catch(() => {}); swap2(Date.now() - off > 6e5); });
}
let newer = false;
function swap2(away) { if (!newer || importing || Ear.busy() || Ear.playing() || $('dlg').open || $('shelf').hidden && !(away && cur && rdy && cfg.get('res', 1) && !rd.drawing)) return; newer = false; saveSes(); location.reload(); }
// ほかの自作アプリでログイン済みなら、そのまま入る
(async () => { if (!cfg.get('in', 0)) { const { data } = await Promise.race([sb.auth.getSession(), new Promise(ok => setTimeout(ok, 4000, { data: {} }))]).catch(() => ({ data: {} })); if (data.session) { cfg.set('in', 1); cfg.set('user', data.session.user.id); } } cfg.get('in', 0) ? start() : show('login'); })();
