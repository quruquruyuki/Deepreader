// WAV（24kHz・モノラル）をつなげて、1本の小さなMP3にする
import * as L from '../vendor/lame/lamejs.js';
const M = L.Mp3Encoder ?? L.default?.Mp3Encoder; let enc, out;
const feed = a => { for (let i = 0; i < a.length; i += 1152) { const b = enc.encodeBuffer(a.subarray(i, i + 1152)); if (b.length) out.push(new Uint8Array(b)); } };
onmessage = ({ data: q }) => {
  try {
    if (q.start) { enc = new M(1, 24000, 48); out = []; }
    if (q.wav) { const n = Math.floor((q.wav.byteLength - 44) / 2); feed(new Int16Array(q.wav, 44, n)); feed(new Int16Array(24000 * .3)); }
    if (q.pcm) { feed(q.pcm); feed(new Int16Array(Math.round(24000 * q.gap))); }
    if (q.end) { const b = enc.flush(); if (b.length) out.push(new Uint8Array(b)); const n = out.reduce((s, x) => s + x.length, 0), r = new Uint8Array(n); let p = 0; for (const x of out) { r.set(x, p); p += x.length; } out = []; return postMessage({ mp3: r.buffer }, [r.buffer]); }
    postMessage({ ok: 1 });
  } catch (e) { postMessage({ err: String(e?.message ?? e) }); }
};
