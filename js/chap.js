// 目次にページ番号がない本（電子書籍を画像にした本など）で、章の始まるページを、読み取った文字から見つける
const nz = s => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[\s\-_―—–ー~〜!?！？「」『』()【】\[\]〔〕〈〉《》"'“”‘’〝〟・:.,、。…／\/|]/g, '');
const HEAD = /^(?:第?[0-9一二三四五六七八九十百]+[章部講話編節]|part[0-9]+|chapter[0-9]+|[序終]章)/;
// 「第1章」のいろいろな書き方（第一章・1章・chapter1 など）
const KJ = n => n < 10 ? '〇一二三四五六七八九'[n] : (n < 20 ? '' : '〇一二三四五六七八九'[Math.floor(n / 10)]) + '十' + (n % 10 ? '〇一二三四五六七八九'[n % 10] : '');
const num = s => { if (/^[0-9]+$/.test(s)) return +s; for (let i = 1; i < 100; i++) if (KJ(i) === s) return i; return 0; };
function heads(h) { const m = h.match(/([0-9一二三四五六七八九十]+)([章部講話編節]?)$|^([0-9]+)/), n = m && num(m[1] ?? m[3]); if (!n || n > 99) return h ? [h] : []; const u = m[2]; return u ? [`第${n}${u}`, `第${KJ(n)}${u}`, ...(u === '章' ? [`chapter${n}`] : [])] : [h]; }
const has = (t, H) => H.some(h => { const i = t.indexOf(h); return i >= 0 && !(/[0-9]$/.test(h) && /[0-9]/.test(t[i + h.length] ?? '')); });
// text の中で t にいちばん近い所。読み間違いを少し許す。{ i:場所, e:違いの数 }
function near(text, t, max) {
  const n = t.length, x = text.indexOf(t); if (x >= 0) return { i: x, e: 0 }; if (!max) return null;
  let a = Array.from({ length: n + 1 }, (_, j) => j), best = null; for (let i = 1; i <= text.length; i++) { const b = [0]; for (let j = 1; j <= n; j++) b[j] = Math.min(a[j - 1] + (text[i - 1] === t[j - 1] ? 0 : 1), a[j] + 1, b[j - 1] + 1); a = b; if (a[n] <= max && (!best || a[n] < best.e)) best = { i: Math.max(0, i - n), e: a[n] }; } return best;
}
// どのページにも入っている柱（書名など）は、章を探すじゃまになるので取り除く
function strip(P) {
  for (const tail of [false, true]) {
    const cut = (t, n) => tail ? t.slice(-n) : t.slice(0, n), A = P.filter(q => q.t.length > 12); if (A.length < 8) return; let best = '';
    for (let n = 6; n <= 60; n++) { const c = new Map(); for (const q of A) if (q.t.length >= n) { const k = cut(q.t, n); c.set(k, (c.get(k) || 0) + 1); } const [k, v] = [...c].sort((a, b) => b[1] - a[1])[0] ?? ['', 0]; if (v < A.length * .3) break; best = k; }
    if (best) for (const q of P) { const w = cut(q.t, best.length + 3), m = near(w, best, Math.max(1, Math.floor(best.length * .2))); if (m) q.t = tail ? q.t.slice(0, -best.length) : q.t.slice(m.i + best.length); }
  }
}
// titles：章の名前、pages：Map(ページ → 文字)、skip：目次のページ（0から）。返すのは章ごとのページか null
export function chapters(titles, pages, skip = []) {
  const T = titles.map(t => { const f = nz(t), h = f.match(HEAD)?.[0] ?? '', c = f.slice(h.length); return { f, h, c, H: heads(h) }; }), P = [...pages.keys()].sort((a, b) => a - b).map(p => ({ p, t: nz(pages.get(p)) })), no = new Set(skip), end0 = skip.length ? Math.max(...skip) : -1;
  strip(P);
  // 目次の最後とされたページが、実は第1章の扉のことがある
  const lastT = P.find(q => q.p === end0); if (lastT && lastT.t && lastT.t.length < 45 && T.filter(t => (t.c.length > 2 && lastT.t.includes(t.c)) || has(lastT.t, t.H)).length === 1) no.delete(end0);
  // 章の名前がいくつも並ぶページは、目次かまとめなので使わない
  const many = Math.min(3, Math.max(2, T.length)); for (const q of P) { let n = 0; for (const t of T) { const k = t.c.length > 3 ? t.c : t.f; if (k.length > 2 && q.t.includes(k)) n++; } if (n >= many) no.add(q.p); }
  const C = []; T.forEach((t, k) => { for (const q of P) {
    if (no.has(q.p) || !q.t) continue; const top = q.t.slice(0, 90 + t.f.length), short = q.t.length < 160; let s = 0;
    const m = near(top, t.f, t.f.length < 7 ? 0 : Math.floor(t.f.length * .2)); if (m && (t.f.length > 6 || m.i <= 14 || short)) s = 2 - m.e / t.f.length - Math.min(m.i, 90) / 120;
    if (!s && t.h && t.c.length > 2) { const c = near(top, t.c, t.c.length < 7 ? 0 : Math.floor(t.c.length * .2)); if (c && (short || (c.i <= 24 && (t.c.length > 6 || q.t.includes(t.h))))) s = 1.5 - c.e / t.c.length - Math.min(c.i, 90) / 120; }
    // 扉のように字の少ないページ：章の番号と、名前の一部が合えばよい。番号だけでも候補にする
    if (!s && t.H.length && short && has(q.t, t.H)) { const c = t.c.length > 3 ? near(q.t, t.c, Math.max(1, Math.floor(t.c.length * .34))) : null; s = c ? 1.3 - c.e / t.c.length : q.t.length < 60 ? .8 : 0; }
    if (!s && q.t.length < 45 && t.c.length > 4 && near(q.t, t.c, 1)) s = 1;
    if (s > .5) C.push({ k, p: q.p, s: s + (short ? .6 : 0) - q.p * 1e-4 });
  } });
  // 章の順とページの順が合う組み合わせのうち、いちばん確からしいもの
  C.sort((a, b) => a.p - b.p || b.k - a.k); let end = null; C.forEach((c, i) => { c.v = c.s; c.b = null; for (let j = 0; j < i; j++) if (C[j].p < c.p && C[j].k < c.k && C[j].v + c.s > c.v) { c.v = C[j].v + c.s; c.b = C[j]; } if (!end || c.v > end.v) end = c; });
  const o = titles.map(() => null); for (; end; end = end.b) o[end.k] = end.p;
  // 目次のすぐ後の章は、扉の字が読めなくても、目次の次のページから始まるとみなす
  if (end0 >= 0) { const k = o.findIndex((p, i) => p == null && i > 0 && o[i - 1] != null && o[i - 1] < end0) , j = k >= 0 ? k : o[0] == null && T[0].h ? 0 : -1, nx = o.slice(j + 1).find(p => p != null) ?? Infinity; if (j >= 0 && [1, 2, 3, 4].every(d => pages.has(end0 + d)) && end0 + 1 < nx) o[j] = end0 + 1; }
  return o;
}
