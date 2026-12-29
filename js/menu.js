// 読む画面のメニュー一式：本ごとの設定、目次・しおり・線の一覧、検索、文字認識、本の情報、読書画面の設定
import { join } from './ocr-core.js';
import * as S from './store.js';
import { jpeg, draw, free, pageText, textLayer, textBoxes, openPdf } from './pdf.js';
import * as O from './ocr.js';
import * as Isbn from './isbn.js';
import { chapters } from './chap.js';
import { asker } from './ask.js';
const $ = id => document.getElementById(id), cfg = S.cfg;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const wait = ms => new Promise(ok => setTimeout(ok, ms));

// ── アイコン ──
const I = {
  heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.4 4.2 4.2 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>',
  doc: '<path d="M7 3.500h7l4 4v13H7z"/><path d="M14 3.500v4h4"/>', img: '<rect x="4" y="5" width="16" height="14" rx="1.5"/><circle cx="9" cy="10" r="1.5"/><path d="M5 18l5-4.5 3 2.5 3-3 3.5 3.5"/>',
  auto: '<path d="M12 5v14" stroke-dasharray="2 2"/><rect x="3.5" y="5" width="17" height="14" rx="1.5"/>', one: '<rect x="7" y="4" width="10" height="16" rx="1"/>', two: '<rect x="3" y="5" width="9" height="14" rx="1"/><rect x="12" y="5" width="9" height="14" rx="1"/>',
  fit: '<rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M8 11V8h3M16 13v3h-3"/>', wid: '<rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M7 12h10M9 10l-2 2 2 2M15 10l2 2-2 2"/>', hei: '<rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M12 7v10M10 9l2-2 2 2M10 15l2 2 2-2"/>',
  full: '<rect x="6" y="6" width="12" height="12"/>', cut: '<path d="M7 3v14h14M3 7h14v14"/>', wand: '<rect x="6" y="6" width="12" height="12" stroke-dasharray="2.5 2"/><path d="M3 3l3 3M21 3l-3 3M3 21l3-3M21 21l-3-3"/>',
  left: '<rect x="5" y="4" width="14" height="16" rx="1.5"/><path d="M15.5 12h-7M11 9.500L8.5 12l2.5 2.5"/>', right: '<rect x="5" y="4" width="14" height="16" rx="1.5"/><path d="M8.5 12h7M13 9.500l2.5 2.5-2.5 2.5"/>',
  scroll: '<rect x="2.5" y="6" width="8.5" height="12" rx="1"/><rect x="13" y="6" width="8.5" height="12" rx="1"/>', cont: '<path d="M3 6h18M3 18h18M8 6v12M16 6v12"/>', stack: '<path d="M12 4l8 4-8 4-8-4zM4 12l8 4 8-4M4 16l8 4 8-4"/>', fade: '<rect x="4" y="4" width="12" height="14" rx="1.5"/><path d="M8 21h10a2 2 0 0 0 2-2V8" stroke-dasharray="2 2"/>', zoomf: '<rect x="4" y="3.5" width="16" height="17" rx="1.5"/><rect x="8" y="7.5" width="8" height="9" rx="1"/>', bolt: '<path d="M13 3L6 13.500h5L10.5 21 18 10.500h-5z"/>',
  ax: '<path d="M4 12h16M7 9l-3 3 3 3M17 9l3 3-3 3"/>', ay: '<path d="M12 4v16M9 7l3-3 3 3M9 17l3 3 3-3"/>',
  bg: '<circle cx="12" cy="12" r="8"/>', flt: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>', more: '<circle cx="6" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="18" cy="12" r="1.3" fill="currentColor"/>', cover: '<path d="M6 4h11a1 1 0 0 1 1 1v15H7.500A1.5 1.5 0 0 1 6 18.500zM6 18.500A1.5 1.5 0 0 1 7.5 17H18M9.5 8h5"/>', bare: '<path d="M7 4h10v16H7zM9.5 8h5M9.5 11h5M9.5 14h3"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>', list: '<path d="M8 7h12M8 12h12M8 17h12"/><path d="M4 7h.01M4 12h.01M4 17h.01" stroke-width="2.4"/>', find: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>', web: '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c5 5 5 11 0 16M12 4c-5 5-5 11 0 16"/>', info: '<circle cx="12" cy="12" r="8"/><path d="M12 11v5M12 8h.01"/>',
  bm: '<path d="M7 4h10v16l-5-4-5 4z"/>', text: '<path d="M4 8V4h4M20 8V4h-4M4 16v4h4M20 16v4h-4M8 9h8M8 12h8M8 15h5"/>', pen: '<path d="M4 20l1-4L16 5l3 3L8 19z"/>', guide: '<path d="M12 4a6 6 0 0 1 3.5 10.900V17h-7v-2.100A6 6 0 0 1 12 4zM9.5 20h5"/>', grid: '<path d="M4 4h4v6H4zM10 4h4v6h-4zM16 4h4v6h-4zM4 14h4v6H4zM10 14h4v6h-4zM16 14h4v6h-4z"/>', wrench: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>', bl: '<path d="M12 6l-6 6 6 6M19 6l-6 6 6 6"/>', br: '<path d="M12 6l6 6-6 6M5 6l6 6-6 6"/>', play: '<path d="M8 5l11 7-11 7z" fill="currentColor"/>', pause: '<path d="M8 5v14M16 5v14" stroke-width="3"/>', down: '<path d="M12 4v11M7.5 11l4.500 4.500 4.500-4.500M5 20h14"/>',
  check: '<circle cx="12" cy="12" r="8"/><path d="M8.5 12.500l2.5 2.5 4.5-5.5"/>', dot: '<circle cx="12" cy="12" r="8" stroke-dasharray="2.5 2.5"/>', half: '<circle cx="12" cy="12" r="8"/><path d="M4 12a8 8 0 0 0 16 0z" fill="currentColor"/>',
};
export const ic = (n, fill) => `<svg class="ic" viewBox="0 0 24 24" fill="${fill ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n]}</svg>`;

// ── 設定の初期値 ──
const V = { gap: 0, fit: 'all', margin: 0, cover: true, axis: 'x', fx: 'scroll', bg: 'white', draw: 'pdf', f: {}, con: 1.2, bri: 1 };
const RS = { edge: 'turn', dbl: 'zoom', up: 'close', three: 'book', scope: 'all', navEnd: false, stat: false, prog: false, tools: true, live: true, bm: true, shadow: false, art: true, ocr: 'here', hold: 'ai', blk: true, auto: true, guide: true, greet: true, isbn: true, mark: true, pre: false, rest: true, copy: true, autoBlank: false, keyLR: 'look', keyUD: true, keySp: true };
export const rs = () => ({ ...RS, ...cfg.get('rs', {}) });
export const setRs = p => cfg.set('rs', { ...cfg.get('rs', {}), ...p });
export const vs = b => ({ ...V, ...cfg.get('def', {}), ...(b.v ?? {}) });
const cropMode = b => b.cropMode ?? (b.cropOn === false ? 'none' : 'auto');
export function readerOpt(b) {
  const v = vs(b), r = rs(), m = cropMode(b);
  return { rtl: b.rtl !== false, spread: b.spread ?? 'auto', crop: m === 'auto' ? b.crop ?? null : m === 'man' ? b.cropMan ?? null : null, gap: v.gap, fit: v.fit, margin: v.margin, cover: v.cover, axis: v.axis, fx: v.fx, sharp: !!v.f.sharp, vector: v.draw === 'pdf', shadow: r.shadow, autoBlank: r.autoBlank, blanks: b.blanks ?? [] };
}

