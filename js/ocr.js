// 端末の中の文字認識を呼び出す。無料・電波なしで動く（初めの1回だけデータを受け取る）
import { draw, free } from './pdf.js';
import { join } from './ocr-core.js';
const FILES = ['chars.json', 'ort.wasm', 'det.onnx', 'r30.onnx'];
let w, n = 0, idle, tail = Promise.resolve(); const wait = new Map(); let onDl = null;
export async function has() { try { const c = await caches.open('ocr-model-1'); for (const f of FILES) if (!await c.match(new URL('../ocr/' + f, import.meta.url).href)) return false; return true; } catch { return false; } }
// 読み取りの道具（モデルなど）の大きさと、消すとき
export async function toolSize() { try { if (!await caches.has('ocr-model-1')) return 0; const c = await caches.open('ocr-model-1'); let n = 0; for (const r of await c.matchAll()) n += (await r.blob()).size; return n; } catch { return 0; } }
export async function drop() { clearTimeout(idle); stop('読み取りを止めました'); await caches.delete('ocr-model-1'); }
export const halt = () => { clearTimeout(idle); stop('読み取りを止めました'); };
function stop(msg) { w?.terminate(); w = null; for (const x of wait.values()) x.ng(new Error(msg)); wait.clear(); }
function send(m, tr, tick) {
  clearTimeout(idle);
  if (!w) {
    w = new Worker(new URL('./ocr-worker.js', import.meta.url), { type: 'module' });
    w.onmessage = ({ data: d }) => { if (d.dl != null) return onDl?.(d.dl); const x = wait.get(d.id); if (!x) return; if (d.p != null) return x.tick?.(d.p); wait.delete(d.id); d.err ? x.ng(new Error('文字を読み取れませんでした（' + d.err.slice(0, 80) + '）')) : x.ok(d.lines); if (!wait.size) idle = setTimeout(() => stop('') , 90000); };   // しばらく使わなければメモリを返す
    w.onerror = e => { e.preventDefault?.(); stop('この端末では文字認識を動かせませんでした'); };
  }
  return new Promise((ok, ng) => { const id = ++n; wait.set(id, { ok, ng, tick }); w.postMessage({ id, ...m }, tr); });
}
export const warm = dl => { onDl = dl; return send({ warm: 1 }, []).finally(() => { onDl = null; }); };
// 1ページずつ順番に
export function read(pdf, i, tick) {
  const run = async () => {
    const v = (await pdf.getPage(i + 1)).getViewport({ scale: 1 }), c = await draw(pdf, i, v.width >= v.height ? 2000 : 1300), d = c.getContext('2d').getImageData(0, 0, c.width, c.height), m = { buf: d.data.buffer, w: c.width, h: c.height }; free(c);
    const lines = await send(m, [m.buf], tick); return { lines, text: join(lines) };
  };
  const p = tail.then(run); tail = p.catch(() => {}); return p;
}
