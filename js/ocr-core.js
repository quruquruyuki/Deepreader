// 端末の中だけで動く文字認識。国立国会図書館「NDLOCR-Lite」（CC BY 4.0）の学習ずみモデルを、ブラウザ用に組み直したもの
const LINE = new Set([1, 2, 3, 4, 5, 16]);
export class Ocr {
  constructor(ort, chars, load) { this.ort = ort; this.chars = chars; this.load = load; this.s = {}; }
  async ses(k) { return this.s[k] ??= await this.ort.InferenceSession.create(await this.load(k), { executionProviders: ['wasm'], graphOptimizationLevel: 'all', enableCpuMemArena: true }); }
  // 行の場所を見つける。im = {data(RGBA), width, height}
  async find(im) {
    const N = 800, { data: d, width: w, height: h } = im, M = Math.max(w, h), t = new Float32Array(3 * N * N), mean = [.485, .456, .406], sd = [.229, .224, .225], k = M / N;
    // 縮めるときは面積で平均する
    const span = n => Array.from({ length: N }, (_, i) => { const a = Math.max(0, (i + .5) * k - Math.max(1, k)), b = (i + .5) * k + Math.max(1, k), c = (i + .5) * k, o = []; let s = 0; for (let q = Math.floor(a); q < b; q++) { const v = Math.max(0, 1 - Math.abs(q + .5 - c) / Math.max(1, k)); if (v > 0) { o.push([q, v]); s += v; } } return o.map(([q, v]) => [q < n ? q : -1, v / s]); });
    const X = span(w), Y = span(h), tmp = new Float32Array(N * h * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < N; x++) { let r = 0, g = 0, b = 0; for (const [q, v] of X[x]) if (q >= 0) { const i = (y * w + q) * 4; r += d[i] * v; g += d[i + 1] * v; b += d[i + 2] * v; } const o = (y * N + x) * 3; tmp[o] = r; tmp[o + 1] = g; tmp[o + 2] = b; }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (let c = 0; c < 3; c++) { let s = 0; for (const [q, v] of Y[y]) if (q >= 0) s += tmp[(q * N + x) * 3 + c] * v; t[c * N * N + y * N + x] = (s / 255 - mean[c]) / sd[c]; }
    const T = this.ort.Tensor, S = await this.ses('det'), o = await S.run({ images: new T('float32', t, [1, 3, N, N]), orig_target_sizes: new T('int64', BigInt64Array.from([800n, 800n]), [1, 2]) });
    const L = o.labels.data, B = o.boxes.data, C = o.scores.data, Q = o.char_count.data, all = [];
    for (let i = 0; i < C.length; i++) if (C[i] > .2) { const x = Math.max(0, B[i * 4] * k | 0), y = Math.max(0, B[i * 4 + 1] * k | 0), r = Math.min(w, B[i * 4 + 2] * k | 0), b = Math.min(h, B[i * 4 + 3] * k | 0); if (r > x && b > y) all.push({ c: Number(L[i]) - 1, s: C[i], n: Number(Q[i]), x, y, w: r - x, h: b - y }); }
    // 重なった枠は、大きいほうだけ残す
    all.sort((a, b) => b.w * b.h - a.w * a.h); const keep = [], line = all.filter(a => LINE.has(a.c));
    for (const a of line.length ? line : all) if (!keep.some(b => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)) > .7 * a.w * a.h)) keep.push(a);
    return keep;
  }
  async one(k, W, im, a) {
    const H = 24, { data: d, width: w } = im, t = new Float32Array(3 * H * W), v = a.h > a.w * .8, sw = v ? a.h : a.w, sh = v ? a.w : a.h;
    const at = (x, y, c) => { x = x < 0 ? 0 : x >= sw ? sw - 1 : x; y = y < 0 ? 0 : y >= sh ? sh - 1 : y; const px = v ? a.x + a.w - 1 - y : a.x + x, py = v ? a.y + x : a.y + y; return d[(py * w + px) * 4 + c]; };
    for (let y = 0; y < H; y++) { const fy = (y + .5) * sh / H - .5, y0 = Math.floor(fy), v1 = fy - y0; for (let x = 0; x < W; x++) { const fx = (x + .5) * sw / W - .5, x0 = Math.floor(fx), u = fx - x0; for (let c = 0; c < 3; c++) t[(2 - c) * H * W + y * W + x] = ((at(x0, y0, c) * (1 - u) + at(x0 + 1, y0, c) * u) * (1 - v1) + (at(x0, y0 + 1, c) * (1 - u) + at(x0 + 1, y0 + 1, c) * u) * v1) / 127.5 - 1; } }
    const S = await this.ses(k), o = (await S.run({ [S.inputNames[0]]: new this.ort.Tensor('float32', t, [1, 3, H, W]) }))[S.outputNames[0]], n = o.dims[2], D = o.data; let s = '';
    for (let i = 0; i < o.dims[1]; i++) { let m = 0, b = -1e9; for (let j = i * n, z = j + n, q = j; q < z; q++) if (D[q] > b) { b = D[q]; m = q - j; } if (!m) break; s += this.chars[m - 1]; }
    return s.replace(/ ?([、。]) ?/g, '$1');
  }
  // 行を、文字と文字のすき間で k 個に切る
  cut(im, a, k) {
    const v = a.h > a.w * .8, n = v ? a.h : a.w, m = v ? a.w : a.h, d = im.data, r = new Float32Array(n + 2), c = [0];
    for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < m; j++) s += 255 - d[((v ? a.y + i : a.y + j) * im.width + (v ? a.x + j : a.x + i)) * 4 + 1]; r[i] = s / m; }
    for (let i = 1; i < k; i++) { const g = n * i / k, w = Math.min(m * 1.1, n / k * .4); let b = g | 0, z = 1e9; for (let q = Math.max(1, Math.floor(g - w)); q < g + w; q++) { const s = r[q - 1] + r[q] + r[q + 1]; if (s < z) { z = s; b = q; } } c.push(b); }
    c.push(n); return c.slice(1).map((e, i) => v ? { ...a, y: a.y + c[i], h: e - c[i] } : { ...a, x: a.x + c[i], w: e - c[i] });
  }
  // 長い行を一度に読むと、途中を飛ばしたり同じ言葉をくり返したりすることがある。19字くらいに切って読むと、ほぼ起きない（試験：6158字で誤り13字）
  async read(im, a) {
    const th = Math.min(a.w, a.h), one = p => this.one('r30', 256, im, p), len = s => [...s].reduce((n, c) => n + (c < '\x7f' ? .55 : 1), 0), k = Math.ceil(Math.max(a.w, a.h) / th / 19); let s = '', en = a.w > a.h * 6;
    for (const p of k < 2 ? [a] : this.cut(im, a, k)) {
      let t = await one(p); en &&= latin(t); const e = Math.max(p.w, p.h) / th, n = len(t);
      if (e > 6 && (n < e * .8 || n > e * 1.7 || /(.{3,})\1\1/.test(t))) { t = ''; for (const q of this.cut(im, p, 2)) t += await one(q); }
      s += t;
    }
    return en && s ? this.words(im, a, one) : s;
  }
  // 英文の行。字が細かくて一度に読める数を超えやすいので、単語の間で短く切って読む
  async words(im, a, one) {
    const n = a.w, m = a.h, d = im.data, r = new Float32Array(n + 1), g = Math.max(3, Math.round(m * .14)); let lo = 1e9, hi = 0;
    const col = new Float32Array(n); for (let i = 0; i < n; i++) { let z = 255; for (let j = Math.round(m * .12); j < m * .88; j++) z = Math.min(z, d[((a.y + j) * im.width + a.x + i) * 4 + 1]); col[i] = z; lo = Math.min(lo, z); hi = Math.max(hi, z); }
    const th = lo + (hi - lo) * .62, gap = []; let s = -1; for (let i = 0; i <= n; i++) { if (i < n && col[i] > th) { if (s < 0) s = i; } else if (s >= 0) { if (i - s >= g && s > 0 && i < n) gap.push({ x: (s + i) >> 1, w: i - s }); s = -1; } }
    const k = Math.max(1, Math.round(n / m / 6)), c = [0]; for (let i = 1; i < k; i++) { const t = n * i / k, near = gap.filter(q => Math.abs(q.x - t) < n / k * .48 && q.x > c.at(-1) + m).sort((x, y) => (Math.abs(x.x - t) - x.w * 2) - (Math.abs(y.x - t) - y.w * 2))[0]; if (near) c.push(near.x); }
    c.push(n); const o = []; for (let i = 1; i < c.length; i++) o.push((await one({ ...a, x: a.x + c[i - 1], w: c[i] - c[i - 1] })).trim()); return o.filter(Boolean).join(' ');
  }
  async page(im, tick) {
    const a = order(await this.find(im)); let i = 0;
    for (const l of a) { l.t = await this.read(im, l); tick?.(++i / a.length); }
    return a.filter(l => l.t.trim()).map(l => ({ x: l.x / im.width, y: l.y / im.height, w: l.w / im.width, h: l.h / im.height, t: l.t, e: l.end ? 1 : 0 }));
  }
}
const latin = t => t.length > 12 && t.replace(/[^A-Za-z]/g, '').length > t.replace(/\s/g, '').length * .7;
// 読む順にならべる。縦書きは段ごとに右から左、横書きは段組ごとに上から下
export function order(a) {
  if (a.length < 2) return a;
  const V = a.reduce((s, l) => s + (l.h > l.w ? l.h : -l.w), 0) > 0;
  // 縦書きに読みかえる：p = 行が進む向き、q = 文字が進む向き
  const b = a.map(l => V ? { l, p: -l.x - l.w, P: -l.x, q: l.y, Q: l.y + l.h } : { l, p: l.y, P: l.y + l.h, q: l.x, Q: l.x + l.w });
  const th = b.map(o => o.P - o.p).sort((x, y) => x - y)[b.length >> 1];
  const cut = (s, x, X, gap) => { s = [...s].sort((m, n) => m[x] - n[x]); const o = [[s[0]]]; let e = s[0][X]; for (const r of s.slice(1)) { if (r[x] >= e - gap) o.push([r]); else o.at(-1).push(r); e = Math.max(e, r[X]); } return o; };
  const go = s => {
    if (s.length < 2) return s;
    const bands = cut(s, 'q', 'Q', -th * .3); if (bands.length > 1) return bands.flatMap(go);
    const rows = cut(s, 'p', 'P', th * .3); if (rows.length < 2) return [...s].sort((m, n) => m.q - n.q);
    const g = []; for (const r of rows) { const c = g.at(-1), u = c && [...c, ...r]; if (c && (r.length > 1 || c.multi) && cut(u, 'q', 'Q', -th * .3).length > 1) { u.multi = 1; g[g.length - 1] = u; } else { const n = [...r]; n.multi = r.length > 1; g.push(n); } }
    return g.flatMap(x => x.length === s.length ? x.sort((m, n) => m.p - n.p) : go(x));
  };
  const o = go(b).map(x => x.l); ends(o, V); return o;
}
// 段落の終わりの行に end をつける。同じ段の中で、行末まで届いていない行が終わり（段組でも正しく見分ける）
export function ends(a, V) {
  const r = a.map(l => V ? { q: l.y, Q: l.y + l.h, p: -l.x - l.w, P: -l.x } : { q: l.x, Q: l.x + l.w, p: l.y, P: l.y + l.h });
  r.forEach((x, i) => {
    const n = r[i + 1], band = r.filter(y => Math.min(x.Q, y.Q) - Math.max(x.q, y.q) > .5 * Math.min(x.Q - x.q, y.Q - y.q)), lo = Math.max(...band.map(y => y.Q)), hi = Math.min(...band.map(y => y.q));
    a[i].end = !n || x.Q < lo - (lo - hi) * .08;
  });
}
export const join = a => a.map(l => l.t + (l.e ? '\n' : /[A-Za-z0-9,.;:!?)-]$/.test(l.t) ? ' ' : '')).join('').replace(/([a-z])- ?(?=[a-z])/g, (m, c, i, s) => s[i + 2] === ' ' ? c : m).replace(/ (?=[^\x00-\x7f])/g, '').trim();
