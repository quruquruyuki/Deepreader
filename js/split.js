// 一文ずつ声を作るための道具：文で分ける・前後の無音を切って、決まった間（ま）でつなぐ
export const GAP = { s: .4, p: .8, c: .2 };   // 文と文の間、段落やページの切れ目の間（秒）。まとめて作った声の間に合わせた長さ
const len = s => [...s.replace(/[\s、。，．！？!?「」『』（）()…―・]/g, '')].length;
// chunks と同じ形 {t,i,e,at} で、一文ずつに分ける。短すぎる文は次とまとめ、長すぎる文は「、」で分ける
export function sentences(pages, max = 300) {
  let all = '', at = []; for (const { p, t } of pages) if (t) { at.push([all.length, p]); all += t + (/[。．.！？!?」』）)]$/.test(t) ? '\n' : ''); }
  const o = [], q = []; let i = 0, d = 0;
  for (let k = 0; k < all.length; k++) {
    const c = all[k]; if (/[「『（(]/.test(c)) d++; if (/[」』）)]/.test(c)) d = Math.max(0, d - 1);
    const stop = c === '\n' || /[。！？!?]/.test(c) && (!d || k - i > 120) && !/[。！？!?」』）)]/.test(all[k + 1] ?? '') || /[」』）)]/.test(c) && /[。！？!?]/.test(all[k - 1] ?? '') && !d && /\n/.test(all[k + 1] ?? '');
    if (c === '\n') d = 0; const comma = c === '、' && k - i >= max; if (!(stop || comma) || stop && c !== '\n' && len(all.slice(i, k + 1)) < 6) continue;
    q.push([i, k + 1, c === '\n' ? 'p' : comma ? 'c' : 's']); i = k + 1;
  }
  if (i < all.length) q.push([i, all.length, 's']);
  for (const [a, e, k] of q) { if (!len(all.slice(a, e))) { if (o.length) { o.at(-1).e = e; if (k === 'p') o.at(-1).k = 'p'; } continue; } o.push({ i: a, e, k }); }
  if (o.length) o[0].i = 0;
  for (const x of o) { x.t = all.slice(x.i, x.e).trim(); x.at = at.filter(([n]) => n >= x.i && n < x.e).map(([n, p]) => [(n - x.i) / (x.e - x.i), p]); }
  return o;
}
// WAV（24kHz・16ビット・1本）の前後の無音を切る
export function trim(buf) {
  const a = new Int16Array(buf.slice(44, 44 + (buf.byteLength - 44 & ~1))), F = 240, loud = i => { let s = 0; for (let k = i * F; k < (i + 1) * F; k++) s += a[k] * a[k]; return Math.sqrt(s / F) > 130; }; const n = Math.floor(a.length / F); let x = 0, y = n - 1;
  while (x < n && !loud(x)) x++; while (y > x && !loud(y)) y--; return x >= n ? a : a.subarray(Math.max(0, x - 3) * F, Math.min(n, y + 9) * F);
}
