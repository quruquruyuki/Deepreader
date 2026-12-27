// PDFを開く・ページを描く・余白を見つける
import { fileReader } from './store.js';
let lib;
const u = p => new URL('../vendor/pdfjs/' + p, import.meta.url).href;
async function pdfjs() {
  if (!lib) { lib = await import('../vendor/pdfjs/pdf.min.mjs'); lib.GlobalWorkerOptions.workerSrc = u('pdf.worker.min.mjs'); }
  return lib;
}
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
export async function jpeg(pdf, i, width, q = 0.75) { const c = await draw(pdf, i, width); const d = c.toDataURL('image/jpeg', q); free(c); return d; }

// 文字のある範囲を何ページか調べて、共通の余白を決める
export async function findCrop(pdf) {
  const n = pdf.numPages, box = { l: 1, t: 1, r: 0, b: 0 }; let hit = 0;
  for (const f of [.2, .3, .41, .5, .61, .7, .8]) {
    const i = Math.min(n - 1, Math.round(n * f)); if (i < 1) continue;
    const c = await draw(pdf, i, 320), w = c.width, h = c.height, d = c.getContext('2d').getImageData(0, 0, w, h).data; free(c);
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
  const t = await (await pdf.getPage(i + 1)).getTextContent(); return plain(t.items.map(x => (x.str ?? '') + (x.hasEOL ? '\n' : '')).join('').replace(/([^\x00-\x7f])\s*\n\s*(?=[^\x00-\x7f])/g, '$1').trim());   // 日本語の行の折り返しはつなげる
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