export function menu(C) {
  const { toast, dlg, shut, rd, api } = C, book = () => C.cur();

  // ── ふきだし ──
  let popEl;
  const unpop = () => { popEl?.remove(); popEl = null; };
  function pop(btn, title, rows, on) {
    unpop(); const w = document.createElement('div'); w.className = 'popw'; w.innerHTML = `<div class="pop" role="dialog" aria-label="${esc(title)}"><b>${esc(title)}</b>${rows}</div>`; ($('dlg').open ? $('dlg') : document.body).append(w); popEl = w;
    const p = w.firstChild, r = btn.getBoundingClientRect(), W = innerWidth, pw = p.offsetWidth, ph = p.offsetHeight; p.style.left = Math.max(8, Math.min(W - pw - 8, r.left + r.width / 2 - pw / 2)) + 'px'; const below = r.bottom + 8 + ph < innerHeight - 8; p.style.top = (below ? r.bottom + 8 : Math.max(8, r.top - ph - 8 > 8 ? r.top - ph - 8 : innerHeight - ph - 8)) + 'px';
    w.addEventListener('click', e => { if (e.target === w) return unpop(); const t = e.target.closest('[data-k]'); if (t && t.tagName === 'BUTTON') on(t.dataset.k, t.dataset.v, t); });
    w.addEventListener('change', e => { const t = e.target; if (t.dataset.k) on(t.dataset.k, t.type === 'checkbox' ? t.checked : +t.value, t); });
    w.addEventListener('input', e => { const o = e.target.parentNode.querySelector('output'); if (o) o.textContent = e.target.value + (e.target.dataset.u ?? ''); }); return p;
  }
  const row = (k, v, icon, label, on) => `<button class="pr${on ? ' sel' : ''}" data-k="${k}" data-v="${v}" aria-pressed="${!!on}">${icon.startsWith('<') ? icon : ic(icon)}<span>${label}</span>${on ? '<i>✓</i>' : ''}</button>`;
  const sw = (k, label, on, note = '') => `<label class="sw"><span>${label}${note ? `<small>${note}</small>` : ''}</span><input type="checkbox" data-k="${k}" ${on ? 'checked' : ''}></label>`;
  const rng = (k, label, v, a, z, st, u = '') => `<div class="rg"><span>${label}</span><output>${v}${u}</output><input type="range" data-k="${k}" data-u="${u}" min="${a}" max="${z}" step="${st}" value="${v}" aria-label="${label}"></div>`;
  const sel = (k, label, v, o) => `<label class="sl"><span>${label}</span><select data-k="${k}">${o.map(([x, t]) => `<option value="${x}" ${String(x) === String(v) ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;

  // ── 本ごとの設定 ──
  async function upd(id, patch, relayout = true) { await S.save('book', id, patch); if (book()?.id !== id) { tools(); return; } C.setCur(S.book(id)); look(); if (relayout) await rd.set(readerOpt(book())); tools(); C.head(); }
  const updV = (id, p, relayout) => upd(id, { v: { ...(S.book(id).v ?? {}), ...p } }, relayout);
  const stIcon = b => b.status === 'done' ? ic('check') : b.status === 'reading' ? `<span class="pc">${Math.round((b.page + 1) / b.pages * 100)}%</span>` : ic('dot');
  const TOOLS = [
    ['status', b => stIcon(b), '状態'], ['fav', b => ic('heart', b.fav), 'お気に入り'], ['draw', b => ic(vs(b).draw === 'pdf' ? 'doc' : 'img'), '描画'], ['layout', b => ic({ auto: 'auto', one: 'one', two: 'two' }[b.spread ?? 'auto']), '見開き'], ['fit', b => ic({ all: 'fit', width: 'wid', height: 'hei' }[vs(b).fit]), 'サイズ'], ['crop', b => ic({ none: 'full', auto: 'wand', man: 'cut' }[cropMode(b)]), '切り取り'],
    ['dir', b => ic(b.rtl !== false ? 'left' : 'right'), '向き'], ['move', b => ic({ scroll: 'scroll', cont: 'cont', stack: 'stack', fade: 'fade', zoom: 'zoomf', none: 'bolt' }[vs(b).fx]), '移動'], ['bg', b => `<span class="sw-bg" data-c="${vs(b).bg}"></span>`, '背景'], ['flt', () => ic('flt'), '画質'], ['more', () => ic('more'), 'その他'],
  ];
  const toolRow = b => `<div class="tools" data-b="${b.id}">${TOOLS.map(([k, i, l]) => `<button data-t="${k}" class="${(k === 'fav' && b.fav) || (k === 'flt' && Object.values(vs(b).f).some(Boolean)) ? 'act' : ''}" aria-label="${l}">${i(b)}<small>${l}</small></button>`).join('')}</div>`;
  function tools() {
    if (book()) $('tools').innerHTML = rs().tools ? toolRow(book()) : '';
    const d = $('dBody').querySelector('.tools'); if (d && $('dlg').open) { const b = S.book(d.dataset.b); if (b) d.outerHTML = toolRow(b); }
  }
  document.addEventListener('click', e => { const t = e.target.closest('[data-t]'); if (t) tool(t.dataset.t, t.closest('.tools').dataset.b, t); });
  function tool(k, id, btn) {
    const b = S.book(id), v = vs(b), re = () => { const n = document.querySelector(`${$('dlg').open ? '#dBody' : '#tools'} [data-t="${k}"]`); if (n) tool(k, id, n); }, set = (a, r) => async () => { await a; re(r); };
    if (k === 'fav') return upd(id, { fav: !b.fav }, false);
    if (k === 'status') return pop(btn, '読書の状態', row('s', 'unread', 'dot', '未読', !b.status || b.status === 'unread') + row('s', 'reading', 'half', `読書中（${Math.round((b.page + 1) / b.pages * 100)}%）`, b.status === 'reading') + row('s', 'done', 'check', '読了', b.status === 'done'), async (_, s) => { await upd(id, { status: s, ...(s === 'done' ? { finished: b.finished ?? Date.now() } : {}), ...(s === 'reading' ? { last: Date.now(), started: b.started ?? Date.now() } : {}) }, false); if (s === 'done') C.endAudio(id); re(); });
    if (k === 'draw') return pop(btn, 'PDFの描画方式', row('d', 'pdf', 'doc', 'PDFとして描画<small>拡大すると、その大きさで描き直す</small>', v.draw === 'pdf') + row('d', 'img', 'img', '画像として描画<small>一度描いた絵をそのまま使う。軽い</small>', v.draw === 'img'), async (_, d) => { await updV(id, { draw: d }); re(); });
    if (k === 'layout') return pop(btn, 'ページレイアウト', row('l', 'auto', 'auto', 'おまかせ<small>横向きのとき見開き</small>', (b.spread ?? 'auto') === 'auto') + row('l', 'one', 'one', '常に1ページ', b.spread === 'one') + row('l', 'two', 'two', '常に2ページ（見開き）', b.spread === 'two') + rng('gap', 'ページの間隔', v.gap, 0, 10, 1, '%'), async (q, x) => { q === 'gap' ? await updV(id, { gap: x }) : await upd(id, { spread: x }); if (q !== 'gap') re(); });
    if (k === 'fit') return pop(btn, 'ページ表示サイズ', row('f', 'all', 'fit', '全体を表示', v.fit === 'all') + row('f', 'width', 'wid', '横幅優先', v.fit === 'width') + row('f', 'height', 'hei', '高さ優先', v.fit === 'height') + rng('margin', '余白の追加', v.margin, 0, 20, 1, '%'), async (q, x) => { await updV(id, q === 'margin' ? { margin: x } : { fit: x }); if (q !== 'margin') re(); });
    if (k === 'crop') return pop(btn, 'ページの切り取り', row('c', 'none', 'full', 'なし（全体を表示）', cropMode(b) === 'none') + row('c', 'auto', 'wand', `余白を自動で切る${b.crop ? '' : '<small>この本には切れる余白がありません</small>'}`, cropMode(b) === 'auto') + row('c', 'man', 'cut', '範囲を指定', cropMode(b) === 'man'), async (_, c) => { if (c === 'man') { if (book()?.id !== id) return toast('範囲の指定は、本を開いてから行ってください', 1); unpop(); shut(); return trimUI(); } await upd(id, { cropMode: c }); re(); });
    if (k === 'dir') return pop(btn, '本の読む向き', row('r', 'l', 'left', '左へ（縦書き）', b.rtl !== false) + row('r', 'r', 'right', '右へ（横書き）', b.rtl === false), async (_, x) => { await upd(id, { rtl: x === 'l', rtlSet: true }); re(); });
    if (k === 'move') return pop(btn, 'ページ移動', '<em>動く方向</em>' + row('axis', 'x', 'ax', '横方向', v.axis === 'x') + row('axis', 'y', 'ay', '縦方向', v.axis === 'y') + '<em>動き方</em>' + [['scroll', 'scroll', 'スクロール'], ['cont', 'cont', 'スクロール（連続）'], ['stack', 'stack', 'スタック'], ['fade', 'fade', 'クロスフェード'], ['zoom', 'zoomf', 'ズームフェード'], ['none', 'bolt', 'すぐ切り替え']].map(([x, i, l]) => row('fx', x, i, l, v.fx === x)).join(''), async (q, x) => { await updV(id, { [q]: x }); re(); });
    if (k === 'bg') return pop(btn, '読書中の背景色', [['white', '白'], ['black', '黒'], ['gray', 'グレー'], ['sepia', '生成り<small>紙の色も変える</small>'], ['dyn', 'ダイナミック<small>ページの端の色に合わせる</small>']].map(([x, l]) => row('bg', x, `<span class="sw-bg" data-c="${x}"></span>`, l, v.bg === x)).join(''), async (_, x) => { await updV(id, { bg: x }, false); re(); });
    if (k === 'flt') return pop(btn, '画質調整フィルター', [['c1', 'コントラスト強調'], ['c2', 'コントラスト強調（大）'], ['adj', 'コントラスト調整'], ['gray', 'グレー化'], ['inv', '色の反転'], ['sharp', 'くっきり（シャープネス）']].map(([x, l]) => sw(x, l, v.f[x]) + (x === 'adj' && v.f.adj ? rng('con', 'コントラスト', v.con, .5, 2.5, .1) + rng('bri', '明るさ', v.bri, .5, 1.5, .05) : '')).join(''), async (q, x) => { if (q === 'con' || q === 'bri') return updV(id, { [q]: x }, false); const f = { ...v.f, [q]: x }; if (x && q === 'c1') f.c2 = false; if (x && q === 'c2') f.c1 = false; await updV(id, { f }, q === 'sharp'); re(); });
    if (k === 'more') return pop(btn, 'その他', '<em>本の構成</em>' + row('cv', '1', 'cover', 'カバー類あり<small>1ページ目を表紙として1枚で見せる</small>', v.cover) + row('cv', '', 'bare', 'カバー類なし<small>1ページ目から見開きにする</small>', !v.cover) + '<em>この本の設定</em>' + row('def', '', 'check', 'これからの本もこの設定にする', false) + row('reset', '', 'x', 'この本の設定を初めに戻す', false), async q => {
      if (q === 'cv') { await updV(id, { cover: !v.cover }); return re(); } unpop(); if (q === 'def') { cfg.set('def', { ...cfg.get('def', {}), ...(b.v ?? {}) }); toast('初めから入る設定にしました'); } if (q === 'reset') { await upd(id, { v: { ...V }, spread: 'auto', cropMode: 'auto', blanks: [] }); toast('設定を初めに戻しました'); }
    });
  }
  // 背景と画質
  function look() {
    const b = book(); if (!b) return; const v = vs(b), f = v.f, R = $('reader'); R.dataset.bg = v.bg; R.classList.toggle('inv', !!f.inv); R.style.background = '';
    R.style.setProperty('--flt', [f.c1 && 'contrast(1.35)', f.c2 && 'contrast(1.9)', f.adj && `brightness(${v.bri}) contrast(${v.con})`, f.gray && 'grayscale(1)', f.inv && 'invert(1)'].filter(Boolean).join(' ') || 'none');
    R.classList.toggle('nobm', !rs().bm); R.classList.toggle('notools', !rs().tools); dyn();
  }
  function dyn() {
    const b = book(); if (!b || vs(b).bg !== 'dyn') return; const c = rd.leaves()[0]?.querySelector('canvas'); if (!c?.width) return;
    try { const g = c.getContext('2d'), w = c.width, h = c.height, s = [0, 0, 0]; let n = 0; for (const [x, y, a, z] of [[0, 0, w, 3], [0, h - 3, w, 3], [0, 0, 3, h], [w - 3, 0, 3, h]]) { const d = g.getImageData(x, y, a, z).data; for (let i = 0; i < d.length; i += 64) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; n++; } } const k = vs(b).f.inv ? x => 255 - x : x => x; $('reader').style.background = `rgb(${s.map(x => k(Math.round(x / n))).join(',')})`; } catch {}
  }

  // ── 切り取る範囲を指で決める ──
  async function trimUI() {
    const b = book(), i = Math.max(rd.cur, 0), pg = rd.size(i), k = Math.min((innerWidth - 80) / pg.w, (innerHeight - 170) / pg.h), W = pg.w * k, H = pg.h * k, src = await jpeg(C.pdf(), i, Math.min(1600, W * 2), .8);
    const c = { ...(b.cropMan ?? b.crop ?? { l: .05, t: .05, r: .95, b: .95 }) }, w = document.createElement('div'); w.id = 'trim';
    w.innerHTML = `<p>角や辺を動かして、見せる範囲を決めてください</p><div class="tp" style="width:${W}px;height:${H}px"><img src="${src}" alt=""><div class="tb">${['l', 'r', 't', 'b', 'lt', 'rt', 'lb', 'rb'].map(h => `<i data-h="${h}"></i>`).join('')}</div></div><div class="acts"><button data-k="no">やめる</button><button data-k="all">全体に戻す</button><button class="primary" data-k="ok">この範囲にする</button></div>`; document.body.append(w);
    const box = w.querySelector('.tb'), P = w.querySelector('.tp'), pt = () => { box.style.cssText = `left:${c.l * 100}%;top:${c.t * 100}%;right:${(1 - c.r) * 100}%;bottom:${(1 - c.b) * 100}%`; }; pt(); let h = null;
    box.addEventListener('pointerdown', e => { h = e.target.dataset.h; if (h) box.setPointerCapture(e.pointerId); });
    box.addEventListener('pointermove', e => { if (!h) return; const r = P.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height; if (h.includes('l')) c.l = Math.max(0, Math.min(c.r - .2, x)); if (h.includes('r')) c.r = Math.min(1, Math.max(c.l + .2, x)); if (h.includes('t')) c.t = Math.max(0, Math.min(c.b - .2, y)); if (h === 'b' || h === 'lb' || h === 'rb') c.b = Math.min(1, Math.max(c.t + .2, y)); pt(); });
    box.addEventListener('pointerup', () => { h = null; });
    w.onclick = async e => { const q = e.target.dataset.k; if (!q) return; if (q === 'all') { Object.assign(c, { l: 0, t: 0, r: 1, b: 1 }); return pt(); } w.remove(); if (q === 'ok') await upd(b.id, { cropMan: c, cropMode: 'man' }); };
  }

  // ── しおり ──
  const bms = b => (b.bm ?? []).slice().sort((x, y) => x.p - y.p);
  rd.booked = i => rs().bm && (book()?.bm ?? []).some(x => x.p === i);
  const bmNow = () => { const b = book(); return b && (b.bm ?? []).find(x => x.p >= rd.cur && x.p <= rd.last); };
  async function toggleBm() { const b = book(), on = bmNow(); await S.save('book', b.id, { bm: on ? b.bm.filter(x => x !== on) : [...(b.bm ?? []), { p: rd.cur, at: Date.now(), note: '' }] }); C.setCur(S.book(b.id)); rd.repaint(); bmBtn(); toast(on ? 'しおりを外しました' : `${rd.cur + 1}ページにしおりをはさみました`); }
  const bmBtn = () => { const on = !!bmNow(); $('rBm').innerHTML = ic('bm', on); $('rBm').setAttribute('aria-pressed', on); };

  // ── 目次・しおり・線 ──
  let outline = null, outOf = null;
  async function toc() {
    const b = book(), P = C.pdf(); if (outOf !== b.id) { outline = []; outOf = b.id; try { const walk = async (a, d) => { for (const x of a ?? []) { let p = null; try { const q = typeof x.dest === 'string' ? await P.getDestination(x.dest) : x.dest; if (q) p = typeof q[0] === 'number' ? q[0] : await P.getPageIndex(q[0]); } catch {} outline.push({ title: x.title, p, d }); if (d < 2) await walk(x.items, d + 1); } }; await walk(await P.getOutline(), 0); } catch {} }
    if (outline.length) return outline; const g = b.guide?.toc ?? [], n = g.map(t => C.toPdf(b, t.page)), at = n.includes(null) ? await locate() : []; return g.map((t, i) => ({ title: t.title, p: n[i] ?? at[i] ?? null, d: 0 }));
  }
  // ページ番号のない目次：読み取った文字から、章の始まりを探す。読み取りが進んだら探し直す
  async function locate() {
    const b = book(), g = b.guide, key = 'v3:' + g.toc.map(t => t.title).join('|').length + ':' + g.toc.length, old = b.at?.key === key ? b.at : null; if (old && old.n >= b.pages) return old.p;
    const map = (await words()).map; if (book()?.id !== b.id) return []; if (old && old.n >= map.size) return old.p; const p = chapters(g.toc.map(t => t.title), map, (g.tocPages ?? []).map(x => x - 1));
    if (!old || p.some((x, i) => x !== old.p[i]) || map.size >= b.pages) { await S.save('book', b.id, { at: { key, n: map.size, p } }); if (book()?.id === b.id) C.setCur(S.book(b.id)); } return p;
  }
  const readN = async () => { const b = book(); return { n: Math.min(b.pages, (await words()).map.size), all: b.pages, tool: T?.own || await O.has() }; };
  const tabs = t => `<div class="seg tabs">${[['toc', '目次'], ['bm', 'しおり'], ['marks', '線とメモ']].map(([k, l]) => `<button data-tab="${k}" class="${k === t ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const wire = () => $('dBody').querySelector('.tabs').addEventListener('click', e => { e.stopPropagation(); const t = e.target.dataset.tab; if (t) listDlg(t); });
  async function listDlg(t = 'toc') {
    const b = book();
    if (t === 'marks') { C.marksDlg(b.id); $('dBody').insertAdjacentHTML('afterbegin', tabs(t)); return wire(); }
    if (t === 'toc') {
      const a = await toc(), now = a.reduce((m, x, i) => x.p != null && x.p <= rd.last ? i : m, -1);
      dlg('一覧', tabs(t) + (a.length ? `<div class="toc">${a.map((x, i) => `<button ${x.p == null ? 'disabled' : `data-p="${x.p}"`} style="padding-left:${x.d * 18}px" class="${i === now ? 'now' : ''}"><span>${esc(x.title)}</span><small>${x.p == null ? '' : x.p + 1}</small></button>`).join('')}</div>` : '<p>この本のPDFには目次が入っていません。AIに目次のページを読んでもらうと、ここに出ます。</p><div class="acts"><button class="primary" data-g>目次を読んでもらう</button></div>')).onclick = e => { const q = e.target.closest('button'); if (!q) return; if (q.dataset.p) { shut(); C.jump(+q.dataset.p); } if ('g' in q.dataset) C.guideDlg(); }; return wire();
    }
    dlg('一覧', tabs(t) + (bms(b).length ? bms(b).map(x => `<div class="mi"><button class="link" data-p="${x.p}">${x.p + 1}ページ</button><input data-n="${x.p}" value="${esc(x.note)}" placeholder="しおりのメモ" aria-label="しおりのメモ"><div class="row"><span>${C.md(x.at)}</span><button class="link" data-x="${x.p}">外す</button></div></div>`).join('') : '<p>しおりはまだありません。読んでいる画面の下の、しおりの印を押すとはさめます。</p>'));
    $('dBody').onclick = async e => { const q = e.target.dataset; if (q.p) { shut(); C.jump(+q.p); } if (q.x) { await S.save('book', b.id, { bm: book().bm.filter(x => x.p !== +q.x) }); C.setCur(S.book(b.id)); rd.repaint(); bmBtn(); listDlg('bm'); } };
    $('dBody').onchange = async e => { const p = e.target.dataset.n; if (p == null) return; await S.save('book', b.id, { bm: book().bm.map(x => x.p === +p ? { ...x, note: e.target.value.trim() } : x) }); C.setCur(S.book(b.id)); }; wire();
  }
  // 前後の章へ（目次がなければ10ページずつ）
  async function chapter(d) { const a = (await toc()).map(x => x.p).filter(p => p != null).sort((x, y) => x - y), n = d > 0 ? a.find(p => p > rd.last) : a.filter(p => p < rd.cur).pop(); C.jump(n ?? Math.max(0, Math.min(book().pages - 1, rd.cur + d * 10))); }

  // ── 本の中の文字 ──
  let T = null, ocr = { on: false, err: '' };
  async function words() {
    const b = book(), P = C.pdf(); if (T?.id === b.id) return T; const t = { id: b.id, map: await S.texts(b.id), own: false }; let n = 0;
    for (const f of [.2, .4, .6, .8]) n += (await pageText(P, Math.floor((b.pages - 1) * f)).catch(() => '')).length;
    if (n > 80) { t.own = true; for (let i = 0; i < b.pages; i++) { if (C.pdf() !== P) return t; const s = await pageText(P, i).catch(() => ''); if (s) t.map.set(i, s); else if (!t.map.has(i)) t.map.set(i, ''); } }
    return T = t;
  }
  // 文字認識のデータを、初めの1回だけ受け取る
  async function data(say) {
    if (await O.has()) return; if (!confirm('文字の読み取りに使うデータ（約55MB）を受け取ります。初めの1回だけで、料金はかかりません。Wi-Fiにつないでいるときがおすすめです。')) throw new Error('読み取りをやめました');
    await O.warm(p => say?.(`読み取りのデータを受け取っています（${Math.round(p * 100)}%）`));
  }
  async function readPage(i, how = rs().ocr, say) {
    const P = C.pdf(), id = book().id; let text;
    if (how === 'ai') text = (await api({ img: (await jpeg(P, i, 1150, .78)).split(',')[1] }, 'deepbook-text')).text;
    else { await data(say); say?.('文字を読み取っています…'); const r = await O.read(P, i, p => say?.(`文字を読み取っています（${Math.round(p * 100)}%）`)); text = r.text; await S.saveLines(id, i, r.lines); }
    await S.saveText(id, i, text); if (T?.id === id) T.map.set(i, text); return text;
  }
  async function ocrAll(how, quiet) {
    if (ocr.on) return; const me = ocr = { on: true, err: '', how, ms: 0, n: 0, say: '' }, b = book(), P = C.pdf(), t = await words(), q = [...Array(b.pages).keys()].filter(i => !t.map.has(i)), go = () => me.on && C.pdf() === P; let bad = 0, lock;
    prog(); try {
      if (how !== 'ai') { await data(s => { me.say = s; prog(); }); me.say = ''; prog(); lock = quiet ? null : await navigator.wakeLock?.request('screen').catch(() => null); }
      const one = async () => { while (q.length && go() && bad < 4) { 
        // 自動のときは、めくった直後を避けて、読んでいるページの先から読む
        if (quiet) { while (go() && (C.idle() < 1500 || document.hidden)) await wait(500); if (!go()) break; }
        const at = Math.max(0, q.findIndex(x => x >= (rd.cur ?? 0))), i = q.splice(how === 'ai' ? 0 : at, 1)[0], s = performance.now(); try { await readPage(i, how); bad = 0; me.ms += performance.now() - s; me.n++; } catch (e) { bad++; me.err = e.message; if (bad < 4) { q.push(i); await wait(2500); } } prog(); } };
      await Promise.all((how === 'ai' ? [1, 2, 3] : [1]).map(one));
    } catch (e) { me.err = e.message; }
    lock?.release().catch(() => {}); me.on = false; if (C.pdf() === P) { prog(); if (!q.length && bad < 4 && me.n && !quiet) toast('本の文字を全部読み取りました'); }
  }
  // 本を開いている間に、自動で読み取っておく
  const alive = v => cfg.set('ocrRun', v); addEventListener('pagehide', () => alive(0)); document.addEventListener('visibilitychange', () => alive(!document.hidden && ocr.on && ocr.auto ? 1 : 0));
  if (cfg.get('ocrRun', 0)) { alive(0); setRs({ auto: false }); setTimeout(() => toast('前回、読み取り中にアプリが止まったようなので、自動の読み取りを切りました'), 1500); }
  async function auto() {
    const P = C.pdf(), b = book(), ok = () => C.pdf() === P && book()?.id === b.id; if (!rs().auto || !b) return; await wait(4000); while (ok() && $('dlg').open) await wait(1500); if (!ok() || ocr.on || !rs().auto) return;
    let n = 0; for (const f of [.2, .4, .6, .8]) n += (await pageText(P, Math.floor((b.pages - 1) * f)).catch(() => '')).length; if (n > 80 || !ok() || (await S.texts(b.id)).size >= b.pages) return;
    if (!await O.has()) {
      if (!navigator.onLine || !ok() || $('dlg').open) return;
      return void (dlg('文字の自動読み取り', '<p>読んでいる間に、本の文字を読み取っておきます。終わったページから、検索やコピーができます。</p><p class="sub">初めの1回だけ、読み取りのデータ（約55MB）を受け取ります。料金はかかりません。Wi-Fiにつないでいるときがおすすめです。</p><div class="acts"><button class="primary" data-k="y">受け取って始める</button><button data-k="l">今はしない</button><button data-k="n">自動では読み取らない</button></div>').onclick = async e => { const k = e.target.dataset.k; if (!k) return; shut(); if (k === 'n') { setRs({ auto: false }); toast('自動の読み取りを切りました'); } if (k === 'y') { toast('読み取りのデータを受け取っています'); try { await O.warm(); } catch (x) { return toast(x.message, 1); } if (ok()) run(); } });
    }
    run();
    function run() { if (ocr.on) return; alive(1); const p = ocrAll('here', true); ocr.auto = true; p.finally(() => alive(0)); }
  }
  function prog() {
    const e = $('sSt'); if (!e || !T) return; const b = book(); if (!b) return; const n = T.map.size, z = b.pages - n, left = ocr.n > 1 ? Math.ceil(ocr.ms / ocr.n * z / 60000) : 0;
    e.innerHTML = T.own ? '' : z <= 0 ? '<p class="sub">全ページの文字を読み取ってあります。</p>' : ocr.on ? `<p>${ocr.say || `文字を読み取っています（${n} / ${b.pages}ページ${left && ocr.how !== 'ai' ? `、あと約${left}分` : ''}）。`}</p><p class="sub">この窓を閉じて、本を読みながらでも進みます。本を閉じると止まり、次は続きから始められます。</p><button data-k="stop">止める</button>`
      : `<p>この本には文字の情報が入っていません。読み取ると、本の中を検索できます。${n ? `（${n}ページ分は読み取りずみ）` : ''}</p>${ocr.err ? `<p class="err">${esc(ocr.err)}</p>` : ''}<div class="acts"><button class="primary" data-k="ocr" data-h="here">残り${z}ページをiPadで読み取る（無料）</button><button data-k="ocr" data-h="ai">AIで速く読み取る（約${Math.max(1, Math.round(z * .13))}円）</button></div>`;
  }
  const nz = s => String(s).normalize('NFKC').toLowerCase().replace(/\s/g, '');
  async function searchDlg() {
    dlg('本の中を検索', '<input id="sQ" type="search" enterkeyhint="search" placeholder="探す言葉" aria-label="探す言葉"><div id="sSt"><p class="sub">本の文字を調べています…</p></div><div id="sR"></div>'); $('sQ').focus(); let tm;
    const run = () => {
      const q = nz($('sQ').value), b = book(), R = $('sR'); if (!R) return; if (!q) { R.innerHTML = ''; return; } const out = [];
      for (const [p, s] of [...T.map].sort((x, y) => x[0] - y[0])) { const t = nz(s); for (let i = t.indexOf(q), n = 0; i >= 0 && n < 5 && out.length < 200; i = t.indexOf(q, i + q.length), n++) out.push([p, t.slice(Math.max(0, i - 16), i), t.slice(i, i + q.length), t.slice(i + q.length, i + q.length + 26)]); }
      for (const m of S.marks(b.id)) { const t = nz(m.text + ' ' + (m.memo ?? '')), i = t.indexOf(q); if (i >= 0 && !T.map.get(m.page)) out.push([m.page, '線：' + t.slice(Math.max(0, i - 14), i), t.slice(i, i + q.length), t.slice(i + q.length, i + q.length + 26)]); }
      R.innerHTML = `<p class="sub">${out.length ? out.length + '件' : '見つかりませんでした'}</p><div class="toc">${out.map(([p, a, m, z]) => `<button data-p="${p}"><span>${esc(a)}<mark>${esc(m)}</mark>${esc(z)}</span><small>${p + 1}</small></button>`).join('')}</div>`;
    };
    $('dBody').onclick = e => { const t = e.target.closest('button'); if (!t) return; if (t.dataset.p) { shut(); C.jump(+t.dataset.p); } if (t.dataset.k === 'ocr') ocrAll(t.dataset.h); if (t.dataset.k === 'stop') ocr.on = false; };
    await words(); if (!$('sQ')) return; prog(); run(); $('sQ').oninput = () => { clearTimeout(tm); tm = setTimeout(run, 200); }; $('sQ').onkeydown = e => { if (e.key === 'Enter') { $('sQ').blur(); run(); } };
  }

  // ── テキスト認識：ページの文字を選んでコピーする ──
  let live = null;
  // 読み取った行を、ページの絵の上に透明な文字でのせる
  function overlay(q, c, a) {
    const d = document.createElement('div'), W = q.clientWidth / (c.r - c.l), H = q.clientHeight / (c.b - c.t); d.className = 'ol'; q.classList.add('own'); q.append(d);
    for (const l of a) { const s = document.createElement('span'), w = l.w * W, h = l.h * H, v = h > w * .8 && [...l.t].length > 1; s.textContent = l.t; s.dataset.e = l.e; s.style.cssText = `left:${(l.x - c.l) * W}px;top:${(l.y - c.t) * H}px;font-size:${v ? w : h}px;${v ? 'writing-mode:vertical-rl;' : ''}`; d.append(s); s.style.transform = `scale(${w / (s.offsetWidth || 1)},${h / (s.offsetHeight || 1)})`; }
  }
  async function liveText() {
    if (live) return endLive(); const P = C.pdf(), id = book().id, st = $('stage').getBoundingClientRect(), w = document.createElement('div'), scan = []; w.id = 'live'; live = w; $('reader').append(w); $('rLive').setAttribute('aria-pressed', true);
    // 下の帯に隠れないよう、見えているページ全体を帯の上に収める
    const D = rd.leaves().map(d => ({ d, r: d.getBoundingClientRect() })).filter(({ r }) => !(r.right < st.left + 2 || r.left > st.right - 2 || r.bottom < st.top || r.top > st.bottom)), U = D.reduce((a, { r }) => ({ l: Math.min(a.l, r.left), t: Math.min(a.t, r.top), r: Math.max(a.r, r.right), b: Math.max(a.b, r.bottom) }), { l: 1e9, t: 1e9, r: -1e9, b: -1e9 }), hb = innerWidth < 600 ? 122 : 78, top = 26, f = Math.min(1, (innerHeight - hb - top - 6) / (U.b - U.t), innerWidth / (U.r - U.l)), ox = (innerWidth - (U.r - U.l) * f) / 2, oy = top + Math.max(0, (innerHeight - hb - top - 6 - (U.b - U.t) * f) / 2);
    for (const { d, r: r0 } of D) {
      const r = { left: ox + (r0.left - U.l) * f, top: oy + (r0.top - U.t) * f, width: r0.width * f, height: r0.height * f }, q = document.createElement('div'), i = d._l.i, c = d._l.c ?? { l: 0, t: 0, r: 1, b: 1 }; q.className = 'lp'; q.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`; w.append(q);
      const s = await pageText(P, i).catch(() => ''); if (live !== w) return;
      const cv = await draw(P, i, r.width * 2, d._l.c), im = new Image(); im.src = cv.toDataURL('image/jpeg', .9); im.alt = 'ページの画像'; im.draggable = false; free(cv); if (live !== w) return; q.append(im);
      if (s.length > 5) { q.classList.add('own'); await textLayer(P, i, q, r.width, c).catch(e => console.warn(e)); continue; }
      const a = await S.getLines(id, i); if (live !== w) return; a ? overlay(q, c, a) : scan.push({ q, i, c });
    }
    const ready = scan.length && await O.has(); if (live !== w) return;
    w.insertAdjacentHTML('beforeend', `<div class="lb"><p>${scan.length ? 'このページは文字の情報がない画像です。読み取ると、文字を選べます' : '文字を長押しすると選べます'}</p>${scan.length ? '<button class="primary" data-k="read">文字を読み取る（無料）</button>' : ''}<button data-k="copy">すべてコピー</button><button data-k="open">文字で開く</button><button data-k="end">終わる</button></div>`);
    const say = s => { const p = w.querySelector('.lb p'); if (p) p.textContent = s; };
    const read = async () => { const b = w.querySelector('[data-k=read]'); if (!b || b.disabled) return; b.disabled = true; try { while (scan.length) { const { q, i, c } = scan[0]; await readPage(i, 'here', say); const a = await S.getLines(id, i); if (live !== w) return; overlay(q, c, a); scan.shift(); } b.remove(); say(w.querySelector('.ol span,.textLayer span') ? '文字を長押しすると選べます' : 'このページに文字はありませんでした'); } catch (e) { b.disabled = false; say(e.message); } };
    // 行の折り返しは、コピーするときにつなげる
    w.addEventListener('copy', e => { const s = getSelection(); if (!s.rangeCount || !w.querySelector('.ol')) return; const f = s.getRangeAt(0).cloneContents(), a = [...f.querySelectorAll('span')]; if (a.length < 2) return; e.clipboardData.setData('text/plain', join(a.map(x => ({ t: x.textContent, e: x.dataset.e === '1' })))); e.preventDefault(); });
    w.addEventListener('click', async e => { const k = e.target.dataset.k; if (k === 'read') read(); if (k === 'end') endLive(); if (k === 'open') { endLive(); textDlg(); } if (k === 'copy') { const t = e.target; t.disabled = true; t.textContent = '読み取り中…'; try { const s = await unitText(say); await copy(s); } catch (x) { toast(x.message, 1); } t.disabled = false; t.textContent = 'すべてコピー'; } });
    if (ready) read();
  }
  function endLive() { live?.remove(); live = null; $('rLive').setAttribute('aria-pressed', false); }
  async function unitText(say) { const P = C.pdf(), id = book().id, a = [], known = T?.id === id ? T.map : await S.texts(id); for (const i of [...new Set([rd.cur, rd.last])]) { const own = await pageText(P, i).catch(() => ''); a.push(own.length > 5 ? own : known.get(i) ?? await readPage(i, undefined, say)); } return a.filter(Boolean).join('\n\n'); }
  async function copy(s) { if (!s) return toast('このページに文字はありませんでした', 1); try { await navigator.clipboard.writeText(s); toast('コピーしました'); } catch { textShow(s); } }
  function textShow(s) { dlg(`${rd.cur + 1}ページの文字`, `<div class="txt" tabindex="0">${esc(s)}</div><div class="acts"><button class="primary" data-k="copy">すべてコピー</button><button data-k="tr">翻訳</button><button data-k="web">調べる</button></div><p class="sub">選んだ所だけをコピーしたり、翻訳や調べるに使ったりもできます。</p>`).onclick = e => { const k = e.target.dataset.k, q = String(getSelection()).trim() || s; if (k === 'copy') copy(q); if (k === 'tr') window.open('https://translate.google.com/?sl=auto&tl=ja&op=translate&text=' + encodeURIComponent(q.slice(0, 1800)), '_blank'); if (k === 'web') window.open('https://www.google.com/search?q=' + encodeURIComponent(q.slice(0, 80)), '_blank'); }; }
  async function textDlg() { dlg(`${rd.cur + 1}ページの文字`, '<p>文字を読み取っています…</p>'); const mine = $('dBody').firstChild; try { const s = await unitText(x => { mine.textContent = x; }); if (mine.isConnected) s ? textShow(s) : (mine.textContent = 'このページに文字はありませんでした。'); } catch (e) { if (mine.isConnected) { mine.className = 'err'; mine.textContent = e.message; } } }

  // ── Webで調べる・ページのメニュー ──
  const web = btn => pop(btn, 'この本をWebで見る', [['https://www.google.com/search?q=', 'Googleで調べる', 'find'], ['https://www.amazon.co.jp/s?k=', 'Amazonで見る', 'web'], ['https://bookmeter.com/search?keyword=', '読書メーターで感想を見る', 'list']].map(([u, l, i]) => row('u', u, i, l, false)).join(''), (_, u) => { unpop(); const b = book(); window.open(u + encodeURIComponent(b.title + (u.includes('bookmeter') ? '' : ' ' + (b.author || ''))), '_blank'); });
  function pageMenu(btn) {
    const b = book(), p = rd.cur, has = (b.blanks ?? []).includes(p);
    pop(btn, `${p + 1}ページ`, row('go', '', 'find', 'ページ番号を入れて移動', false) + row('text', '', 'text', '文字で開く', false) + row('blank', '', 'two', has ? '前に入れた空白ページを取る' : '前に空白ページを入れる<small>見開きの左右がずれるときに使う</small>', has) + row('cov', '', 'cover', 'この本の表紙にする', false) + row('share', '', 'img', 'ページを画像で保存・共有', false), async k => {
      unpop();
      if (k === 'go') { dlg('ページへ移動', `<form id="gf"><label>ページ番号（1〜${b.pages}）<input id="gN" type="number" inputmode="numeric" min="1" max="${b.pages}" value="${p + 1}"></label><div class="acts"><button class="primary grow">移動</button></div></form>`); $('gN').select(); $('gf').onsubmit = e => { e.preventDefault(); const n = +$('gN').value; shut(); if (n) C.jump(Math.max(1, Math.min(b.pages, n)) - 1); }; }
      if (k === 'text') textDlg(); if (k === 'blank') { await upd(b.id, { blanks: has ? b.blanks.filter(x => x !== p) : [...(b.blanks ?? []), p] }); if (!rd.two) toast('見開きで表示したときに効きます'); }
      if (k === 'cov') { await setCover(b.id, await jpeg(C.pdf(), p, 420, .8)); toast('表紙にしました'); }
      if (k === 'share') { const u = await jpeg(C.pdf(), p, 1800, .9), f = new File([await (await fetch(u)).blob()], `${b.title} p${p + 1}.jpg`.replace(/[\\/:*?"<>|]/g, '_'), { type: 'image/jpeg' }); try { if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f] }); else { const a = document.createElement('a'); a.href = u; a.download = f.name; a.click(); } } catch (e) { if (e.name !== 'AbortError') toast('共有できませんでした', 1); } }
    });
  }
  const setCover = (id, url) => C.setCover(id, url);

  // ── 本の情報 ──
  const ymd = t => t ? new Date(t).toLocaleDateString('sv-SE') : '';
  const META = [['title', 'タイトル'], ['yomi', 'よみ'], ['author', '著者'], ['genre', 'ジャンル'], ['issued', '出版年（月日）'], ['publisher', '出版元'], ['isbn', 'ISBNコード'], ['memo', 'その他']];
  async function info(id) {
    const b = S.book(id), f = await S.get('files', id), tx = (await S.texts(id)).size, p = C.pace(b), ms = S.marks(id), cv = await C.coverOf(id), inR = book()?.id === id, d = t => t ? new Date(t).toLocaleString('ja-JP', { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '–';
    const genres = [...new Set(S.books().map(x => x.genre).filter(Boolean))], st = b.status || 'unread';
    const el = dlg('本の情報', `<div class="inf"><div class="side">${cv ? `<img class="cov" src="${cv}" alt="">` : `<div class="cov none">${esc(b.title)}</div>`}<button data-k="cover">表紙を変える</button><dl><dt>大きさ</dt><dd>${(b.size / 1e6).toFixed(1)} MB</dd><dt>総ページ数</dt><dd>${b.pages}ページ</dd><dt>種類</dt><dd>PDF</dd>${tx ? `<dt>文字の読み取り</dt><dd>${tx >= b.pages ? '全ページ' : `${tx} / ${b.pages}ページ`}${inR ? '' : '<br><button class="link" data-k="dtx">消す</button>'}</dd>` : ''}<dt>追加した日</dt><dd>${d(b.added)}</dd><dt>最後に開いた日</dt><dd>${d(b.last)}</dd>${p.sec ? `<dt>読んだ時間</dt><dd>${C.mins(p.sec)}</dd>` : ''}</dl></div><div class="main">
    <div class="acts">${inR ? '' : f ? `<button class="primary" data-k="read">${st === 'reading' ? '続きを読む' : st === 'done' ? 'もう一度読む' : '読み始める'}</button>` : '<button class="primary" data-k="file">PDFを入れ直す</button>'}<button data-k="note">Book Listに登録</button>${ms.length ? `<button data-k="marks">線を引いた所</button>` : ''}${b.url ? '<button data-k="notion">Notionで開く</button>' : ''}</div>
    ${f ? '' : '<p class="sub">PDFはこの端末にありません。同じPDFを選ぶと、前に読んだ所と線がそのまま戻ります。</p>'}
    ${C.trail(id)}
    <h3>ファイル</h3><p class="fn">${esc(b.file)}</p><h3>読書の状態</h3><div class="seg">${[['unread', '未読'], ['reading', `読書中${b.page ? `（${Math.round((b.page + 1) / b.pages * 100)}%）` : ''}`], ['done', '読了']].map(([k, l]) => `<button data-s="${k}" class="${st === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    ${C.when(b) ? `<p class="sub">${C.when(b)}</p>` : ''}<div class="two"><label>読み始めた日<input type="date" data-d="started" max="${ymd(Date.now())}" value="${ymd(C.from(b))}"></label>${st === 'done' ? `<label>読み終えた日<input type="date" data-d="finished" max="${ymd(Date.now())}" value="${ymd(b.finished)}"></label>` : ''}</div>
    <h3>この本の設定</h3>${toolRow(b)}
    <h3>書誌</h3><div class="acts"><button data-k="isbn">ISBNから入れる（無料）</button><button data-k="auto">書名から自動で入れる</button></div><div id="iC"></div>${META.map(([k, l]) => `<label>${l}<input data-m="${k}" value="${esc(b[k])}" ${k === 'genre' ? 'list="gl"' : ''} ${k === 'title' ? 'id="iT"' : k === 'author' ? 'id="iA"' : ''}></label>`).join('')}<datalist id="gl">${genres.map(g => `<option value="${esc(g)}">`).join('')}</datalist>
    ${S.folders().length ? `<label>フォルダ<select data-m="folder"><option value="">なし</option>${S.folders().map(x => `<option value="${x.id}" ${x.id === b.folder ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>` : ''}
    <label>タグ（読点か空白で区切る）<input data-m="tags" value="${esc((b.tags ?? []).join('、'))}"></label>
    <div class="acts">${f && !inR ? '<button data-k="drop">PDFだけ消して空きを作る</button>' : ''}${inR ? '' : '<button class="danger" data-k="del">本を削除</button>'}</div></div></div>`, () => { if (!inR && !$('shelf').hidden) C.renderShelf(); });
    let sure = 0; el.onchange = async e => {
      const w = e.target.dataset.d; if (w) {
        const t = e.target.value ? new Date(e.target.value + 'T12:00').getTime() : null, n = S.book(id), s0 = w === 'started' ? t : C.from(n), z = w === 'finished' ? t : n.status === 'done' ? n.finished : null;
        if (w === 'finished' && !t) return info(id); if (s0 && z && ymd(s0) > ymd(z)) { toast('読み終えた日が、読み始めた日より前になっています', 1); return info(id); }
        await S.save('book', id, w === 'started' ? { started: t, startedSet: !!t } : { finished: t }); if (inR) C.setCur(S.book(id)); return info(id);
      }
      const k = e.target.dataset.m; if (!k) return; const v = e.target.value.trim(); if (k === 'title' && !v) { e.target.value = S.book(id).title; return; } await S.save('book', id, k === 'folder' ? { folder: v || null } : k === 'tags' ? { tags: [...new Set(v.split(/[、,，\s　]+/).filter(Boolean))] } : { [k]: v, ...(k === 'title' ? { titleSet: true } : {}) }); if (inR) { C.setCur(S.book(id)); C.head(); } };
    el.onclick = async e => {
      const t = e.target.closest('button'); if (!t) return; const k = t.dataset.k;
      if (t.dataset.s) { const s = t.dataset.s; await upd(id, { status: s, ...(s === 'done' ? { finished: b.finished ?? Date.now() } : {}), ...(s === 'reading' ? { last: Date.now() } : {}) }, false); if (s === 'done') C.endAudio(id); return info(id); }
      if (k === 'read') { shut(); if (S.book(id).status === 'done') await S.save('book', id, { status: 'reading', page: 0 }); C.openBook(id); }
      if (k === 'file') { shut(); $('file').click(); } if (k === 'marks') C.marksDlg(id); if (k === 'note') C.noteDlg(id); if (k === 'notion') window.open(b.url, '_blank');
      if (k === 'dtx') { if (t.dataset.ok) { await S.dropTexts(id); toast('この本の読み取った文字を消しました'); return info(id); } t.dataset.ok = 1; t.textContent = 'もう一度押すと消えます'; }
      if (k === 'drop') { await S.dropFile(id); shut(); C.renderShelf(); toast('PDFを消しました。線と記録は残っています'); }
      if (k === 'del') { if (!sure++) { t.textContent = 'もう一度押すと、線と記録も消えます'; return; } C.endAudio(id); await C.trailDrop(id); for (const m of S.marks(id)) await S.save('mark', m.id, { deleted: true }); await S.save('book', id, { deleted: true }); if (S.items.has('cv-' + id)) await S.save('cover', 'cv-' + id, { deleted: true, img: '' }); await S.dropFile(id); await S.dropTexts(id); await S.del('blobs', 'c:' + id); shut(); C.renderShelf(); }
      if (k === 'cover') pop(t, '表紙を変える', row('c', 'pick', 'img', '写真や画像から選ぶ', false) + row('c', 'web', 'web', '書名から探す', false) + (f ? row('c', 'first', 'cover', '1ページ目に戻す', false) : ''), async (_, c) => { unpop(); if (c === 'pick') { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = async () => { try { await setCover(id, await shrink(i.files[0])); info(id); } catch { toast('この画像は読めませんでした', 1); } }; i.click(); } if (c === 'first') { await setCover(id, await C.firstPage(id, f.size)); info(id); } if (c === 'web') cand(true); });
      if (k === 'auto') cand(false);
      if (k === 'isbn') {
        const box = $('iC'), typed = Isbn.to13(S.book(id).isbn), say = s => { if (box.isConnected) box.innerHTML = `<p class="sub">${s}</p>`; }; let P = null, own = false; if (box.dataset.b) return; box.dataset.b = 1; say('ISBNを探しています…');
        try {
          if (!typed) { if (!f) throw new Error('PDFがこの端末にないので、奥付を読めません。ISBNコードの欄に番号を入れると調べられます'); if (inR) P = C.pdf(); else { P = await openPdf(id, f.size); own = true; } const last = await pageText(P, P.numPages - 1).catch(() => ''), first = await pageText(P, Math.min(3, P.numPages - 1)).catch(() => ''); if (last.length + first.length < 12) await data(say); }
          const r = await Isbn.run(id, P, api, { force: true, go: () => box.isConnected, say: (k, n) => say(`奥付を探しています（${k} / ${n}ページ）…`) }); if (r.stop) return;
          if (r.ok) { if (inR) { C.setCur(S.book(id)); C.head(); } if (!inR && !$('shelf').hidden) C.renderShelf(); toast('ISBNから書誌を入れました'); if (box.isConnected) info(id); } else say(r.isbn || typed ? `ISBN ${r.isbn || typed} の本は見つかりませんでした。「書名から自動で入れる」を使ってください。` : '奥付にISBNが見つかりませんでした。下の「ISBNコード」に番号を入れて、もう一度押すと調べられます。');
        } catch (x) { if (box.isConnected) box.innerHTML = `<p class="err">${esc(x.message)}</p>`; } finally { delete box.dataset.b; if (own) P?.destroy(); }
      }
      if (t.dataset.i) { const x = found[+t.dataset.i]; if (picking) { try { await setCover(id, await shrink(await (await fetch(x.cover)).blob())); info(id); } catch { toast('この表紙は取り込めませんでした。画像を保存して「写真や画像から選ぶ」で入れてください', 1); } return; } const n = {}; if (x.author) n.author = x.author; if (x.year) n.issued = String(x.year); if (x.publisher) n.publisher = x.publisher; if (x.isbn) n.isbn = x.isbn; if (x.title) { n.title = x.title; n.titleSet = true; } await S.save('book', id, n); if (inR) { C.setCur(S.book(id)); C.head(); } info(id); toast('書誌を入れました'); }
    };
    let found = [], picking = false;
    const cand = async cover => { picking = cover; const box = $('iC'); box.innerHTML = '<p class="sub">探しています…</p>'; box.scrollIntoView({ block: 'nearest' }); try { found = (await api({ action: 'searchBooks', q: $('iT').value }, 'book-clip')).items.filter(x => !cover || x.cover).slice(0, 8); if (!box.isConnected) return; box.innerHTML = found.length ? `<div class="pick">${found.map((x, i) => `<button data-i="${i}" class="cd">${x.cover ? `<img src="${esc(x.cover)}" alt="" loading="lazy">` : '<i></i>'}<span>${esc(x.title)}<small>${esc([x.author, x.publisher, x.year].filter(Boolean).join('・'))}</small></span></button>`).join('')}</div>` : '<p class="sub">見つかりませんでした。書名を短くすると見つかることがあります。</p>'; } catch (x) { if (box.isConnected) box.innerHTML = `<p class="err">${esc(x.message)}</p>`; } };
  }
  async function shrink(blob) { const u = URL.createObjectURL(blob); try { const im = new Image(); im.src = u; await im.decode(); const k = Math.min(1, 420 / im.naturalWidth), c = document.createElement('canvas'); c.width = im.naturalWidth * k; c.height = im.naturalHeight * k; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', .82); } finally { URL.revokeObjectURL(u); } }

  // ── 読書画面の設定 ──
  function readSet() {
    const r = rs();
    dlg('読書画面の設定', `<div class="acts"><button data-au>自動でやること（文字の読み取り・AI）</button></div><h3>指の動き</h3>${sel('edge', '画面の両端を押す', r.edge, [['turn', '進む・戻る'], ['next', 'どちらも進む'], ['menu', 'メニューを出す'], ['none', '何もしない（真ん中と同じ）']])}${sel('dbl', '真ん中を2回押す', r.dbl, [['zoom', '拡大・元に戻す'], ['bm', 'しおり'], ['none', '何もしない']])}${sel('up', '上にはらう', r.up, [['close', '本を閉じる'], ['menu', 'メニューを出す'], ['bm', 'しおり'], ['none', '何もしない']])}${sel('three', '3本指で横にはらう', r.three, [['book', '次・前の本に移る'], ['none', '何もしない']])}${sel('hold', '段落を長押しする', r.hold, [['ai', 'AIにかみくだいて説明してもらう'], ['none', '何もしない']])}<p class="sub">「上にはらう」は、ページを縦に動かす設定の本では使えません。</p>
    <h3>次・前の本への移動</h3>${sel('scope', '移る本', r.scope, [['all', '端末にあるすべての本'], ['reading', '読書中の本だけ'], ['unread', '未読と読書中の本'], ['fav', 'お気に入りだけ']])}${sw('navEnd', '読了ずみの本は、最後まで行ったら次の本を開く', r.navEnd)}
    <h3>表示の助け</h3>${sw('stat', '読書中のステータスバー', r.stat, '読んだページと割合を、下の真ん中に出す（iPadは時刻も左上に）')}${sw('prog', '読書中のプログレスバー', r.prog, '本の中の位置を下に出す')}${sw('blk', '1回の長さのバー', r.blk, '今回の読書の時間を、左下から伸びる線で出す')}${sw('tools', '本の設定メニュー', r.tools, '上に並ぶ11個のボタン')}${sw('live', 'テキスト認識のボタン', r.live)}${sw('copy', '線を引いたら、その文をコピーする', r.copy)}${sel('ocr', '「文字で開く」の読み取り方', r.ocr, [['here', 'iPadの中で（無料）'], ['ai', 'AIで（1ページ約0.13円）']])}${sw('bm', 'ページ上にしおりを表示', r.bm)}
    <h3>表示のしかた</h3>${sw('shadow', '見開きの影を表示', r.shadow)}${sw('art', '読み始めに表紙を見せる', r.art)}${sw('autoBlank', '見開きの位置を空白ページで自動でそろえる', r.autoBlank, '見開きの絵が途中に入っている本で使う')}
    <h3>1回の長さ</h3><div class="seg">${[5, 10, 15, 25].map(m => `<button data-min="${m}" class="${m === cfg.get('min', 5) ? 'on' : ''}">${m}分</button>`).join('')}</div>
    <h3>キーボード・ページめくりリモコン</h3>${sel('keyLR', '← → キー', r.keyLR, [['look', '押した向きにめくる'], ['fwd', '→ で進む、← で戻る'], ['none', '使わない']])}${sw('keyUD', '↑ ↓ と PageUp・PageDown でめくる', r.keyUD)}${sw('keySp', 'スペースと Enter で進む', r.keySp)}
    <p class="sub">iPadの画面のいちばん下の横棒（ホームインジケーター）は、Webアプリからは隠せません。</p><p class="sub">iPadの中での文字の読み取りには、国立国会図書館の「NDLOCR-Lite」（CC BY 4.0）を改変して使っています。</p>`);
    $('dBody').onchange = e => { const t = e.target, k = t.dataset.k; if (!k) return; setRs({ [k]: t.type === 'checkbox' ? t.checked : t.value }); apply(); };
    $('dBody').onclick = e => { if ('au' in e.target.dataset) return C.autoDlg(readSet); const m = e.target.dataset.min; if (!m) return; cfg.set('min', +m); e.target.parentNode.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === e.target)); };
  }
  // 「自動でやること」で切り替えたとき
  function autoSet(k, on) { if (k === 'auto') { if (on) { if (book()) auto(); } else if (ocr.auto) ocr.on = false; } if (book()) apply(); }
  function apply() { const r = rs(); rd.tap = { edge: r.edge, dbl: r.dbl !== 'none', up: r.up !== 'none', three: r.three !== 'none', hold: r.hold !== 'none' }; $('rLive').hidden = !r.live; $('rGuide').hidden = !r.guide && !(book() && C.trailOn(book().id)); $('stat').hidden = !r.stat; $('reader').classList.toggle('st', r.stat); $('prog').hidden = !r.prog; $('block').hidden = !r.blk; if (!book()) return; look(); tools(); rd.repaint(); bar(); if (rd.shadow !== r.shadow || rd.autoBlank !== r.autoBlank) rd.set(readerOpt(book())); }
  function bar() { const b = book(); if (!b || rd.cur == null) return; const q = (rd.last + 1) / b.pages * 100, i = $('prog').firstElementChild; i.style.width = q + '%'; $('prog').style.direction = b.rtl !== false ? 'rtl' : 'ltr'; $('stat').innerHTML = `<span class="stc">${new Date().toLocaleTimeString('ja-JP', { hour: 'numeric', minute: '2-digit' })}</span><span class="stp">${rd.last + 1} / ${b.pages}ページ・${Math.round(q)}%</span>`; }
  setInterval(() => !$('stat').hidden && bar(), 20000);

  // ── 次・前の本 ──
  async function near(d) { const have = new Set((await S.all('files')).map(f => f.id)), c = rs().scope, id = book().id, a = S.books().filter(b => b.id === id || (have.has(b.id) && (c === 'all' || (c === 'fav' ? b.fav : c === 'reading' ? b.status === 'reading' : b.status !== 'done')))).sort((x, y) => (x.yomi || x.title).localeCompare(y.yomi || y.title, 'ja')); return a[a.findIndex(b => b.id === id) + d]; }
  async function goBook(d) { const b = await near(d); if (!b) return toast(d > 0 ? '次の本はありません' : '前の本はありません'); await C.swap(b.id); toast(b.title); }
  const act = k => { if (k === 'close') C.leave(); if (k === 'menu') C.ui(); if (k === 'bm') toggleBm(); };

  for (const [id, i, l] of [['rBack', 'x', '本を閉じる'], ['rList', 'list', '目次・しおり・線'], ['rFind', 'find', '検索'], ['rWeb', 'web', 'Webで見る'], ['rInfo', 'info', '本の情報'], ['rPg', 'more', 'ページのメニュー'], ['rLive', 'text', 'テキスト認識'], ['rPen', 'pen', '指で線を引く'], ['rGuide', 'guide', '予告編と目次'], ['rThumb', 'grid', 'ページ一覧'], ['rSet', 'wrench', '読書画面の設定'], ['rBm', 'bm', 'しおり']]) { $(id).innerHTML = ic(i); $(id).setAttribute('aria-label', l); $(id).title = l; }
  $('rL').innerHTML = ic('bl'); $('rR').innerHTML = ic('br'); const lr = d => chapter(d * (book().rtl !== false ? -1 : 1)); $('rL').onclick = () => lr(-1); $('rR').onclick = () => lr(1);
  $('rList').onclick = () => listDlg(); $('rFind').onclick = searchDlg; $('rWeb').onclick = e => web(e.currentTarget); $('rInfo').onclick = () => info(book().id); $('rBm').onclick = toggleBm; $('rPg').onclick = e => pageMenu(e.currentTarget); $('rLive').onclick = liveText; $('rSet').onclick = readSet;
  addEventListener('keydown', e => { if ($('reader').hidden || $('dlg').open || popEl || live || !book() || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) { if (e.key === 'Escape') { unpop(); if (live) endLive(); } return; } const r = rs(), f = book().rtl !== false; let d = 0; if (r.keyLR !== 'none' && /^Arrow(Left|Right)$/.test(e.key)) d = (e.key === 'ArrowRight' ? 1 : -1) * (r.keyLR === 'look' && f ? -1 : 1); if (r.keyUD && /^(ArrowDown|PageDown)$/.test(e.key)) d = 1; if (r.keyUD && /^(ArrowUp|PageUp)$/.test(e.key)) d = -1; if (r.keySp && (e.key === ' ' || e.key === 'Enter') && e.target.tagName !== 'BUTTON') d = 1; if (e.key === 'Escape') return C.ui(); if (d) { e.preventDefault(); rd.step(d); } });
  apply();
  // 1ページ分の文字（あれば行の場所も）。なければその場で読み取る
  async function need(i, say) {
    const P = C.pdf(), id = book().id, own = await pageText(P, i).catch(() => ''); if (own.length > 5) return { p: i, text: own, boxes: await textBoxes(P, i).catch(() => null) }; let t = (T?.id === id ? T.map : await S.texts(id)).get(i); if (t == null) t = await readPage(i, 'here', say); return { p: i, text: t, lines: await S.getLines(id, i) };
  }
  // 読み取りずみの文字と場所だけを返す（新しく読み取りはしない）
  async function peek(i) {
    const P = C.pdf(), id = book().id, own = await pageText(P, i).catch(() => ''); if (own.length > 5) return { p: i, text: own, boxes: await textBoxes(P, i).catch(() => null) }; const t = (T?.id === id ? T.map.get(i) : null) ?? await S.get('blobs', `t:${id}:${i}`); return t == null ? null : { p: i, text: t, lines: await S.getLines(id, i) };
  }
  const A = asker({ ...C, rs, readPage });
  return { hold: A.hold, holdTip: A.holdTip, peek, need, toc, readN, auto, autoSet, look, dyn, tools, apply, bar, bmBtn, info, unpop, endLive, act, goBook, near, onDouble: p => rs().dbl === 'zoom' ? rd.toggleZoom(p) : act(rs().dbl), onUp: () => act(rs().up), reset() { A.end(); T = null; ocr.on = false; ocr = { on: false, err: '' }; outOf = null; endLive(); unpop(); } };
}
