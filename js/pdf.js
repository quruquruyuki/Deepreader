// PDFを開く・ページを描く・余白を見つける
import { fileReader } from './store.js';
import { hush } from './calm.js';
let lib;
const u = p => new URL('../vendor/pdfjs/' + p, import.meta.url).href;
async function pdfjs() {
  if (!lib) { lib = await import('../vendor/pdfjs/pdf.min.mjs'); lib.GlobalWorkerOptions.workerSrc = u('pdf.worker.min.mjs'); }
  return lib;
}
export const warm = () => { pdfjs().catch(() => {}); };   // 本を開く前に、PDFの部品を読んでおく
export async function openPdf(id, size) {
  const L = await pdfjs(), read = fileReader(id, size);
  const range = new L.PDFDataRangeTransport(size, null);
  let fail; const failed = new Promise((_, ng) => { fail = ng; });
  range.requestDataRange = (b, e) => read(b, e).then(d => range.onDataRange(b, d), fail);
  const task = L.getDocument({ range, disableAutoFetch: true, disableStream: true, rangeChunkSize: 262144, cMapUrl: u('cmaps/'), cMapPacked: true, standardFontDataUrl: u('standard_fonts/'), isEvalSupported: false });
  try { return await Promise.race([task.promise, failed]); }
  catch (e) {
    task.destroy().catch(() => {});
    throw e?.name === 'PasswordException' ? new Error('パスワードつきのPDFは開けません') : e?.name === 'InvalidPDFException' ? new Error('PDFが壊れているようです') : e;
  }
}
// crop: {l,t,r,b}（0〜1）。widthは切り抜いたあとの横幅px
export async function draw(pdf, i, width, crop, maxPx = 6e6) {
  const page = await pdf.getPage(i + 1), v1 = page.getViewport({ scale: 1 }), c = crop ?? { l: 0, t: 0, r: 1, b: 1 };
  const cw = v1.width * (c.r - c.l), ch = v1.height * (c.b - c.t);
  let s = width / cw; const px = cw * ch * s * s; if (px > maxPx) s *= Math.sqrt(maxPx / px);
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(cw * s)); cv.height = Math.max(1, Math.round(ch * s));
  const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
  await page.render({ canvasContext: g, viewport: page.getViewport({ scale: s, offsetX: -v1.width * c.l * s, offsetY: -v1.height * c.t * s }) }).promise;
  page.cleanup();
  return cv;
}
export const free = cv => { if (cv) cv.width = cv.height = 0; };
// AIに見せる画像。見開きで取り込んだ横長のページは、字がつぶれないように大きめにする
export async function look(pdf, i) { const v = (await pdf.getPage(i + 1)).getViewport({ scale: 1 }); return (await jpeg(pdf, i, v.width > v.height ? 1400 : 900, .6)).split(',')[1]; }
// 画像への変換は、画面の側でやると1枚ごとに画面が止まるので、ワーカーに任せる。使えない端末では toBlob
let jw, jn = 0; const jq = new Map();
async function encode(c, q) {
  if (jw !== null && globalThis.OffscreenCanvas && globalThis.createImageBitmap) try {
    if (!jw) { jw = new Worker(new URL('./jpg-worker.js', import.meta.url)); jw.onmessage = ({ data: d }) => { const x = jq.get(d.id); jq.delete(d.id); d.err ? x?.ng(new Error(d.err)) : x?.ok(d.url); }; jw.onerror = () => { jw = null; for (const x of jq.values()) x.ng(new Error('worker')); jq.clear(); }; }
    const bmp = await createImageBitmap(c), id = ++jn; return await new Promise((ok, ng) => { jq.set(id, { ok, ng }); jw.postMessage({ id, bmp, q }, [bmp]); });
  } catch (e) { console.warn('jpeg', e); jw = null; }
  const b = await new Promise(o => c.toBlob(o, 'image/jpeg', q)); if (!b) throw new Error('ページを画像にできませんでした');
  return new Promise((ok, ng) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ng(r.error); r.readAsDataURL(b); });
}
export async function jpeg(pdf, i, width, q = 0.75) { await hush(); const c = await draw(pdf, i, width); try { await hush(); return await encode(c, q); } finally { free(c); } }

