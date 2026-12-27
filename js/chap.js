// 目次にページ番号がない本（電子書籍を画像にした本など）で、章の始まるページを、読み取った文字から見つける
const nz = s => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[\s\-_―—–ー~〜!?！？「」『』()【】\[\]〔〕〈〉《》"'“”‘’〝〟・:.,、。…／\/|]/g, '');
const HEAD = /^(?:第?[0-9一二三四五六七八九十百]+[章部講話編節]|part[0-9]+|chapter[0-9]+|[序終]章)/;
// text の中で t にいちばん近い所。読み間違いを少し許す。{ i:場所, e:違いの数 }
function near(text, t, max) {
  const n = t.length, x = text.indexOf(t); if (x >= 0) return { i: x, e: 0 }; if (!max) return null;
  let a = Array.from({ length: n + 1 }, (_, j) => j), best = null; for (let i = 1; i <= text.length; i++) { const b = [0]; for (let j = 1; j <= n; j++) b[j] = Math.min(a[j - 1] + (text[i - 1] === t[j - 1] ? 0 : 1), a[j] + 1, b[j - 1] + 1); a = b; if (a[n] <= max && (!best || a[n] < best.e)) best = { i: Math.max(0, i - n), e: a[n] }; } return best;
}
// titles：章の名前、pages：Map(ページ → 文字)、skip：目次のページ（0から）。返すのは章ごとのページか null
export function chapters(titles, pages, skip = []) {
  const T = titles.map(t => { const f = nz(t), h = f.match(HEAD)?.[0] ?? '', c = f.slice(h.length); return { f, h, c }; }), P = [...pages.keys()].sort((a, b) => a - b).map(p => ({ p, t: nz(pages.get(p)) })), no = new Set(skip);
  // 章の名前がいくつも並ぶページは、目次かまとめなので使わない
  const many = Math.min(3, Math.max(2, T.length)); for (const q of P) { let n = 0; for (const t of T) { const k = t.c.length > 3 ? t.c : t.f; if (k.length > 2 && q.t.includes(k)) n++; } if (n >= many) no.add(q.p); }
  const C = []; T.forEach((t, k) => { for (const q of P) {
    if (no.has(q.p) || !q.t) continue; const top = q.t.slice(0, 90 + t.f.length), short = q.t.length < 160; let s = 0;
    const m = near(top, t.f, t.f.length < 7 ? 0 : Math.floor(t.f.length * .2)); if (m && (t.f.length > 6 || m.i <= 14 || short)) s = 2 - m.e / t.f.length - Math.min(m.i, 90) / 120;
    if (!s && t.h && t.c.length > 2) { const c = near(top, t.c, t.c.length < 7 ? 0 : Math.floor(t.c.length * .2)); if (c && (short || (c.i <= 24 && (t.c.length > 6 || q.t.includes(t.h))))) s = 1.5 - c.e / t.c.length - Math.min(c.i, 90) / 120; }
    if (s > .5) C.push({ k, p: q.p, s: s + (short ? .6 : 0) - q.p * 1e-4 });
  } });
  // 章の順とページの順が合う組み合わせのうち、いちばん確からしいもの
  C.sort((a, b) => a.p - b.p || b.k - a.k); let end = null; C.forEach((c, i) => { c.v = c.s; c.b = null; for (let j = 0; j < i; j++) if (C[j].p < c.p && C[j].k < c.k && C[j].v + c.s > c.v) { c.v = C[j].v + c.s; c.b = C[j]; } if (!end || c.v > end.v) end = c; });
  const o = titles.map(() => null); for (; end; end = end.b) o[end.k] = end.p; return o;
}
