// 奥付のISBNを端末の中で読み取り、その番号で書誌を調べて、書名・著者などを入れる。AIは使わない
import * as S from './store.js';
import * as O from './ocr.js';
import { openPdf, pageText } from './pdf.js';
const dig = s => s.replace(/[OoＯQD]/g, '0').replace(/[lI|!]/g, '1').replace(/[Zz]/g, '2').replace(/S/g, '5').replace(/B/g, '8');
export function to13(s) {
  s = String(s ?? '').normalize('NFKC').replace(/[^0-9Xx]/g, '').toUpperCase();
  if (/^97[89]\d{10}$/.test(s)) return [...s].reduce((n, c, i) => n + c * (i % 2 ? 3 : 1), 0) % 10 ? '' : s;
  if (!/^\d{9}[\dX]$/.test(s) || [...s].reduce((n, c, i) => n + (c === 'X' ? 10 : +c) * (10 - i), 0) % 11) return '';
  const a = '978' + s.slice(0, 9); return a + (10 - [...a].reduce((n, c, i) => n + c * (i % 2 ? 3 : 1), 0) % 10) % 10;
}
// 1ページの文字からISBNを探す。確かめ用の数字が合うものだけ
export function find(text) {
  const t = String(text ?? '').normalize('NFKC').replace(/[‐‑–—―−ー－]/g, '-'), o = new Set(); let m;
  const near = /[I1l|][S5][B8]N/gi; while ((m = near.exec(t))) { const w = dig(t.slice(m.index + 4, m.index + 34)).replace(/^[^0-9]*(?:1[03]\s*[:：)])?[^0-9]*/, ''), d = (w.match(/^[0-9Xx\s.-]+/) ?? [''])[0].replace(/[^0-9Xx]/g, ''); const x = to13(d.slice(0, 13)) || to13(d.slice(0, 10)); if (x) o.add(x); }
  const bare = /97[89][\s-]?\d(?:[\s-]?\d){9}(?!\d)/g; while ((m = bare.exec(t))) { const x = to13(m[0]); if (x) o.add(x); }
  return [...o];
}
// その本自身のISBNらしさ。ほかの本の広告（ISBNがいくつも並ぶページ）は使わない
export function judge(text) {
  const a = find(text); if (a.length !== 1) return null; const t = text.normalize('NFKC').replace(/\s/g, '');
  const own = /発行所|発行者|発行人|印刷所|印刷・?製本|第?[0-9一二三四五六七八九十]+刷|乱丁|落丁|Printedin|Copyright|©/i.test(t) ? 2 : /C[0-9]{4}|定価|本体|[¥￥]/.test(t) ? 1 : 0; return { isbn: a[0], own };
}
const nz = s => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[\s\-_―—~〜!?「」『』()【】\[\]・:.,、。]/g, '');
const like = (a, b) => { a = nz(a); b = nz(b); const n = Math.min(a.length, b.length, 5); return n > 1 && (a.includes(b.slice(0, n)) || b.includes(a.slice(0, n))); };
const person = s => String(s ?? '').replace(/[,，]\s*\d{3,4}.*$/, '').replace(/\s*[／\/].*$/, '').replace(/[,，]\s*/g, ' ').replace(/^([^\x00-\x7f]+) ([^\x00-\x7f]+)$/, '$1$2').trim();
export function parseBD(d) {
  const x = d?.[0]; if (!x?.summary?.title) return null; const D = x.onix?.DescriptiveDetail ?? {}, T = D.TitleDetail?.TitleElement, sub = T?.Subtitle?.content, y = String(x.summary.pubdate ?? '').replace(/\D/g, ''), C = [D.Contributor ?? []].flat();
  const role = c => [c.ContributorRole ?? []].flat(), au = C.filter(c => !role(c).length || role(c).some(r => /^A/.test(r))).map(c => person(c.PersonName?.content)).filter(Boolean);
  return { isbn: to13(x.summary.isbn), title: [x.summary.title, x.summary.volume, sub].filter(Boolean).join(' ').trim(), yomi: T?.TitleText?.collationkey ?? '', author: [...new Set(au)].join('、') || person(x.summary.author), publisher: x.summary.publisher ?? '', issued: y.length >= 6 ? `${y.slice(0, 4)}-${y.slice(4, 6)}` : y.slice(0, 4) };
}
// 番号で書誌を調べる。openBD → だめなら Google Books・国会図書館（Booklipと同じ関数）
export async function lookup(isbn, api) {
  let net = false; try { const r = await fetch('https://api.openbd.jp/v1/get?isbn=' + isbn, { signal: AbortSignal.timeout?.(12000) }); if (r.ok) { net = true; const b = parseBD(await r.json()); if (b && b.isbn === isbn) return b; } } catch (e) { console.warn('openBD', e); }
  for (const q of ['isbn:' + isbn, isbn]) { const { items } = await api({ action: 'searchBooks', q }, 'book-clip'), x = items.find(i => to13(i.isbn) === isbn); net = true; if (x?.title) return { isbn, title: x.title, yomi: '', author: x.author ?? '', publisher: x.publisher ?? '', issued: x.year ? String(x.year) : '' }; }
  if (!net) throw new Error('書誌を調べられませんでした'); return null;
}
// 奥付はたいてい最後のほう。なければ初めのほう（洋書や翻訳書）も見る
export async function scan(id, pdf, go, say) {
  const n = pdf.numPages, q = []; for (let i = n - 1; i >= Math.max(0, n - 12); i--) q.push(i); for (let i = 1; i <= Math.min(5, n - 1); i++) if (!q.includes(i)) q.push(i); const back = new Set(); let weak = null, ocr = null, skip = false, txt = 0;
  for (const [k, i] of q.entries()) {
    if (!go()) return { stop: true }; let t = await pageText(pdf, i).catch(() => '');
    if (t.length > 5) txt++; else { t = await S.get('blobs', `t:${id}:${i}`); if (t == null) { ocr ??= await O.has(); if (!ocr) { skip = true; continue; } say?.(k + 1, q.length); const r = await O.read(pdf, i); t = r.text; await S.saveLines(id, i, r.lines); await S.saveText(id, i, t); } }
    const j = judge(t); if (j?.own === 2) return { isbn: j.isbn }; if (j?.own) back.add(j.isbn); if (j) weak ??= j.isbn;
  }
  if (back.size === 1) return { isbn: [...back][0] };
  return weak ? { isbn: weak, weak: true } : { none: true, skip: skip && txt < 3 };
}
// 見つけた書誌を本に入れる。自分で直した所は変えない（force = ボタンを押したとき）
export async function put(id, x, force) {
  const b = S.book(id), ai = b.guide ?? {}, mine = b.titleSet && b.title !== ai.title, n = { isbn: x.isbn, isbnAt: Date.now() };
  if (force || !mine) Object.assign(n, { title: x.title, titleSet: true }); for (const k of ['author', 'publisher', 'issued', 'yomi']) if (x[k] && (force || !b[k] || (k === 'author' && b.author === ai.author) || (k === 'issued' && x.issued.startsWith(b.issued)))) n[k] = x[k];
  await S.save('book', id, n); return n.title && n.title !== b.title ? { from: b.title, to: n.title } : null;
}
// 1冊分。結果：{ok,changed} / {none} / {stop}
export async function run(id, pdf, api, { go = () => true, force = false, say } = {}) {
  const b = S.book(id); let r = b.isbn && to13(b.isbn) ? { isbn: to13(b.isbn) } : b.isbnFound && !force ? { isbn: b.isbnFound, weak: b.isbnWeak } : await scan(id, pdf, go, say); if (r.stop || !S.book(id)) return { stop: true };
  if (r.none) { if (!r.skip) await S.save('book', id, { isbnAt: Date.now() }); return r; }
  await S.save('book', id, { isbnFound: r.isbn, isbnWeak: !!r.weak }); const x = await lookup(r.isbn, api); if (!S.book(id)) return { stop: true }; if (!x || (r.weak && !force && !like(x.title, S.book(id).title))) { await S.save('book', id, { isbnAt: Date.now() }); return { none: true, isbn: r.isbn }; }
  return { ok: true, book: x, changed: await put(id, x, force) };
}
export const due = b => b && !b.isbnAt && !b.deleted;
// 本棚を出している間に、まだ調べていない本を1冊ずつ調べる
export function queue({ api, on, busy, done, note }) {
  let act = false; return async function next() {
    if (act || !on() || !navigator.onLine) return; act = true; const seen = new Set(); let hit = 0, need = 0; S.cfg.set('isbnRun', 1);
    try { while (on() && !busy() && navigator.onLine) { const have = new Map((await S.all('files')).map(f => [f.id, f])), b = S.books().find(x => due(x) && have.has(x.id) && !seen.has(x.id)); if (!b) break; seen.add(b.id); let P; try { P = await openPdf(b.id, have.get(b.id).size); const r = await run(b.id, P, api, { go: () => on() && !busy(), say: (k, n) => note(b, k, n) }); if (r.stop) break; if (r.skip) need++; if (r.ok) { hit++; done(b.id, r.changed, r.book); } } catch (e) { console.warn('isbn', e); if (/ログイン/.test(e.message)) break; } finally { P?.destroy(); } } }
    finally { act = false; S.cfg.set('isbnRun', 0); note(null, need); }
  };
}