// 文字のある範囲を何ページか調べて、共通の余白を決める
export async function findCrop(pdf) {
  const n = pdf.numPages, box = { l: 1, t: 1, r: 0, b: 0 }; let hit = 0;
  for (const f of [.2, .3, .41, .5, .61, .7, .8]) {
    const i = Math.min(n - 1, Math.round(n * f)); if (i < 1) continue;
    await hush(); const c = await draw(pdf, i, 320), w = c.width, h = c.height, d = c.getContext('2d').getImageData(0, 0, w, h).data; free(c);
    const X = new Uint16Array(w), Y = new Uint16Array(h); let dark = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = (y * w + x) * 4; if (d[k] * .3 + d[k + 1] * .59 + d[k + 2] * .11 < 150) { X[x]++; Y[y]++; dark++; } }
    if (dark < w * h * .004) continue;                       // ほぼ白紙のページは使わない
    const a = (A, m) => { let s = Math.floor(A.length * .012), e = A.length - 1 - s; while (s < e && A[s] < m) s++; while (e > s && A[e] < m) e--; return [s / A.length, (e + 1) / A.length]; };
    const [l, r] = a(X, 2), [t, b] = a(Y, 2); hit++;
    box.l = Math.min(box.l, l); box.r = Math.max(box.r, r); box.t = Math.min(box.t, t); box.b = Math.max(box.b, b);
  }
  if (!hit) return null;
  const m = .015, o = { l: Math.min(.25, Math.max(0, box.l - m)), t: Math.min(.25, Math.max(0, box.t - m)), r: Math.max(.75, Math.min(1, box.r + m)), b: Math.max(.75, Math.min(1, box.b + m)) };
  return (o.r - o.l) * (o.b - o.t) > .95 ? null : o;
}

// 縦書きか横書きか。行と行のあいだの白い帯が、縦に通っているか横に通っているかで見分ける。1 = 縦、-1 = 横、0 = 分からない
export function inkDir(d, w, h) {
  const N = 5, K = new Uint8Array(w * h), H = new Uint32Array(256); for (let i = 0; i < K.length; i++) { const v = (d[i * 4] * 77 + d[i * 4 + 1] * 150 + d[i * 4 + 2] * 29) >> 8; K[i] = v; H[v]++; }
  let paper = 255, n = 0; while (paper > 0 && (n += H[paper]) < K.length * .4) paper--; const cut = Math.min(paper * .72, 190); let V = 0, Y = 0;
  for (let ty = 0; ty < N; ty++) for (let tx = 0; tx < N; tx++) {
    const x0 = Math.round(w * (.1 + .8 * tx / N)), x1 = Math.round(w * (.1 + .8 * (tx + 1) / N)), y0 = Math.round(h * (.1 + .8 * ty / N)), y1 = Math.round(h * (.1 + .8 * (ty + 1) / N)), c = new Uint16Array(x1 - x0), r = new Uint16Array(y1 - y0); let ink = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (K[y * w + x] < cut) { c[x - x0]++; r[y - y0]++; ink++; }
    const all = (x1 - x0) * (y1 - y0); if (ink < all * .03 || ink > all * .4) continue;      // 白い所と、写真や塗りつぶしは見ない
    const gap = (a, m) => a.reduce((s, v) => s + (v <= m * .015 ? 1 : 0), 0) / a.length, gc = gap(c, y1 - y0), gr = gap(r, x1 - x0); if (Math.abs(gc - gr) > .08) gc > gr ? V++ : Y++;
  }
  return V + Y < 3 ? 0 : V > Y * 2 ? 1 : Y > V * 2 ? -1 : 0;
}
// 本ぜんたいの向き。縦書き true、横書き false、分からない null
export async function findDir(pdf) {
  const n = pdf.numPages; let s = 0, seen = new Set();
  for (const f of [.3, .5, .7, .2, .41, .61, .8, .9]) {
    const i = Math.min(n - 1, Math.round(n * f)); if (i < 1 || seen.has(i)) continue; seen.add(i); let q = 0; await hush();
    const b = await textBoxes(pdf, i).catch(() => []), c = b.reduce((a, x) => a + [...x.t].length, 0);
    if (c > 60) { const v = b.reduce((a, x) => a + (x.v ? [...x.t].length : 0), 0); q = v > c * .6 ? 1 : v < c * .4 ? -1 : 0; }
    else { const cv = await draw(pdf, i, 700), d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; q = inkDir(d, cv.width, cv.height); free(cv); }
    s += q; if (Math.abs(s) >= 3) break;
  }
  return Math.abs(s) >= 2 || (seen.size < 3 && s) ? s > 0 : null;
}

