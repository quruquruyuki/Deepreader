// 文字認識を画面とは別に動かす。読む動きを止めないため
import * as ort from '../vendor/ort/ort.wasm.bundle.min.mjs';
import { Ocr } from './ocr-core.js';
const CACHE = 'ocr-model-1', url = f => new URL('../ocr/' + f, import.meta.url).href;
const FILES = ['chars.json', 'ort.wasm', 'det.onnx', 'r30.onnx'];
async function fetchAll() {
  const c = await caches.open(CACHE), miss = []; for (const f of FILES) if (!await c.match(url(f))) miss.push(f);
  let got = 0; const all = 54.8e6;
  for (const f of miss) {
    const r = await fetch(url(f)); if (!r.ok) throw new Error('文字認識のデータを受け取れませんでした（' + r.status + '）');
    const parts = [], rd = r.body.getReader(); for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; postMessage({ dl: Math.min(.99, got / all) }); }
    await c.put(url(f), new Response(new Blob(parts), { headers: { 'content-type': 'application/octet-stream' } }));
  }
  return c;
}
let boot; const start = () => boot ??= (async () => {
  const c = await fetchAll(), buf = async f => new Uint8Array(await (await c.match(url(f))).arrayBuffer());
  ort.env.wasm.numThreads = 1; ort.env.wasm.wasmBinary = await buf('ort.wasm'); ort.env.logLevel = 'error';
  return new Ocr(ort, JSON.parse(new TextDecoder().decode(await buf('chars.json'))), k => buf(k + '.onnx'));
})().catch(e => { boot = null; throw e; });
onmessage = async ({ data: q }) => {
  try { const o = await start(); if (q.warm) return postMessage({ id: q.id, ok: true }); const lines = await o.page({ data: new Uint8ClampedArray(q.buf), width: q.w, height: q.h }, p => postMessage({ id: q.id, p })); postMessage({ id: q.id, ok: true, lines }); }
  catch (e) { postMessage({ id: q.id, err: String(e?.message ?? e) }); }
};
