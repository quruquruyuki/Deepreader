// 音読：音声の「間（無音）」と文章の句読点を突き合わせて、今どこを読んでいるかを割り出す
const small = /[ゃゅょぁぃぅぇぉャュョァィゥェォゎヮ]/, W = c => small.test(c) ? .1 : /[ぁ-んァ-ヶー]/.test(c) ? 1 : /[一-龥々〆]/.test(c) ? 1.85 : /[0-9０-９]/.test(c) ? 2 : /[A-Za-zＡ-Ｚａ-ｚ]/.test(c) ? 1.3 : /[%％&＆＋+＝=]/.test(c) ? 3 : 0;
const half = c => c < '\x7f' ? .55 : 1;
// きれいにした文章の1文字ずつが、ページのどこにあるか。lines = {t,x,y,w,h}（ページに対する割合）
function place(t, lines) {
  const src = []; lines.forEach((l, i) => [...l.t].forEach((c, k) => { if (c.trim()) src.push([c, i, k]); })); const out = new Array(t.length).fill(null); let j = 0; const T = []; for (let i = 0; i < t.length; i++) if (t[i].trim()) T.push(i);
  for (let n = 0; n < T.length; n++) {
    const ok = (q, m) => { for (let k = 0; k < m; k++) if (T[n + k] != null && src[q + k]?.[0] !== t[T[n + k]]) return false; return q < src.length; };
    let q = -1; for (const m of [4, 2, 1]) { for (let k = j; k < Math.min(src.length, j + (m === 1 ? 6 : 400)); k++) if (ok(k, m)) { q = k; break; } if (q >= 0) break; } if (q >= 0) { out[T[n]] = src[q]; j = q + 1; }
  }
  return out;
}
const box = lines => { const c = new Map(), vert = lines.reduce((s, l) => s + ((l.v ?? l.h > l.w * .7) ? l.t.length : -l.t.length), 0) > 0; return (i, k) => { const l = lines[i]; if (!c.has(i)) { const a = [...l.t].map(half), s = [0]; for (const x of a) s.push(s.at(-1) + x); c.set(i, s); } const s = c.get(i), n = s.at(-1) || 1, V = l.v ?? (n <= 1 ? vert : l.h > l.w * .7); return V ? { x: l.x, w: l.w, y: l.y + l.h * s[k] / n, h: l.h * (s[k + 1] - s[k]) / n, V } : { y: l.y, h: l.h, x: l.x + l.w * s[k] / n, w: l.w * (s[k + 1] - s[k]) / n, V }; }; };
// pages = clean() の結果 [{p, t, L}]。句読点ごとの「ひと息」に分ける
export function units(pages) {
  const ch = []; for (const { p, t, L } of pages) if (t) { const at = L?.length ? place(t, L) : [], bx = L?.length ? box(L) : null; for (let i = 0; i < t.length; i++) ch.push([t[i], p, at[i] ? { i: at[i][1], r: bx(at[i][1], at[i][2]) } : null]); if (/[。．.！？!?」』）)]$/.test(t)) ch.push(['\n', p, null]); }
  const o = []; let a = 0, sent = 0; const push = (z, k) => { const s = ch.slice(a, z), w = s.reduce((n, c) => n + W(c[0]), 0); if (w || !o.length) o.push({ s: s.map(c => c[0]).join(''), w: Math.max(w, .3), k, sent, c: s, a }); else if (o.length) { o.at(-1).k = Math.max(o.at(-1).k, k); o.at(-1).c.push(...s); } if (k > 1) sent++; a = z; };
  for (let i = 0; i < ch.length; i++) { const c = ch[i][0], k = /[。．！？!?\n]/.test(c) ? 2 : /[、，,：:；;…―]/.test(c) ? 1 : 0; if (!k) continue; let z = i + 1, m = k; while (z < ch.length && /[」』）)】〉》！？!?。\n]/.test(ch[z][0])) { if (/[。！？!?\n]/.test(ch[z][0])) m = 2; z++; } push(z, m); i = z - 1; }
  if (a < ch.length) push(ch.length, 2);
  for (const u of o) { // 行ごとの四角
    const by = []; let w = 0; u.pp = [];
    for (const c of u.c) {
      u.pp.push([w, c[1]]); w += W(c[0]); if (!c[2]) continue; const r = c[2].r, q = by.at(-1), X = r.x + r.w, Y = r.y + r.h;
      const same = q && q.p === c[1] && (q.V ? Math.abs((q.x + q.X) / 2 - r.x - r.w / 2) < (q.X - q.x) * .5 && r.y > q.y - .01 && r.y < q.Y + r.h * 1.6 : Math.abs((q.y + q.Y) / 2 - r.y - r.h / 2) < (q.Y - q.y) * .5 && r.x > q.x - .01 && r.x < q.X + r.w * 1.6);
      if (same) { q.x = Math.min(q.x, r.x); q.y = Math.min(q.y, r.y); q.X = Math.max(q.X, X); q.Y = Math.max(q.Y, Y); } else by.push({ p: c[1], x: r.x, y: r.y, X, Y, V: r.V });
    }
    u.r = by.map(q => { const e = q.V ? (q.X - q.x) * .08 : (q.Y - q.y) * .08; return q.V ? { p: q.p, x: q.x - e, w: q.X - q.x + 2 * e, y: q.y, h: q.Y - q.y } : { p: q.p, x: q.x, w: q.X - q.x, y: q.y - e, h: q.Y - q.y + 2 * e }; }); delete u.c;
  }
  return o;
}
// 音の大きさ（10ミリ秒ごと）から、無音の区間と「声が出ている時間」の積み上げを作る
export function quiet(rms) {
  const s = Float32Array.from(rms).sort(), thr = Math.max(s[Math.floor(s.length * .08)] * 2.5, s[Math.floor(s.length * .9)] * .07), o = [], v = new Float32Array(rms.length + 1); let a = -1;
  for (let i = 0; i <= rms.length; i++) { const q = i < rms.length && rms[i] < thr; if (q && a < 0) a = i; if (!q && a >= 0) { if (i - a >= 8) o.push([a / 100, i / 100]); a = -1; } }
  let j = 0; for (let i = 0; i < rms.length; i++) { while (j < o.length && o[j][1] * 100 <= i) j++; v[i + 1] = v[i] + (j < o.length && i >= o[j][0] * 100 ? 0 : .01); }
  return { gaps: o, voiced: v };
}
// ひと息ごとの始まりと終わりの時刻
export function align(us, { gaps, voiced }) {
  const N = us.length, at = t => voiced[Math.min(voiced.length - 1, Math.max(0, Math.round(t * 100)))], all = at(1e9), cw = [0]; for (const u of us) cw.push(cw.at(-1) + u.w); const R = all / cw[N], G = gaps.map(g => ({ s: g[0], e: g[1], v: at(g[0]), d: g[1] - g[0] })).filter(g => g.v > .15 && g.v < all - .1);
  // 句読点の間はふつう0.25秒より長い。短い途切れを句読点とみなす・はっきりした間を飛ばす、のどちらにも重みをつけて取り違えを防ぐ
  const K = [6, 8, .18], miss = [0]; for (const g of G) miss.push(miss.at(-1) + Math.min(3, Math.max(0, g.d - K[2]) * K[0] * 2)); const lost = (q, j) => miss[j] - miss[q + 1];
  // 声だけの時間で比べる（間の長さに左右されない）。us[i] の終わりが、どの無音に当たるか
  const best = [new Map([[-1, { c: 0, i: -1, j: null }]])], V = j => j < 0 ? 0 : G[j].v;
  for (let n = 1; n < N; n++) {
    const m = new Map(), E = cw[n] * R, span = 8 + E * .06; let lo = G.findIndex(g => g.v > E - span); if (lo < 0) lo = G.length;
    for (let j = lo; j < G.length && G[j].v < E + span; j++) { let b = null; const g = G[j], k = us[n - 1].k, own = k > 1 ? Math.max(0, .32 - g.d) * 5 : Math.max(0, .24 - g.d) * K[1];
      let skip = 0; for (let b0 = n - 1; b0 >= 0 && b0 >= n - 6; b0--) { if (b0 < n - 1) skip += us[b0].k > 1 ? 3.2 : .7; const M = best[b0]; if (M) for (const [q, x] of M) { if (q >= j) continue; const ex = (cw[n] - cw[b0]) * R, df = G[j].v - V(q) - ex; if (Math.abs(df) > 2.5 + ex * .6) continue; const c = x.c + df * df / (.03 + .05 * ex) + own + skip + lost(q, j); if (!b || c < b.c) b = { c, i: b0, j: q }; } }
      if (b) m.set(j, b); }
    best.push(m);
  }
  // 最後まで一番うまくつながる道をたどる
  let end = null; for (let b0 = N - 1, skip = 0; b0 >= 0 && b0 >= N - 8; b0--) { for (const [q, x] of best[b0] ?? []) { const ex = (cw[N] - cw[b0]) * R, df = all - V(q) - ex, c = x.c + df * df / (.03 + .05 * ex) + skip + lost(q, G.length); if (!end || c < end.c) end = { c, i: b0, j: q }; } skip += 2; }
  const hit = new Map(); for (let p = end; p && p.i > 0;) { hit.set(p.i, p.j); p = best[p.i].get(p.j); }
  const time = v => { let a = 0, b = voiced.length - 1; while (a < b) { const m = (a + b) >> 1; voiced[m] < v ? a = m + 1 : b = m; } return a / 100; }, ks = [[0, 0], ...[...hit].sort((a, b) => a[0] - b[0]).map(([n, j]) => [n, G[j].v, G[j]]), [N, all]], S = new Array(N), Z = new Array(N);
  for (let q = 0; q < ks.length - 1; q++) { const [n0, v0, g0] = ks[q], [n1, v1, g1] = ks[q + 1]; for (let n = n0; n < n1; n++) { const f = w => v0 + (v1 - v0) * (w - cw[n0]) / Math.max(1e-6, cw[n1] - cw[n0]); S[n] = n === n0 ? g0?.e ?? 0 : time(f(cw[n])); Z[n] = n === n1 - 1 ? g1?.s ?? voiced.length / 100 : time(f(cw[n + 1])); } }
  return { S, Z, hit: hit.size, of: N - 1 };
}
// 音声は、短く分けて作った声を、0.3秒の「完全な無音」でつないである。そのつなぎ目の時刻を割り出す（声の中の間には、かすかな音が残るので見分けられる）
// cs = 分けたときの [{i,e,at:[[f,ページ]]}]、marks = [[ページ,秒]]（つなぎ目＋f×長さ で作ってあるので、答え合わせに使える）。返すのは各部分の始まりの秒。分からなければ null
export function joins(rms, cs, marks, us) {
  const N = cs.length, T = rms.length / 100, Z = [{ s: -.3, e: 0 }]; if (N < 2) return N ? [0] : null; let a = -1;
  for (let i = 0; i <= rms.length; i++) { const z = i < rms.length && rms[i] < 4e-5; if (z && a < 0) a = i; if (!z && a >= 0) { if (i - a >= 20 && i / 100 < T - .5) Z.push({ s: a / 100, e: i / 100 }); a = -1; } }
  Z[1]?.s < .05 && Z.splice(1, 1); if (Z.length < N) return null; Z.push({ s: T - .3, e: T });
  const w = cs.map(c => us.reduce((n, u) => n + (u.a >= c.i && u.a < c.e ? u.w : 0), 0)), W = w.reduce((n, x) => n + x, 0), sp = T / W, seen = new Set(), P = cs.map(c => c.at.filter(([, p]) => !seen.has(p) && seen.add(p)).map(([f, p]) => [f, marks.find(m => m[0] === p)?.[1]]).filter(x => x[1] != null));
  const cost = (n, x, y) => { const X0 = Math.min(x.s + .3, x.e), D = y.s - x.e; if (D < .3) return 1e9; let c = ((D - w[n] * sp) / (1 + w[n] * sp * .35)) ** 2; for (const [f, t] of P[n]) { const lo = X0 + f * (D + .02), hi = x.e + f * (D + .3), d = t < lo ? lo - t : t > hi ? t - hi : 0; c += Math.min(60, (d / .25) ** 2); } return c; };
  let B = new Map([[0, { c: 0, p: null, j: 0 }]]); for (let n = 0; n < N; n++) { const M = new Map(); for (const [j, b] of B) for (let k = j + 1; k < Z.length; k++) { if (n === N - 1 ? k !== Z.length - 1 : k > Z.length - (N - n)) continue; const c = b.c + cost(n, Z[j], Z[k]), o = M.get(k); if (!o || c < o.c) M.set(k, { c, p: b, j: k }); } B = M; }
  let b = B.get(Z.length - 1); if (!b || b.c > N * 8) return null; const o = []; for (b = b.p; b; b = b.p) o.unshift(Z[b.j].e); return o;
}
// つなぎ目が分からないとき：ページの始まりの時刻（marks）に合わせて文字の重さを直してから、全体を合わせる。速さのばらつきで先へずれていくのを防ぐ
export function alignMarks(us, q, marks) {
  const V = t => q.voiced[Math.max(0, Math.min(q.voiced.length - 1, Math.round(t * 100)))], P = []; let c = 0;
  for (const u of us) { for (const [w, p] of u.pp) { const m = marks.find(x => x[0] === p); if (m && !P.some(x => x.p === p)) P.push({ p, w: c + w, v: V(m[1]) }); } c += u.w; }
  const A = [{ w: 0, v: 0 }]; for (const x of P) { const y = A.at(-1); if (x.w - y.w > 15 && x.v - y.v > 3) A.push(x); } if (A.length > 1 && c - A.at(-1).w < 15) A.pop(); A.push({ w: c, v: q.voiced.at(-1) });
  const f = w => { let i = 1; while (i < A.length - 1 && A[i].w < w) i++; const a = A[i - 1], b = A[i]; return a.v + (b.v - a.v) * (w - a.w) / Math.max(.01, b.w - a.w); }; c = 0;
  return align(us.map(u => { const a = f(c); c += u.w; return { ...u, w: Math.max(.05, f(c) - a) }; }), q);
}
// つなぎ目ごとに区切って合わせる。区切りの中だけで比べるので、ずれが先へ広がらない
export function alignBy(us, rms, cs, cut) {
  const S = new Array(us.length), E = new Array(us.length); let hit = 0;
  cs.forEach((c, n) => { const ix = us.map((u, i) => i).filter(i => us[i].a >= c.i && us[i].a < c.e || n === 0 && us[i].a < c.i); if (!ix.length) return; const a = Math.round(cut[n] * 100), z = n + 1 < cut.length ? Math.round(cut[n + 1] * 100) : rms.length, r = align(ix.map(i => us[i]), quiet(rms.slice(a, z))); hit += r.hit; ix.forEach((i, k) => { S[i] = r.S[k] + a / 100; E[i] = r.Z[k] + a / 100; }); });
  for (let i = 0; i < us.length; i++) { S[i] ??= i ? E[i - 1] : 0; E[i] ??= S[i]; } return { S, Z: E, hit, of: us.length - 1, cut };
}
// MP3をほどいて、音の大きさにする
export async function level(buf) {
  let b, err; for (const r of [8000, 24000, 44100]) { try { const C = new (self.OfflineAudioContext ?? self.webkitOfflineAudioContext)(1, 1, r); b = await C.decodeAudioData(buf.slice(0)); break; } catch (e) { err = e; } } if (!b) throw err;
  const d = b.getChannelData(0), n = b.sampleRate / 100, o = new Float32Array(Math.floor(d.length / n)); for (let i = 0; i < o.length; i++) { let s = 0; const a = Math.floor(i * n), z = Math.floor((i + 1) * n); for (let k = a; k < z; k++) s += d[k] * d[k]; o[i] = Math.sqrt(s / (z - a)); } return o;
}