// 輪郭をくっきりさせる
export function sharpen(cv) {
  const w = cv.width, h = cv.height, g = cv.getContext('2d'), im = g.getImageData(0, 0, w, h), d = im.data, L = new Uint8Array(w * h);
  for (let i = 0, j = 0; j < L.length; i += 4, j++) L[j] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
  for (let y = 1; y < h - 1; y++) for (let x = 1, j = y * w + 1; x < w - 1; x++, j++) { const e = (4 * L[j] - L[j - 1] - L[j + 1] - L[j - w] - L[j + w]) * .55; if (e > 2 || e < -2) { const i = j * 4; d[i] += e; d[i + 1] += e; d[i + 2] += e; } }
  g.putImageData(im, 0, 0); return cv;
}
// PDFに入っている文字（自炊ソフトで文字認識ずみのとき）
// 縦書き用の句読点（︑︒ など）や、部首の字（⼈⼀ など）を、ふつうの文字に直す。文字数は変えない
const FORM = Object.fromEntries([...'︐︑︒︓︔︕︖︗︘︙︱︳︵︶︷︸︹︺︻︼︽︾︿﹀﹁﹂﹃﹄﹇﹈'].map((c, i) => [c, [...'，、。：；！？〖〗…—＿（）｛｝〔〕【】《》〈〉「」『』［］'][i]]));
export const plain = s => s.replace(/[\u2e80-\u2fdf\ufe10-\ufe19\ufe30-\ufe48]/g, c => { const n = FORM[c] ?? c.normalize('NFKC'); return n.length === 1 ? n : c; });
export async function pageText(pdf, i) {
  const t = await (await pdf.getPage(i + 1)).getTextContent(); return plain(t.items.map(x => (x.str ?? '') + (x.hasEOL ? '\n' : '')).join('').replace(/([^\x00-\x7f])\s*\n\s*(?=\S)|(\S)\s*\n\s*(?=[^\x00-\x7f])/g, '$1$2').replace(/([a-z])-\n(?=[a-z])/g, '$1').trim());   // 日本語の行の折り返しはつなげる
}
// 文字入りPDFの、文字のまとまりごとの場所（ページに対する割合）
export async function textBoxes(pdf, i) {
  const pg = await pdf.getPage(i + 1), v = pg.getViewport({ scale: 1 }), t = await pg.getTextContent();
  const o = t.items.filter(x => x.str?.trim()).map(x => { const m = x.transform, V = !!t.styles[x.fontName]?.vertical, z = Math.hypot(m[2], m[3]) || Math.hypot(m[0], m[1]), [a, b] = v.convertToViewportPoint(m[4], m[5]); return V ? { t: plain(x.str), x: (a - z / 2) / v.width, y: b / v.height, w: z / v.width, h: x.height / v.height, v: true } : { t: plain(x.str), x: a / v.width, y: (b - z * .88) / v.height, w: x.width / v.width, h: z * 1.1 / v.height, v: false }; });
  // 1字ずつ入っているPDFは、次の字がどちらに並ぶかで縦書きか横書きかを決める
  let d = 0; for (let i = 1; i < o.length; i++) if (o[i].t.length < 2 && o[i - 1].t.length < 2) d += Math.abs(o[i].y - o[i - 1].y) * v.height > Math.abs(o[i].x - o[i - 1].x) * v.width ? 1 : -1; if (d > 0) for (const x of o) if (x.t.length < 2) x.v = true; return o;
}
export async function textLayer(pdf, i, box, width, crop) {
  const L = await pdfjs(), page = await pdf.getPage(i + 1), v1 = page.getViewport({ scale: 1 }), c = crop, s = width / (v1.width * (c.r - c.l)), vp = page.getViewport({ scale: s });
  const d = document.createElement('div'); d.className = 'textLayer'; d.style.cssText = `position:absolute;left:${-v1.width * c.l * s}px;top:${-v1.height * c.t * s}px;width:${vp.width}px;height:${vp.height}px;--scale-factor:${s}`;
  box.append(d); await new L.TextLayer({ textContentSource: page.streamTextContent(), container: d, viewport: vp }).render(); return d;
}
