// ── MP3をつなぐ ──
const BR = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0], BR1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0], SR: Record<number, number[]> = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
export function frames(b: Uint8Array) {
  const o: Uint8Array[] = []; let i = 0, sec = 0, info = "", kinds = new Set<number>();
  if (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) i = 10 + ((b[6] & 127) << 21 | (b[7] & 127) << 14 | (b[8] & 127) << 7 | (b[9] & 127));
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) { i++; continue; }
    const ver = b[i + 1] >> 3 & 3, lay = b[i + 1] >> 1 & 3, br = (ver === 3 ? BR1 : BR)[b[i + 2] >> 4], sr = SR[ver]?.[b[i + 2] >> 2 & 3]; if (lay !== 1 || !br || !sr) { i++; continue; }
    const n = ver === 3 ? 1152 : 576, len = Math.floor(n / 8 * br * 1000 / sr) + (b[i + 2] >> 1 & 1); if (i + len > b.length) break;
    const f = b.subarray(i, i + len), mono = (b[i + 3] >> 6) === 3, side = ver === 3 ? (mono ? 17 : 32) : (mono ? 9 : 17), tag = String.fromCharCode(...f.subarray(4 + side, 8 + side));
    if (tag !== "Xing" && tag !== "Info") { o.push(f); sec += n / sr; kinds.add(br); info ||= `mpeg${ver === 3 ? 1 : 2} ${sr}Hz ${mono ? "mono" : "stereo"}`; } i += len;
  }
  return { o, sec, info: info + " " + [...kinds].join("/") + "kbps" };
}
// 無音のコマ：頭の4バイトだけ残して、あとは0
export const quiet = (f: Uint8Array, n: number) => { const z = new Uint8Array(f.length); z.set(f.subarray(0, 4)); z[1] |= 1; return Array(n).fill(z) as Uint8Array[]; };
// コマの中の数字（big_values・global_gain）で、そのコマの音の大きさをみる。音がなければ0
const gain = (f: Uint8Array) => { if ((f[1] >> 3 & 3) === 3 || f[3] >> 6 !== 3) return 255; const p = 4 + (f[1] & 1 ? 0 : 2), bit = (o: number, n: number) => { let x = 0; for (let i = o; i < o + n; i++) x = x << 1 | (f[p + (i >> 3)] >> (7 - (i & 7)) & 1); return x; }; return bit(9, 12) && bit(21, 9) ? bit(30, 8) : 0; };
// 声の前後の無音を切って、長さをそろえる。頭に残す3コマは、次のコマが使う中身だけ残して無音にする
export function trim(o: Uint8Array[]) {
  const g = o.map(gain), top = [...g].sort((a, b) => a - b)[Math.floor(g.length * .8)]; let i = 0, z = o.length - 1; while (i < z && g[i] < top - 30) i++; while (z > i && g[z] < top - 35) z--;
  const a = Math.max(0, i - 3); return o.slice(a, Math.min(o.length, z + 5)).map((f, k) => { if (!a || k >= i - a) return f; const x = f.slice(), p = 4 + (x[1] & 1 ? 0 : 2); x.fill(0, p, p + 9); return x; });
}
export const join = (a: Uint8Array[]) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
