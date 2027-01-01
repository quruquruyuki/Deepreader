// 読む画面：見開きの組み方、ページ移動（6種類）、表示サイズ、拡大、線を引く
import { touched, held } from './calm.js';
import { pick } from './pick.js';
import { draw, free, sharpen } from './pdf.js';
const NS = 'http://www.w3.org/2000/svg';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const FULL = { l: 0, t: 0, r: 1, b: 1 };
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export class Reader {
  // cb: onPage(from,to) onTap() onEnd() onStroke(page,stroke) onMark(id) onEdge() onDouble(zoom) onUp() onThree(dir) onDraw(el)
  constructor(stage, cb) {
    this.stage = stage; this.cb = cb; this.pdf = null; this.cache = new Map(); this.els = new Map(); this.drawing = false; this.marks = () => []; this.booked = () => false; this.gen = 0;
    this.tap = { edge: 'turn', dbl: true, up: true, three: true };
    this._events();
    let t; new ResizeObserver(() => { clearTimeout(t); const fit = () => { if (this.touching) return void (t = setTimeout(fit, 120)); this.pdf && !this.stage.hidden && this.stage.clientWidth && this.rebuild(); }; t = setTimeout(fit, 120); }).observe(stage);
  }
  async load(pdf, opt) {
    this.close(); this.pdf = pdf; this.n = pdf.numPages;
    Object.assign(this, { rtl: true, spread: 'auto', crop: null, gap: 0, fit: 'all', margin: 0, cover: true, axis: 'x', fx: 'scroll', sharp: false, vector: true, shadow: false, autoBlank: false, blanks: [] }, opt); this.sizes = opt.sizes ?? [];
    const p = clamp(opt.page || 0, 0, this.n - 1); if (!this.sizes[p]) await this.measure(p); if (!this.sizes[0]) await this.measure(0);
    this.build(p); await this.ready();
  }
  async measure(i) { const v = (await this.pdf.getPage(i + 1)).getViewport({ scale: 1 }); this.sizes[i] = { w: v.width, h: v.height }; }
  // 全ページの大きさを裏で調べる（見開きの画像が混ざった本のため）
  async scan() {
    const pdf = this.pdf, base = this.sizes[0]; let odd = false;
    for (let i = 0; i < this.n; i++) { if (!this.sizes[i]) { await this.measure(i); if (pdf !== this.pdf) return null; if (this.wide(i) || Math.abs(this.sizes[i].w / this.sizes[i].h - base.w / base.h) > .02) odd = true; } }
    if (odd) { while (this.touching) await new Promise(o => setTimeout(o, 100)); if (pdf !== this.pdf) return null; this.rebuild(); }
    return this.sizes;
  }
  close() { this.gen++; this.anim?.stop(); this.anim = null; this.drop(); this.pdf?.destroy(); this.pdf = null; this.stage.replaceChildren(); this.els.clear(); this.box = null; }
  drop() { for (const p of this.cache.values()) p.then(free, () => {}); this.cache.clear(); }
  set(opt) { Object.assign(this, opt); this.drop(); if (!this.pdf) return; this.rebuild(); return this.ready(); }
  // 組み直すときは、めくっている途中のページを先に送り終える（めくりが取り消されないように）
  rebuild() { this.anim?.finish?.(); this.build(this.cur); }
  size(i) { return this.sizes[i] ?? this.sizes[0]; }
  wide(i) { const s = this.size(i); return s.w > s.h; }
  cropOf(i) { return this.crop && !(i === 0 && this.cover) && !this.wide(i) ? this.crop : FULL; }

  // ── 見開きの組み方 ──
  build(page) {
    const W = this.stage.clientWidth, H = this.stage.clientHeight; if (!this.pdf || !W) return;
    this.gen++; this.anim?.stop(); this.anim = null;
    this.two = this.spread === 'two' || (this.spread === 'auto' && W > H * 1.1);
    const seq = [], units = [], bl = new Set(this.blanks);
    for (let i = 0; i < this.n; i++) { if (bl.has(i) && this.two) seq.push(null); seq.push(i); }
    let j = 0; if (this.two && this.cover) { units.push([0]); j = seq.indexOf(0) + 1; }
    while (j < seq.length) {
      const a = seq[j], b = seq[j + 1];
      if (!this.two || (a !== null && this.wide(a))) { units.push([a]); j++; }
      else if (b !== undefined && !(b !== null && this.wide(b))) { units.push([a, b]); j += 2; }
      else { units.push(this.autoBlank ? [a, null] : [a]); j++; }
    }
    this.units = units.filter(u => u.some(p => p !== null)); this.at = []; this.units.forEach((u, k) => u.forEach(p => { if (p !== null) this.at[p] = k; }));
    this.stage.replaceChildren(); this.els.clear(); this.box = null; this.stage.dataset.fx = this.fx;
    this.ui = this.at[clamp(page ?? 0, 0, this.n - 1)] ?? 0;
    if (this.fx === 'cont') this.cont(); else { this.mount(); this.report(); }
  }
  report() { const u = this.units[this.ui].filter(p => p !== null); this.cur = u[0]; this.last = u[u.length - 1]; this.cb.onPage(this.cur, this.last); }
  // 1画面分の大きさを決める
  geom(k) {
    const m = 1 - this.margin / 50, W = this.stage.clientWidth * m, H = this.stage.clientHeight * m, u = this.units[k], gap = u.length > 1 ? Math.round(W * this.gap / 100) : 0, cell = (W - gap) / u.length;
    const one = p => { const s = this.size(p), c = this.cropOf(p), w = s.w * (c.r - c.l), h = s.h * (c.b - c.t), z = this.fit === 'width' ? cell / w : this.fit === 'height' ? H / h : Math.min(cell / w, H / h); return { i: p, s, c, w: Math.floor(w * z), h: Math.floor(h * z) }; };
    const ls = u.map(p => p === null ? null : one(p)), ref = ls.find(Boolean); ls.forEach((l, i) => { if (!l) ls[i] = { i: null, w: ref.w, h: ref.h }; });
    return { ls, gap, w: ls.reduce((a, l) => a + l.w, gap), h: Math.max(...ls.map(l => l.h)) };
  }
  unit(k) {
    const g = this.geom(k), el = document.createElement('div'), sp = document.createElement('div'); el.className = 'unit'; sp.className = 'spread' + (g.ls.length > 1 ? ' two' : '') + (this.shadow ? ' sh' : '');
    sp.style.cssText = `width:${g.w}px;height:${g.h}px;gap:${g.gap}px;direction:${this.rtl ? 'rtl' : 'ltr'}`;
    for (const l of g.ls) {
      const d = document.createElement('div'); d.className = 'leaf'; d.style.width = l.w + 'px'; d.style.height = l.h + 'px'; if (l.i === null) d.classList.add('blank');
      else { d.dataset.page = l.i; d._l = l; const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', `${l.c.l * l.s.w} ${l.c.t * l.s.h} ${l.s.w * (l.c.r - l.c.l)} ${l.s.h * (l.c.b - l.c.t)}`); svg.setAttribute('preserveAspectRatio', 'none'); d.append(svg); this.paint(d); }
      sp.append(d);
    }
    el.append(sp); Object.assign(el, { _g: g, _z: 1, _x: 0, _y: 0, _k: k }); return el;
  }
  async fill(el) {
    const gen = this.gen;
    await Promise.all([...el.querySelectorAll('.leaf[data-page]')].map(async d => {
      if (d.querySelector('canvas')) return; const cv = await this.canvas(d._l).catch(e => { console.warn(e); return null; });
      if (!cv || gen !== this.gen || d.querySelector('canvas') || !cv.width) return;
      d.prepend(cv); this.cb.onDraw?.(d);
    }));
  }
  canvas(l) {
    const key = l.i + ':' + l.w;
    if (!this.cache.has(key)) {
      const p = draw(this.pdf, l.i, l.w * Math.min(devicePixelRatio || 1, 2.5), l.c).then(c => this.sharp ? sharpen(c) : c);
      this.cache.set(key, p); p.catch(() => this.cache.delete(key));
    }
    return this.cache.get(key);
  }
  trim(keep) { for (const [k, p] of this.cache) if (!keep.has(+k.split(':')[0])) { this.cache.delete(k); p.then(free, () => {}); } }
  ready() { const el = this.els.get(this.ui); return el ? this.fill(el) : null; }

  // ── 1画面ずつめくる ──
  mount() {
    const keep = [this.ui, this.ui + 1, this.ui - 1].filter(k => this.units[k]);
    for (const [k, el] of this.els) if (!keep.includes(k)) { el.remove(); this.els.delete(k); }
    for (const k of keep) {
      let el = this.els.get(k); if (!el) { el = this.unit(k); this.els.set(k, el); this.stage.append(el); }
      el.classList.toggle('cur', k === this.ui); if (k !== this.ui) { el._z = 1; this.corner(el, k < this.ui ? -1 : 1); } else if (el._x === 0 && el._y === 0) this.corner(el, 1); this.view(el);
    }
    this.place(0);
    const gen = this.gen, ui = this.ui;
    (async () => { for (const k of keep) { if (gen !== this.gen || ui !== this.ui) return; await this.fill(this.els.get(k)); } if (gen === this.gen && ui === this.ui) this.trim(new Set(keep.flatMap(k => this.units[k]))); })();
  }
  get L() { return this.axis === 'x' ? this.stage.clientWidth : this.stage.clientHeight; }
  get sg() { return this.axis === 'x' && this.rtl ? 1 : -1; }      // 進むとき、今のページが動く向き
  // p：-1（前へ）〜 0 〜 1（次へ）の進み具合
  place(p) {
    this.p = p; const T = v => this.axis === 'x' ? `translateX(${v}px)` : `translateY(${v}px)`, a = Math.abs(p), to = this.ui + Math.sign(p), L = this.L, s = this.sg;
    for (const [k, el] of this.els) {
      const off = k - this.ui; let t = '', o = 1, z = 1, on = off === 0 || k === to;
      if (this.fx === 'scroll') t = T(-s * (off - p) * L);
      else if (this.fx === 'stack') { z = 10 - off; t = off === 0 && p > 0 ? T(s * p * L) : off === -1 ? T(s * (1 + Math.min(0, p)) * L) : ''; }
      else if (off !== 0 && on) { o = a; z = 5; if (this.fx === 'zoom') t = `scale(${.88 + .12 * a})`; }
      else if (off === 0 && p && this.fx === 'zoom') { t = `scale(${1 + .15 * a})`; o = 1 - a; }
      el.style.transform = t; el.style.opacity = o; el.style.zIndex = z; el.style.visibility = on ? '' : 'hidden';
    }
  }
  settle(to, ms = 230) {
    this.anim?.stop(); const from = this.p, t0 = performance.now(); let raf;
    const done = () => { cancelAnimationFrame(raf); this.anim = null; if (to) { this.ui += to; this.mount(); this.report(); } else this.place(0); };
    if (this.fx === 'none' || calm() || !ms) return done();
    const step = t => { const q = Math.min(1, (t - t0) / (ms * Math.max(.45, Math.abs(to - from)))), e = 1 - (1 - q) ** 3; if (q >= 1) return done(); this.place(from + (to - from) * e); raf = requestAnimationFrame(step); };
    this.anim = { stop: () => { cancelAnimationFrame(raf); this.anim = null; }, finish: done }; raf = requestAnimationFrame(step);
  }
  go(d) {
    if (!this.pdf) return; touched(); this.anim?.finish?.();
    if (!this.units[this.ui + d]) { if (d > 0) this.cb.onEnd(); return; }
    if (this.box) return this.show(this.units[this.ui + d].find(p => p !== null), true);
    this.settle(d);
  }
  // 画面からはみ出す表示のとき：先に残りを見せてから次へ
  step(d) {
    if (!this.pdf) return; if (this.box) { const B = this.box, l = this.L * .9; if (d > 0 && this.ui === this.units.length - 1 && this.atEnd()) return this.cb.onEnd(); return B.scrollBy({ [this.axis === 'x' ? 'left' : 'top']: this.axis === 'x' && this.rtl ? -d * l : d * l, behavior: calm() ? 'auto' : 'smooth' }); }
    this.anim?.finish?.(); const el = this.els.get(this.ui), b = this.bound(el), r = this.rtl ? 1 : -1;
    if (el._z === 1) {
      const H = this.stage.clientHeight * .88, W = this.stage.clientWidth * .88, ex = r * d * b.x;
      if (b.y > 2 && -el._y * d < b.y - 2) { el._y = clamp(el._y - d * H, -b.y, b.y); return this.view(el, true); }
      if (b.x > 2 && Math.abs(el._x - ex) > 2) { el._x = clamp(el._x + r * d * W, -b.x, b.x); el._y = d * b.y; return this.view(el, true); }
    }
    this.go(d);
  }
  show(i, smooth) {
    if (!this.pdf) return; i = clamp(i, 0, this.n - 1); const k = this.at[i];
    if (this.box) { this.box.children[0].children[k]?.scrollIntoView({ inline: 'start', block: 'start', behavior: smooth && !calm() ? 'smooth' : 'auto' }); if (!smooth) this.track(); return; }
    this.anim?.stop(); this.anim = null; if (k === this.ui) return; this.ui = k; for (const el of this.els.values()) el.remove(); this.els.clear(); this.mount(); this.report();
  }
  // 拡大とはみ出しの位置
  bound(el) { return { x: Math.max(0, (el._g.w * el._z - this.stage.clientWidth) / 2), y: Math.max(0, (el._g.h * el._z - this.stage.clientHeight) / 2) }; }
  corner(el, d) { const b = this.bound(el); el._x = (this.rtl ? -1 : 1) * d * b.x; el._y = d * b.y; }
  view(el, smooth) { const b = this.bound(el), sp = el.firstChild; el._x = clamp(el._x, -b.x, b.x); el._y = clamp(el._y, -b.y, b.y); sp.style.transition = smooth && !calm() ? 'transform .2s ease-out' : ''; sp.style.transform = `translate(-50%,-50%) translate(${el._x}px,${el._y}px) scale(${el._z})`; }
  get zoom() { return this.box ? this.cz : this.els.get(this.ui)?._z ?? 1; }
  zoomTo(z, at) {
    if (this.box) { this.cz = z; const k = this.cur; this.contSize(); return this.show(k); }
    const el = this.els.get(this.ui), W = this.stage.clientWidth / 2, H = this.stage.clientHeight / 2, q = z / el._z, a = at ?? { x: W, y: H };
    el._x = a.x - W - (a.x - W - el._x) * q; el._y = a.y - H - (a.y - H - el._y) * q; el._z = z; this.view(el, true); this.crisp(el);
  }
  // 「PDFとして描画」：拡大したら、その大きさで描き直してくっきりさせる
  async crisp(el) {
    if (!this.vector || el._z < 1.3) return; const gen = this.gen, z = el._z;
    for (const d of el.querySelectorAll('.leaf[data-page]')) {
      const c = await draw(this.pdf, d._l.i, d._l.w * z * Math.min(devicePixelRatio || 1, 2), d._l.c, 1.4e7).catch(() => null); if (!c) return;
      if (gen !== this.gen || !el.isConnected || el._z !== z) return free(c); d.querySelector('canvas.hi')?.remove(); c.className = 'hi'; d.querySelector('svg').before(c);
    }
  }
  unzoom(el) { el.querySelectorAll('canvas.hi').forEach(c => { c.remove(); free(c); }); }

  // ── スクロール（連続） ──
  cont() {
    const B = document.createElement('div'), I = document.createElement('div'); B.className = 'cont ' + this.axis; B.style.direction = this.axis === 'x' && this.rtl ? 'rtl' : 'ltr'; this.cz = 1;
    this.units.forEach((_, k) => { const el = this.unit(k); I.append(el); }); B.append(I); this.stage.append(B); this.box = B; this.contSize();
    const gen = this.gen, near = new Set(), run = async () => { if (this.busy) return; this.busy = true; try { while (gen === this.gen) { const el = [...near].filter(e => e.querySelector('.leaf[data-page]:not(:has(canvas))')).sort((a, b) => Math.abs(a._k - this.ui) - Math.abs(b._k - this.ui))[0]; if (!el) break; await this.fill(el); if (el.querySelector('.leaf[data-page]:not(:has(canvas))')) { near.delete(el); } } } finally { this.busy = false; } };
    const io = new IntersectionObserver(es => { if (gen !== this.gen) return io.disconnect(); for (const x of es) { if (x.isIntersecting) near.add(x.target); else { near.delete(x.target); x.target.querySelectorAll('canvas').forEach(c => c.remove()); } } this.trim(new Set([...near].flatMap(e => this.units[e._k]))); run(); }, { root: B, rootMargin: '60%' });
    [...I.children].forEach(e => io.observe(e)); const start = this.units[this.ui].find(p => p !== null); this.show(start); this.report();
    let t; B.addEventListener('scroll', () => { touched(); clearTimeout(t); t = setTimeout(() => gen === this.gen && this.track(), 140); }, { passive: true });
  }
  contSize() { const g = this.stage.clientWidth * this.gap / 100; for (const el of this.box.firstChild.children) { const z = this.cz, x = this.axis === 'x'; el.style.width = (x ? el._g.w * z + g : Math.max(this.stage.clientWidth, el._g.w * z)) + 'px'; el.style.height = (x ? Math.max(this.stage.clientHeight, el._g.h * z) : el._g.h * z + g) + 'px'; el.firstChild.style.transform = `translate(-50%,-50%) scale(${z})`; } }
  atEnd() { const B = this.box; return this.axis === 'x' ? Math.abs(B.scrollLeft) + B.clientWidth >= B.scrollWidth - 4 : B.scrollTop + B.clientHeight >= B.scrollHeight - 4; }
  track() {
    const r = this.stage.getBoundingClientRect(), c = this.axis === 'x' ? r.left + r.width / 2 : r.top + r.height / 2; let best = this.ui, bd = 1e9;
    for (const el of this.box.firstChild.children) { const q = el.getBoundingClientRect(), d = this.axis === 'x' ? Math.max(q.left - c, c - q.right, 0) : Math.max(q.top - c, c - q.bottom, 0); if (d < bd) { bd = d; best = el._k; } }
    if (best !== this.ui) { this.ui = best; this.report(); }
  }

  // 音読で今読んでいる所。a = [{p,x,y,w,h,on}]
  setHot(a) { this.hot = a; this.stage.querySelectorAll('.leaf[data-page]').forEach(d => this.heat(d)); }
  // AIに聞いている段落を、うすい青でしめす
  setAsk(a) { this.asked = a; this.stage.querySelectorAll('.leaf[data-page]').forEach(d => this.heat(d)); }
  heat(d) {
    const svg = d.querySelector('svg'); if (!svg || !d._l) return; svg.querySelector('.ask')?.remove(); const q = (this.asked ?? []).filter(k => k.p === d._l.i);
    if (q.length) { const g = document.createElementNS(NS, 'g'); g.setAttribute('class', 'ask'); for (const k of q) g.append(rect(k, d._l.s)); svg.prepend(g); }
    svg.querySelector('.hot')?.remove(); const a = (this.hot ?? []).filter(k => k.p === d._l.i); if (!a.length) return;
    const g = document.createElementNS(NS, 'g'); g.setAttribute('class', 'hot'); for (const k of a) { const r = rect(k, d._l.s); r.setAttribute('class', k.on ? 'on' : k.all ? 'all' : ''); g.append(r); } svg.prepend(g);
  }
  repaint() { this.stage.querySelectorAll('.leaf[data-page]').forEach(d => this.paint(d)); }
  paint(d) {
    const { i, s } = d._l, svg = d.querySelector('svg'); svg.replaceChildren(); this.heat(d);
    for (const m of this.marks(i)) {
      const g = document.createElementNS(NS, 'g'); g.dataset.id = m.id; g.setAttribute('class', 'mk' + (m.text ? '' : ' wait'));
      for (const k of m.strokes) g.append(rect(k, s));
      svg.append(g);
    }
    d.classList.toggle('bm', !!this.booked(i));
  }
  leaves() { return [...(this.box ?? this.els.get(this.ui))?.querySelectorAll('.leaf[data-page]') ?? []]; }

  // ── 指とペンの操作 ──
  _events() {
    const st = this.stage, P = new Map(); let mode = null, d0, z0, c0, v0, start, live, penAt = 0, tapT, tap0, hist = [], holdT;
    const local = e => { const r = st.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }, el = () => this.els.get(this.ui);
    const at = e => { for (const d of this.leaves()) { const r = d.getBoundingClientRect(); if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) { const c = d._l.c; return { d, x: c.l + (e.clientX - r.left) / r.width * (c.r - c.l), y: c.t + (e.clientY - r.top) / r.height * (c.b - c.t) }; } } };
    const inLeaf = (d, e) => { const r = d.getBoundingClientRect(), c = d._l.c; return { x: clamp(c.l + (e.clientX - r.left) / r.width * (c.r - c.l), 0, 1), y: clamp(c.t + (e.clientY - r.top) / r.height * (c.b - c.t), 0, 1) }; };
    const dropLive = () => { live?.g.remove(); live = null; }, mid = () => { const a = [...P.values()]; return { x: a.reduce((s, p) => s + p.x, 0) / a.length, y: a.reduce((s, p) => s + p.y, 0) / a.length }; };
    const hold = () => { this.touching = P.size > 0; held(P.size); };
    st.addEventListener('pointerdown', e => {
      if (!this.pdf || e.button > 0) return; const pen = e.pointerType === 'pen';
      if (!pen && Date.now() - penAt < 600) return;             // ペンを使っている間の手のひらは無視
      if (!this.box || pen || this.drawing) try { st.setPointerCapture(e.pointerId); } catch {}
      if (pen) { P.clear(); penAt = Date.now(); }
      P.set(e.pointerId, local(e)); hold();
      if (P.size > 1) clearTimeout(holdT);
      if (P.size === 3) { mode = 'three'; c0 = mid(); this.place0(); return; }
      if (P.size === 2) {
        dropLive(); if (mode === 'flip') this.place0(); mode = 'pinch'; const [a, b] = [...P.values()]; d0 = Math.hypot(a.x - b.x, a.y - b.y) || 1; z0 = this.zoom; c0 = mid(); v0 = this.box ? null : { x: el()._x, y: el()._y }; return;
      }
      if (P.size > 3) return;
      this.anim?.finish?.(); start = { ...local(e), t: e.timeStamp, e }; hist = [];
      const h = (pen || this.drawing) && at(e);
      // 指で長押し：その段落をAIに聞く
      clearTimeout(holdT); if (!h && !pen && this.tap?.hold && this.cb.onHold) { const e0 = { clientX: e.clientX, clientY: e.clientY }; let due = performance.now() + 550; const fire = () => { if (mode !== 'wait' || P.size !== 1) return; if (performance.now() - due > 60) { due = performance.now() + 90; holdT = setTimeout(fire, 90); return; }   // 画面が止まっていた後は、離した合図が先に届くのを待つ（押しただけなのに長押しにしない）
        const a = at(e0); if (!a) return; mode = 'done'; this.cb.onHold(a, e0); }; holdT = setTimeout(fire, 550); }
      if (h) { mode = 'draw'; const g = document.createElementNS(NS, 'g'); g.setAttribute('class', 'mk live'); h.d.querySelector('svg').append(g); const l = live = { d: h.d, g, pts: [{ x: h.x, y: h.y }], vert: this.rtl }; Promise.resolve(this.cb.lines?.(h.d._l.i)).then(L => { const m = L?.filter(x => [...x.t].length > 1), a = m?.length ? m : L; if (!a?.length) return; l.L = L; l.vert = a.filter(x => x.v ?? x.h > x.w * .7).length > a.length / 2; if (live === l && l.pts.length > 1) g.replaceChildren(rect(shapeOf(l), l.d._l.s)); }).catch(() => {}); }
      else { mode = 'wait'; if (!this.box) v0 = { x: el()._x, y: el()._y }; }
    });
    st.addEventListener('pointermove', e => {
      if (!P.has(e.pointerId)) return; P.set(e.pointerId, local(e)); if (e.pointerType === 'pen') penAt = Date.now(); const p = local(e);
      if (mode === 'pinch' && P.size >= 2) {
        const [a, b] = [...P.values()], m = mid(), z = clamp(z0 * Math.hypot(a.x - b.x, a.y - b.y) / d0, 1, 5);
        if (this.box) { this.pz = z; return; }
        const u = el(), W = st.clientWidth / 2, H = st.clientHeight / 2, k = z / z0; u._z = z; u._x = m.x - W - (c0.x - W - v0.x) * k; u._y = m.y - H - (c0.y - H - v0.y) * k; return this.view(u);
      }
      if (start && Math.hypot(p.x - start.x, p.y - start.y) > 9) clearTimeout(holdT);
      // ペンで行と直角に払ったとき（横書きは、文字のない所から横に払ったとき）は、線ではなくページめくり
      if (mode === 'draw' && live && e.pointerType === 'pen' && !live.set && Math.hypot(p.x - start.x, p.y - start.y) > 14) { live.set = true; if (this.sweep(live, p.x - start.x, p.y - start.y)) { dropLive(); mode = 'flip'; } }
      if (mode === 'draw' && live) { live.pts.push(inLeaf(live.d, e)); return live.g.replaceChildren(rect(shapeOf(live), live.d._l.s)); }
      if (this.box || mode === 'three' || mode === 'done') return;
      const dx = p.x - (start?.x ?? 0), dy = p.y - (start?.y ?? 0);
      if (mode === 'wait' && Math.hypot(dx, dy) > 9) {
        const u = el(), b = this.bound(u), hz = Math.abs(dx) > Math.abs(dy), room = hz ? (dx > 0 ? b.x - v0.x : b.x + v0.x) : (dy > 0 ? b.y - v0.y : b.y + v0.y);
        mode = u._z > 1.02 || room > 3 ? 'pan' : hz === (this.axis === 'x') ? 'flip' : !hz && dy < 0 ? 'up' : 'none';
      }
      if (mode === 'pan') { const u = el(); u._x = v0.x + dx; u._y = v0.y + dy; this.view(u); }
      if (mode === 'flip') { const d = this.axis === 'x' ? dx : dy; hist.push([e.timeStamp, d]); if (hist.length > 6) hist.shift(); let q = clamp(d * this.sg / this.L, -1, 1); if (!this.units[this.ui + Math.sign(q)]) q *= .18; this.fx === 'none' ? (this.p = q) : this.place(q); }
    });
    const up = e => {
      clearTimeout(holdT); if (!P.has(e.pointerId)) return; const p = local(e), c = P.size > 1 ? mid() : null; P.delete(e.pointerId); hold(); const cancel = e.type === 'pointercancel';
      if (mode === 'three') { if (cancel || !c) { mode = 'done'; return; } const dx = c.x - c0.x; mode = 'done'; if (Math.abs(dx) > 50 && this.tap.three) this.cb.onThree?.((dx > 0) === this.rtl ? 1 : -1); return; }
      if (mode === 'pinch') { mode = 'done'; if (this.box) { if (this.pz) { this.zoomTo(this.pz < 1.08 ? 1 : this.pz); this.pz = null; } return; } const u = el(); if (u._z < 1.08) { u._z = 1; this.unzoom(u); this.view(u, true); } else this.crisp(u); return; }
      if (P.size) return; const m = mode; mode = null; if (!start) return; const dx = p.x - start.x, dy = p.y - start.y, moved = Math.hypot(dx, dy), l = live; dropLive();
      if (m === 'flip') {
        const [a, z] = [hist[0], hist[hist.length - 1]], v = a && z && z[0] > a[0] ? (z[1] - a[1]) / (z[0] - a[0]) * this.sg : 0, d = Math.sign(this.p), ok = !cancel && d && (Math.abs(this.p) > .22 || v * d > .35);
        if (ok && !this.units[this.ui + d]) { this.settle(0); if (d > 0) this.cb.onEnd(); return; } return this.settle(ok ? d : 0);
      }
      if (cancel || m === 'done') return;
      if (m === 'up') { if (dy < -90 && this.tap.up) this.cb.onUp?.(); return; }
      if (m === 'draw' && moved > 10 && l) return this.cb.onStroke(l.d._l.i, l.L ? shapeOf(l) : toLine(shapeOf(l), l.d), l.d._l.s);
      if (moved < 10 && e.timeStamp - start.t < 600) tapped({ clientX: start.e.clientX, clientY: start.e.clientY, t1: e.timeStamp, pen: e.pointerType === 'pen' }, p);
    };
    const tapped = (e, p) => {
      if (this.cb.onSpot?.(at(e))) return;
      const h = at(e);
      if (h) for (const m of this.marks(h.d._l.i)) if (m.strokes.some(k => h.x > k.x - .008 && h.x < k.x + k.w + .008 && h.y > k.y - .006 && h.y < k.y + k.h + .006)) return this.cb.onMark(m.id);
      const f = p.x / st.clientWidth, edge = (!this.drawing || e.pen) && (f < .3 || f > .7);
      if (edge && this.tap.edge !== 'none') { if (this.tap.edge === 'menu') return this.cb.onTap(); return this.step(this.tap.edge === 'next' ? 1 : (f < .3) === this.rtl ? 1 : -1); }
      // 真ん中：2回続けて押したら拡大、1回ならメニュー
      if (!this.tap.dbl) return this.cb.onTap();
      if (tap0 && e.t1 - tap0 < 320) { clearTimeout(tapT); tap0 = 0; return this.cb.onDouble(p); }
      tap0 = e.t1; clearTimeout(tapT); tapT = setTimeout(() => { tap0 = 0; this.cb.onTap(); }, 260);
    };
    st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up); st.addEventListener('contextmenu', e => e.preventDefault());
    // 指を離したあとに続く click が、開いたばかりの画面を押してしまうのを防ぐ
    st.addEventListener('touchend', e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    // 連続スクロール中でも、ペンと「指で線を引く」はスクロールさせない
    st.addEventListener('touchstart', e => { if (this.box && (this.drawing || e.touches.length > 1 || [...e.changedTouches].some(t => t.touchType === 'stylus')) && e.cancelable) e.preventDefault(); }, { passive: false });
  }
  sweep(l, dx, dy) {
    if (this.box || this.zoom > 1.02 || (this.axis === 'x' ? Math.abs(dx) < Math.abs(dy) * 2 : Math.abs(dy) < Math.abs(dx) * 2)) return false;
    const a = l.pts[0], s = l.d._l.s, u = Math.min(s.w, s.h), hx = this.axis === 'x', near = f => l.L?.filter(k => a.x > k.x - u * f / s.w && a.x < k.x + k.w + u * f / s.w && a.y > k.y - u * f / s.h && a.y < k.y + k.h + u * f / s.h) ?? [];
    // 行と直角：めくる（向きの違う見出しなどの上から引いたときは線）。行と同じ向き：文字から離れた余白から払ったときだけめくる
    if (l.vert === hx) return !near(.008).some(k => [...k.t].length > 1 && (k.v ?? k.h > k.w * .7) !== l.vert); return !!l.L?.length && !near(.045).length;
  }
  place0() { if (!this.box) this.place(0); }
  toggleZoom(p) { const z = this.zoom; if (z > 1.02) { if (this.box) return this.zoomTo(1); const u = this.els.get(this.ui); this.unzoom(u); u._z = 1; this.corner(u, 1); this.view(u, true); } else this.zoomTo(2, p); }
}
// 引いた線を、1行分のまっすぐな帯にする。長さは「引き始め」から「今のペン先」まで（戻せば短くなる）。
// ペンが少し斜めに動いても、太くしたり隣の行を含めたりしない。vert：そのページが縦書きか、was：引き始めてから決まった向き
export function snap(pts, s, vert, was) {
  const a = pts[0], z = pts[pts.length - 1], dx = Math.abs(z.x - a.x) * s.w, dy = Math.abs(z.y - a.y) * s.h, band = Math.min(s.w, s.h) * .03, mid = f => { const b = pts.map(f).sort((p, q) => p - q); return b[b.length >> 1]; };
  const v = was ?? (vert == null ? dy >= dx : vert ? dy * 2 >= dx : dy > dx * 2);
  if (v) { const b = band / s.w, y = Math.min(a.y, z.y); return { x: mid(p => p.x) - b / 2, y, w: b, h: Math.abs(z.y - a.y), o: 'v' }; }
  const b = band / s.h, x = Math.min(a.x, z.x); return { x, y: mid(p => p.y) - b / 2, w: Math.abs(z.x - a.x), h: b, o: 'h' };
}
// 今の線の形。文字の場所が分かっているページでは、引いている間から行と字にぴったり合わせる
function shapeOf(l) {
  const s = l.d._l.s, a = l.pts[0], z = l.pts[l.pts.length - 1], far = Math.hypot((z.x - a.x) * s.w, (z.y - a.y) * s.h) > Math.min(s.w, s.h) * .03, k = snap(l.pts, s, l.vert, l.v); if (far) l.v ??= k.o === 'v';
  if (!l.L) return k; const wide = k.o === 'v' ? { ...k, x: k.x - k.w * .5, w: k.w * 2 } : { ...k, y: k.y - k.h * .5, h: k.h * 2 }; return (pick(l.L, k) ?? pick(l.L, wide))?.k ?? k;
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
