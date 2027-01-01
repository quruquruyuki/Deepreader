// 続きの音声を先に用意する：この本の文字を区切ってサーバーに預ける。声にするのはサーバー（関数 deepbook-ahead）なので、アプリは閉じていてよい
import * as S from './store.js';
import * as O from './ocr.js';
import { openPdf, pageText, textBoxes } from './pdf.js';
import { clean } from './ear.js';
import { sentences } from './split.js';
export const FN = 'deepbook-ahead', key = b => 'av-' + b, of = b => { const r = S.items.get(key(b)); return r && !r.data.deleted ? r.data : null; }, onBooks = () => [...S.items.values()].filter(r => r.kind === 'ahead' && r.data.on && !r.data.deleted && S.book(r.data.book)).map(r => r.data);
const MAX = 5000, MIN = 1200;   // 1回分の文字数。5000字で約15分
// 1ページの文字。読み取りがまだなら、ocr のときだけここで読む
export async function page(id, P, i, ocr, note) {
  const own = await pageText(P, i).catch(() => ''); if (own.length > 5) return { p: i, text: own, boxes: await textBoxes(P, i).catch(() => null) };
  let t = await S.get('blobs', `t:${id}:${i}`); if (t == null) { if (!ocr || !await O.has()) return null; note?.(i); const r = await O.read(P, i); await S.saveLines(id, i, r.lines); await S.saveText(id, i, r.text); return { p: i, text: r.text, lines: r.lines }; }
  return { p: i, text: t, lines: await S.getLines(id, i) ?? undefined };
}
export function ahead(C) {
  const { api, sync } = C;
  const name = (ch, a, z) => { const c = [...(ch ?? [])].filter(x => x[0] <= a).at(-1), r = `${a + 1}〜${z + 1}ページ`; return c ? `${c[1]}${c[0] === a ? '' : '（続き）'}　${r}` : r; };
  // 1冊分を、読める所まで預ける。返すのは done / wait（まだ読み取っていない所まで来た）/ stop
  async function feed(id, P, { go, ocr, note }) {
    const n = P.numPages;
    for (;;) {
      const v = of(id); if (!v?.on) return 'stop'; if (v.eof || v.next >= n) { if (!v.eof) await S.save('ahead', key(id), { eof: true }); return 'done'; }
      const a = v.next, starts = new Set((v.ch ?? []).map(x => x[0])), ps = []; let i = a, len = 0;
      while (i < n && len < MAX && !(i > a && starts.has(i) && len >= MIN)) { if (!go()) return 'stop'; const p = await page(id, P, i, ocr, note); if (!p) return 'wait'; ps.push(p); len += p.text.replace(/\s/g, '').length; i++; }
      const cs = sentences(clean(ps)), b = S.book(id); if (!b || !of(id)?.on || !go()) return 'stop';
      if (cs.length) await api({ action: 'queue', book: id, bt: b.title, voice: v.voice, tier: v.tier, jobs: [{ id: S.newId(), title: name(v.ch, a, i - 1), from: a, to: i - 1, chunks: cs.map(c => ({ t: c.t, k: c.k, at: c.at })) }] }, FN);
      if (of(id)?.next === a) await S.save('ahead', key(id), { next: i, ...(i >= n ? { eof: true } : {}) });
    }
  }
  let act = false;
  // 本棚を出している間：預けていない本を1冊ずつ。読む画面では、開いている本の読み取りずみの分だけ
  async function all() {
    if (act || !navigator.onLine || !C.ready()) return; act = true; let lock;
    try {
      const cur = C.cur(), have = new Map((await S.all('files')).map(f => [f.id, f])), L = onBooks().filter(v => !v.eof && have.has(v.book));
      if (cur) { if (L.some(v => v.book === cur.id)) await feed(cur.id, C.pdf(), { ocr: false, go: () => C.cur()?.id === cur.id }); return; }
      const ocr = !S.cfg.get('ahOff', 0);
      for (const v of L) { let P; const go = () => !C.cur() && !C.busy(); if (!go()) break; try { P = await openPdf(v.book, have.get(v.book).size); if (ocr) { S.cfg.set('ahRun', 1); lock ??= await navigator.wakeLock?.request('screen').catch(() => null); } const n = P.numPages; await feed(v.book, P, { ocr, go, note: i => C.note(`「${(S.book(v.book)?.title ?? '').slice(0, 24)}」の音声を用意するため、文字を読んでいます（${i + 1} / ${n}ページ）`) }); } finally { S.cfg.set('ahRun', 0); P?.destroy(); C.note(''); } }
    } catch (e) { console.warn('ahead', e); } finally { act = false; lock?.release().catch(() => {}); }
  }
  async function start(id, from, ch, o) { await api({ action: 'clear', book: id }, FN); await S.save('ahead', key(id), { book: id, on: true, next: from, eof: false, ch, voice: o.voice, tier: o.tier, at: Date.now() }); await sync(); all(); }
  async function stop(id) { await S.save('ahead', key(id), { on: false }); await api({ action: 'clear', book: id }, FN); }
  const chaps = (id, ch) => { const v = of(id); if (v?.on && ch.length > (v.ch?.length ?? 0)) S.save('ahead', key(id), { ch }); };
  return { all, start, stop, chaps, state: () => api({ action: 'state' }, FN) };
}
