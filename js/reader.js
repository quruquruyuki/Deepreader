// 読む画面：ページ送り（右から左／左から右）、見開き、拡大、線を引く
import { draw, free } from './pdf.js';
const NS = 'http://www.w3.org/2000/svg';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Reader {
  // cb: onPage(from,to) / onTap() / onStroke(page,stroke) / onMark(id) / onEnd()
  constructor(stage, cb) {
    this.stage = stage; this.cb = cb; this.pdf = null; this.cache = new Map(); this.sizes = new Map();
    this.zoom = 1; this.pan = { x: 0, y: 0 }; this.drawing = false; this.marks = () => []; this.seq = 0;
    this._events();
    let t; new ResizeObserver(() => { clearTimeout(t); t = setTimeout(() => this.pdf && this.show(this.cur), 120); }).observe(stage);
  }
  async load(pdf, opt) {
    this.close(); this.pdf = pdf; this.n = pdf.numPages; Object.assign(this, { rtl: true, spread: 'auto', crop: null }, opt);
    await this.show(clamp(opt.page || 0, 0, this.n - 1));
  }
  close() {
    this.seq++; for (const p of this.cache.values()) p.then(free, () => {}); this.cache.clear(); this.sizes.clear();
    this.pdf?.destroy(); this.pdf = null; this.stage.replaceChildren(); this.el = null;
  }
  set(opt) { Object.assign(this, opt); for (const p of this.cache.values()) p.then(free, () => {}); this.cache.clear(); return this.show(this.cur); }
  async size(i) {
    if (!this.sizes.has(i)) { const v = (await this.pdf.getPage(i + 1)).getViewport({ scale: 1 }); this.sizes.set(i, { w: v.width, h: v.height }); }
    return this.sizes.get(i);
  }
  cropOf(i) { return i > 0 && this.crop ? this.crop : { l: 0, t: 0, r: 1, b: 1 }; }
  // 見開きのとき：表紙は1ページ、あとは2ページずつ
  async view(i) {
    const W = this.stage.clientWidth, H = this.stage.clientHeight, s = await this.size(i);
    const two = this.spread === 'two' || (this.spread === 'auto' && W > H * 1.1 && s.w < s.h);
    if (!two || i === 0) return [i];
    const a = i % 2 ? i : i - 1; return a + 1 < this.n ? [a, a + 1] : [a];
  }
  async leaf(i, half) {
    const W = this.stage.clientWidth / (half ? 2 : 1), H = this.stage.clientHeight, s = await this.size(i), c = this.cropOf(i);
    const w = s.w * (c.r - c.l), h = s.h * (c.b - c.t), k = Math.min(W / w, H / h);
    return { i, s, c, w: Math.floor(w * k), h: Math.floor(h * k) };
  }
  canvas(l) {
    const key = l.i + ':' + l.w;
    if (!this.cache.has(key)) {
      const p = draw(this.pdf, l.i, l.w * Math.min(window.devicePixelRatio || 1, 2.5), l.c);
      this.cache.set(key, p); p.catch(() => this.cache.delete(key));
    }
    const p = this.cache.get(key); this.cache.delete(key); this.cache.set(key, p);
    return p;
  }
  trim(keep) {
    for (const [k, p] of this.cache) { if (this.cache.size <= 6) break; if (!keep.has(+k.split(':')[0])) { this.cache.delete(k); p.then(free, () => {}); } }
  }
  async show(i, dir = 0) {
    const my = ++this.seq, pdf = this.pdf; if (!pdf) return;
    const pages = await this.view(i), ls = await Promise.all(pages.map(p => this.leaf(p, pages.length > 1)));
    const cvs = await Promise.all(ls.map(l => this.canvas(l)));
    if (my !== this.seq || pdf !== this.pdf) return;
    this.cur = pages[0]; this.last = pages[pages.length - 1]; this.zoom = 1; this.pan = { x: 0, y: 0 };
    const el = document.createElement('div'); el.className = 'spread'; el.style.direction = this.rtl ? 'rtl' : 'ltr';
    ls.forEach((l, k) => {
      const d = document.createElement('div'); d.className = 'leaf'; d.dataset.page = l.i; d.style.width = l.w + 'px'; d.style.height = l.h + 'px';
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('viewBox', `${l.c.l * l.s.w} ${l.c.t * l.s.h} ${l.s.w * (l.c.r - l.c.l)} ${l.s.h * (l.c.b - l.c.t)}`); svg.setAttribute('preserveAspectRatio', 'none');
      d._l = l; d.append(cvs[k], svg); el.append(d); this.paint(d);
    });
    this.stage.replaceChildren(el); this.el = el;
    if (dir && !matchMedia('(prefers-reduced-motion: reduce)').matches) el.animate([{ transform: `translateX(${dir * (this.rtl ? -28 : 28)}px)`, opacity: .35 }, { transform: 'none', opacity: 1 }], { duration: 150, easing: 'ease-out' });
    this.cb.onPage(this.cur, this.last);
    // 前後を先に描いておく
    const keep = new Set(pages);
    for (const j of [this.last + 1, this.cur - 1]) if (j >= 0 && j < this.n) {
      const v = await this.view(j); if (my !== this.seq) return;
      for (const p of v) { keep.add(p); const l = await this.leaf(p, v.length > 1); if (my !== this.seq) return; await this.canvas(l).catch(() => {}); if (my !== this.seq) return; }
    }
    this.trim(keep);
  }
  go(d) {
    if (!this.pdf) return;
    if (d > 0) { if (this.last >= this.n - 1) return this.cb.onEnd(); return this.show(this.last + 1, 1); }
    if (this.cur > 0) return this.show(this.cur - 1, -1);
  }
  repaint() { this.el?.querySelectorAll('.leaf').forEach(d => this.paint(d)); }
  paint(d) {
    const { i, s } = d._l, svg = d.querySelector('svg'); svg.replaceChildren();
    for (const m of this.marks(i)) {
      const g = document.createElementNS(NS, 'g'); g.dataset.id = m.id; g.setAttribute('class', 'mk' + (m.text ? '' : ' wait'));
      for (const k of m.strokes) g.append(rect(k, s));
      svg.append(g);
    }
  }
  // ── 操作 ──
  _events() {
    const st = this.stage, P = new Map(); let mode = null, d0, z0, pan0, c0, start, live, penAt = 0;
    const local = e => { const r = st.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const apply = () => { if (this.el) this.el.style.transform = this.zoom === 1 ? '' : `translate(${this.pan.x}px,${this.pan.y}px) scale(${this.zoom})`; };
    const bound = () => { const W = st.clientWidth * (this.zoom - 1) / 2, H = st.clientHeight * (this.zoom - 1) / 2; this.pan.x = clamp(this.pan.x, -W, W); this.pan.y = clamp(this.pan.y, -H, H); };
    const at = e => {
      for (const d of this.el?.children ?? []) { const r = d.getBoundingClientRect(); if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) { const c = d._l.c; return { d, x: c.l + (e.clientX - r.left) / r.width * (c.r - c.l), y: c.t + (e.clientY - r.top) / r.height * (c.b - c.t) }; } }
    };
    const inLeaf = (d, e) => { const r = d.getBoundingClientRect(), c = d._l.c; return { x: clamp(c.l + (e.clientX - r.left) / r.width * (c.r - c.l), 0, 1), y: clamp(c.t + (e.clientY - r.top) / r.height * (c.b - c.t), 0, 1) }; };
    const dropLive = () => { live?.g.remove(); live = null; };
    st.addEventListener('pointerdown', e => {
      if (!this.el || e.button > 0) return;
      const pen = e.pointerType === 'pen';
      if (!pen && Date.now() - penAt < 600) return;           // ペンを使っている間の手のひらは無視
      try { st.setPointerCapture(e.pointerId); } catch {}
      if (pen) { P.clear(); penAt = Date.now(); }
      P.set(e.pointerId, local(e));
      if (P.size === 2) { dropLive(); mode = 'pinch'; const [a, b] = [...P.values()]; d0 = Math.hypot(a.x - b.x, a.y - b.y) || 1; z0 = this.zoom; pan0 = { ...this.pan }; c0 = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; return; }
      if (P.size > 2) return;
      start = { ...local(e), t: Date.now(), e }; pan0 = { ...this.pan };
      const h = (pen || this.drawing) && at(e);
      if (h) { mode = 'draw'; const g = document.createElementNS(NS, 'g'); g.setAttribute('class', 'mk live'); h.d.querySelector('svg').append(g); live = { d: h.d, g, pts: [{ x: h.x, y: h.y }] }; }
      else mode = this.zoom > 1 ? 'pan' : 'swipe';
    });
    st.addEventListener('pointermove', e => {
      if (!P.has(e.pointerId)) return; P.set(e.pointerId, local(e)); if (e.pointerType === 'pen') penAt = Date.now();
      if (mode === 'pinch' && P.size >= 2) {
        const [a, b] = [...P.values()], m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, W = st.clientWidth / 2, H = st.clientHeight / 2;
        this.zoom = clamp(z0 * Math.hypot(a.x - b.x, a.y - b.y) / d0, 1, 5); const k = this.zoom / z0;
        this.pan = { x: m.x - W - (c0.x - W - pan0.x) * k, y: m.y - H - (c0.y - H - pan0.y) * k }; bound(); apply();
      } else if (mode === 'pan') { const p = local(e); this.pan = { x: pan0.x + p.x - start.x, y: pan0.y + p.y - start.y }; bound(); apply(); }
      else if (mode === 'draw' && live) { live.pts.push(inLeaf(live.d, e)); live.g.replaceChildren(rect(snap(live.pts, live.d._l.s), live.d._l.s)); }
    });
    const up = e => {
      if (!P.has(e.pointerId)) return; const p = local(e); P.delete(e.pointerId);
      if (mode === 'pinch') { if (!P.size) { mode = null; if (this.zoom < 1.08) { this.zoom = 1; this.pan = { x: 0, y: 0 }; apply(); } } return; }
      const m = mode; mode = null; const dx = p.x - start.x, dy = p.y - start.y, moved = Math.hypot(dx, dy), l = live; dropLive();
      if (e.type === 'pointercancel') return;
      if (m === 'draw' && moved > 10 && l) return this.cb.onStroke(l.d._l.i, toLine(snap(l.pts, l.d._l.s), l.d), l.d._l.s);
      if (moved < 10 && Date.now() - start.t < 600) return this._tap(start.e, p, at);
      if (m === 'swipe' && Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.3) this.go((dx > 0) === this.rtl ? 1 : -1);
    };
    // 指を離したあとに続く click が、開いたばかりのダイアログを押してしまうのを防ぐ
    st.addEventListener('touchend', e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up);
  }
  _tap(e, p, at) {
    const h = at(e);
    if (h) for (const m of this.marks(h.d._l.i)) if (m.strokes.some(k => h.x > k.x - .008 && h.x < k.x + k.w + .008 && h.y > k.y - .006 && h.y < k.y + k.h + .006)) return this.cb.onMark(m.id);
    if (this.zoom > 1) { this.zoom = 1; this.pan = { x: 0, y: 0 }; this.el.style.transform = ''; return; }
    const f = p.x / this.stage.clientWidth;
    if (this.drawing || (f > .3 && f < .7)) return this.cb.onTap();
    this.go((f <= .3) === this.rtl ? 1 : -1);
  }
}
// 引いた線を、まっすぐな帯にそろえる。囲んだときは四角にする
export function snap(pts, s) {
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const w = (x1 - x0) * s.w, h = (y1 - y0) * s.h, band = Math.min(s.w, s.h) * .03, mid = a => a.slice().sort((p, q) => p - q)[a.length >> 1];
  if (w > band * 2.2 && h > band * 2.2) return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, o: 'box' };
  if (h >= w) { const b = band / s.w; return { x: mid(xs) - b / 2, y: y0, w: b, h: y1 - y0, o: 'v' }; }
  const b = band / s.h; return { x: x0, y: mid(ys) - b / 2, w: x1 - x0, h: b, o: 'h' };
}
// 帯を、いちばん近い文字の行に寄せる（行と行の間に引いても、どの行か分かるように）
function toLine(k, d) {
  if (k.o === 'box') return k;
  try {
    const cv = d.querySelector('canvas'), c = d._l.c, v = k.o === 'v', W = cv.width / (c.r - c.l), H = cv.height / (c.b - c.t);
    const size = v ? k.w * W : k.h * H, R = Math.round(size * .9), x = Math.round((k.x - c.l) * W), y = Math.round((k.y - c.t) * H), w = Math.max(2, Math.round(k.w * W)), h = Math.max(2, Math.round(k.h * H));
    const X = v ? x - R : x, Y = v ? y : y - R, ww = v ? w + R * 2 : w, hh = v ? h : h + R * 2, px = cv.getContext('2d').getImageData(X, Y, ww, hh).data, n = v ? ww : hh, sum = new Float64Array(n + 1), a = new Float64Array(n);
    for (let j = 0; j < hh; j += v ? 2 : 1) for (let i = 0; i < ww; i += v ? 1 : 2) { const q = (j * ww + i) * 4; if (px[q + 3] && px[q] + px[q + 1] + px[q + 2] < 400) a[v ? i : j]++; }
    for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + a[i];
    const band = v ? w : h; let best = R, top = -1;
    for (let o = 0; o + band <= n; o++) { const g = (sum[o + band] - sum[o]) * (1 - .25 * Math.abs(o - R) / R); if (g > top) { top = g; best = o; } }
    if (top > 0) return v ? { ...k, x: k.x + (best - R) / W } : { ...k, y: k.y + (best - R) / H };
  } catch {}
  return k;
}
function rect(k, s) {
  const r = document.createElementNS(NS, 'rect');
  for (const [a, v] of Object.entries({ x: k.x * s.w, y: k.y * s.h, width: Math.max(.1, k.w * s.w), height: Math.max(.1, k.h * s.h), rx: s.w * .004 })) r.setAttribute(a, v);
  return r;
}
// AIに読ませる切り抜き。前後の行も入れて、文の切れ端を補えるようにする
export async function cropMark(pdf, page, strokes) {
  const x0 = Math.min(...strokes.map(k => k.x)), x1 = Math.max(...strokes.map(k => k.x + k.w)), y0 = Math.min(...strokes.map(k => k.y)), y1 = Math.max(...strokes.map(k => k.y + k.h));
  const v = strokes.every(k => k.o === 'v'), h = strokes.every(k => k.o === 'h');
  const px = v ? .1 : h ? 1 : .06, py = h ? .06 : v ? 1 : .06;
  const c = { l: Math.max(0, x0 - px), r: Math.min(1, x1 + px), t: Math.max(0, y0 - py), b: Math.min(1, y1 + py) };
  const cv = await draw(pdf, page, 1700 * (c.r - c.l), c, 2.2e6), g = cv.getContext('2d');
  g.globalCompositeOperation = 'multiply'; g.fillStyle = 'rgba(255,214,0,.55)';
  for (const k of strokes) g.fillRect((k.x - c.l) / (c.r - c.l) * cv.width, (k.y - c.t) / (c.b - c.t) * cv.height, k.w / (c.r - c.l) * cv.width, k.h / (c.b - c.t) * cv.height);
  const m = 1568 / Math.max(cv.width, cv.height);
  let out = cv; if (m < 1) { out = document.createElement('canvas'); out.width = Math.round(cv.width * m); out.height = Math.round(cv.height * m); out.getContext('2d').drawImage(cv, 0, 0, out.width, out.height); }
  const d = out.toDataURL('image/jpeg', .85); free(cv); free(out);
  return d.split(',')[1];
}
