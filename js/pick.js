// 線を引いた所の文字を、読み取りずみの行（場所つき）から取り出す。線は文字の端にぴったり合わせる
const half = c => c < '\x7f' ? .55 : 1;
function cells(l) { const a = [...l.t], n = a.map(half), all = n.reduce((x, y) => x + y, 0) || 1, V = l.v ?? l.h > l.w * .7, o = []; let s = 0; a.forEach((c, i) => { const p = s / all, q = n[i] / all; s += n[i]; o.push(V ? { c, a: l.y + l.h * p, z: l.y + l.h * (p + q) } : { c, a: l.x + l.w * p, z: l.x + l.w * (p + q) }); }); return o; }
// 線に入った字を選ぶ。英単語や数字は途中で切れないよう、半分ほど入っていれば丸ごと入れる
function whole(a, K) {
  for (const c of a) { const w = c.z - c.a, q = (c.a + c.z) / 2; c.on = q > K.a - w * .15 && q < K.z + w * .15; }
  for (let i = 0; i < a.length;) { let j = i; while (j < a.length && /[A-Za-z0-9'’]/.test(a[j].c)) j++; if (j - i > 1) { const n = a.slice(i, j), h = n.filter(c => c.on).length; if (h) for (const c of n) c.on = h >= n.length * .4; } i = Math.max(j, i + 1); } return a;
}
const side = l => { const V = l.v ?? l.h > l.w * .7; return V ? { V, m: l.x, M: l.x + l.w, a: l.y, z: l.y + l.h } : { V, m: l.y, M: l.y + l.h, a: l.x, z: l.x + l.w }; };
export function pick(lines, k) {
  if (!lines?.length) return null;
  if (k.o === 'box') { const t = lines.filter(l => l.x + l.w / 2 > k.x && l.x + l.w / 2 < k.x + k.w && l.y + l.h / 2 > k.y && l.y + l.h / 2 < k.y + k.h).map(l => l.t).join(''); return t ? { text: t, k } : null; }
  const V = k.o === 'v', K = V ? { m: k.x, M: k.x + k.w, a: k.y, z: k.y + k.h } : { m: k.y, M: k.y + k.h, a: k.x, z: k.x + k.w }, L = lines.map(l => ({ l, s: side(l) })).filter(({ l, s }) => (s.V === V || [...l.t].length < 2) && Math.min(s.z, K.z) > Math.max(s.a, K.a));
  let b = null, top = 0; for (const x of L) { const s = x.s, ov = Math.min(s.M, K.M) - Math.max(s.m, K.m), g = ov / Math.min(s.M - s.m, K.M - K.m) * Math.min(1, .3 + (Math.min(s.z, K.z) - Math.max(s.a, K.a)) / (K.z - K.a)); if (ov > 0 && g > top) { top = g; b = x; } } if (!b || top < .2) return null;
  const mid = (b.s.m + b.s.M) / 2, th = b.s.M - b.s.m, on = L.filter(({ s }) => Math.abs((s.m + s.M) / 2 - mid) < th * .45).sort((x, y) => x.s.a - y.s.a); let t = '', a = 9, z = -9, m = 9, M = -9;
  for (const { l, s } of on) { let hit = 0; for (const c of whole(cells(l), K)) { if (c.on) { t += c.c; a = Math.min(a, c.a); z = Math.max(z, c.z); hit = 1; } } if (hit) { m = Math.min(m, s.m); M = Math.max(M, s.M); } }
  if (!t.trim()) return null; const e = (M - m) * .06; return { text: t.trim(), k: V ? { ...k, x: m - e, w: M - m + 2 * e, y: a, h: z - a } : { ...k, y: m - e, h: M - m + 2 * e, x: a, w: z - a } };
}
// 同じ行で重なっている線は、1本につなげる。隣の行なら続きの線とみなす
export function touch(a, b) {
  if (a.o !== b.o || a.o === 'box') return 0; const V = a.o === 'v', [m, w, s, l] = V ? ['x', 'w', 'y', 'h'] : ['y', 'h', 'x', 'w'], d = Math.abs(a[m] + a[w] / 2 - b[m] - b[w] / 2), t = Math.max(a[w], b[w]); if (d < t * .45) return Math.min(a[s] + a[l], b[s] + b[l]) > Math.max(a[s], b[s]) - .004 ? 2 : 0; return d < t * 2.6 ? 1 : 0;
}
export const unite = (a, b) => { const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); return { ...a, x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }; };
export const glue = a => a.filter(Boolean).reduce((s, t) => /[a-z]-$/.test(s) && /^[a-z]/.test(t) ? s.slice(0, -1) + t : s + (/[A-Za-z0-9,.;:!?)]$/.test(s) && /^[A-Za-z0-9]/.test(t) ? ' ' : '') + t, '');
