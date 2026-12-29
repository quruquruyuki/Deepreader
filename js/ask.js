// わからない所をAIに聞く：段落を長押しすると、AIがかみくだいて説明する
import * as S from './store.js';
import * as O from './ocr.js';
import { draw, free, pageText, textBoxes } from './pdf.js';
import { order, join } from './ocr-core.js';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = id => document.getElementById(id);

// 答えの文字を画面用に：【見出し】は太字、「・」は箇条書きの行
export function fmt(s) {
  return String(s).trim().split(/\n+/).map(l => {
    const t = esc(l.trim()); if (!t) return '';
    const h = t.match(/^【([^】]{1,14})】\s*(.*)$/); if (h) return `<p class="ah"><b>${h[1]}</b>${h[2] ? `<br>${h[2]}` : ''}</p>`;
    return /^[・•]/.test(t) ? `<p class="al">${t}</p>` : `<p>${t}</p>`;
  }).join('');
}

// 押した所に一番近い行を見つけ、段落の頭から終わりまでを返す（e = 段落の終わりの行）
export function paragraph(a, x, y) {
  let k = -1, best = 1e9;
  a.forEach((l, j) => { const dx = Math.max(l.x - x, 0, x - l.x - l.w), dy = Math.max(l.y - y, 0, y - l.y - l.h), d = Math.hypot(dx, dy); if (d < best) { best = d; k = j; } });
  if (k < 0 || best > .045) return null;
  let s = k, e = k; while (s > 0 && !a[s - 1].e && k - s < 40) s--; while (e < a.length - 1 && !a[e].e && e - k < 40) e++;
  const lines = a.slice(s, e + 1); return { lines, text: join(lines) };
}

// 文字入りPDFの文字のまとまり（1字ずつのことも多い）を、となり合うものどうしで行にまとめる
export function merge(b) {
  const o = [];
  for (const x of b) {
    const l = o.at(-1), z = l && (x.v ? Math.max(l.z, x.w) : Math.max(l.z, x.h));
    const same = l && l.v === x.v && (x.v
      ? Math.abs(l.x + l.w / 2 - x.x - x.w / 2) < z * .5 && x.y > l.y + l.h - z * .5 && x.y - l.y - l.h < z * 1.2
      : Math.abs(l.y + l.h / 2 - x.y - x.h / 2) < z * .5 && x.x > l.x + l.w - z * .5 && x.x - l.x - l.w < z * 1.2);
    if (same) { const X = Math.min(l.x, x.x), Y = Math.min(l.y, x.y); l.w = Math.max(l.x + l.w, x.x + x.w) - X; l.h = Math.max(l.y + l.h, x.y + x.h) - Y; l.x = X; l.y = Y; l.t += x.t; }
    else o.push({ x: x.x, y: x.y, w: x.w, h: x.h, t: x.t, v: !!x.v, z: x.v ? x.w : x.h });
  }
  return o;
}

export function asker(C) {
  const { dlg, shut, toast, rd } = C, book = () => C.cur();
  let ctl = null, run = 0;

  // ページの行（場所と文字）。文字入りPDFはその文字、画像だけのPDFは端末の中の文字認識。どちらもなければ null
  async function lines(P, id, i, say) {
    const own = await pageText(P, i).catch(() => '');
    if (own.length > 5) { const b = await textBoxes(P, i).catch(() => []); if (b.length) return order(merge(b)).map(l => ({ x: l.x, y: l.y, w: l.w, h: l.h, t: l.t, e: l.end ? 1 : 0 })); }
    const a = await S.getLines(id, i); if (a) return a;
    if (!await O.has()) return null;
    say('このページの文字を読み取っています…'); await C.readPage(i, 'here', say); return await S.getLines(id, i) ?? [];
  }
  // 文字がないときは、押した所に赤い丸をつけたページの画像をAIに見せる
  async function marked(P, i, x, y) {
    const cv = await draw(P, i, 1150), g = cv.getContext('2d'), r = Math.max(14, cv.width * .025);
    g.strokeStyle = '#e0241b'; g.lineWidth = Math.max(4, r * .28); g.beginPath(); g.arc(x * cv.width, y * cv.height, r, 0, Math.PI * 2); g.stroke();
    const d = cv.toDataURL('image/jpeg', .78); free(cv); return d.split(',')[1];
  }
  function ring(e) { const o = document.createElement('i'); o.className = 'holdr'; o.style.left = e.clientX + 'px'; o.style.top = e.clientY + 'px'; $('reader').append(o); setTimeout(() => o.remove(), 700); }
  const end = () => { run++; ctl?.abort(); ctl = null; rd.setAsk([]); };

  async function hold(h, e) {
    const b = book(), P = C.pdf(); if (!b || !P || $('dlg').open) return; const i = h.d._l.i, me = ++run; ring(e);
    const body = dlg(`${i + 1}ページ：AIに聞く`, '<div class="ask"><p class="sub" id="aSay">段落を探しています…</p></div>', end), box = body.firstChild;
    const say = s => { const p = $('aSay'); if (p && run === me) p.textContent = s; }, alive = () => run === me && box.isConnected;
    let a; try { a = await lines(P, b.id, i, say); } catch (x) { if (alive()) say(x.message); return; } if (!alive()) return;
    const q = { title: b.title, author: b.author || '' };
    if (a) {
      const p = paragraph(a, h.x, h.y); if (!p) return void say('ここには文字が見つかりませんでした。文字のある所を長押ししてください。');
      rd.setAsk(p.lines.map(l => ({ p: i, x: l.x - .003, y: l.y - .003, w: l.w + .006, h: l.h + .006 })));
      q.text = p.text; q.page = join(a);
    } else {
      say('ページの画像を用意しています…'); q.img = await marked(P, i, h.x, h.y); if (!alive()) return;
    }
    box.innerHTML = `${q.text ? `<blockquote class="aq" tabindex="0">${esc(q.text)}</blockquote>` : '<p class="sub">赤い丸をつけた辺りの段落を、AIが画像から読んで説明します。</p>'}<div id="aLog"></div><div id="aFt"></div><p class="sub ay" id="aY"></p>`;
    const turns = []; let yen = 0;
    // 答えの下のボタンと入力欄。隠しておいて後から出すと、iPhoneで中の文字だけ描かれないことがあるので、答えが出そろって画面が落ち着いてから新しく作る
    const foot = () => requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!alive() || ctl) return; const d = document.createElement('div'); d.innerHTML = '<div class="acts" id="aActs"><button type="button" data-k="easy">もっとやさしく</button><button type="button" data-k="eg">例えで</button><button type="button" data-k="copy">コピー</button></div><form id="aF" class="af"><input id="aQ" enterkeyhint="send" placeholder="ここについて聞く（例：なぜそう言えるの？）" aria-label="ここについて聞く" maxlength="400"><button class="primary">聞く</button></form>'; $('aFt').replaceChildren(d);
      $('aF').onsubmit = ev => { ev.preventDefault(); const v = $('aQ').value.trim(); if (!v) return; $('aQ').blur(); ask('q', v); };
      for (const t of [120, 600]) setTimeout(() => { if (!d.isConnected) return; d.style.transform = 'translateZ(0)'; requestAnimationFrame(() => requestAnimationFrame(() => { d.style.transform = ''; })); }, t);   // 念のため、もう一度描かせる
    }));
    const ask = async (next, text) => {
      if (!alive() || ctl) return; const log = $('aLog'), out = document.createElement('div'); out.className = 'aa';
      if (turns.length) { turns.at(-1).next = next; turns.at(-1).q = text; log.insertAdjacentHTML('beforeend', `<p class="you">${esc(next === 'easy' ? 'もっとやさしく' : next === 'eg' ? '例えで' : text)}</p>`); }
      out.innerHTML = '<p class="sub wait">考えています…</p>'; log.append(out); out.scrollIntoView({ block: 'nearest' }); $('aFt').replaceChildren();
      let s = '', c = ctl = new AbortController();
      try {
        const r = await C.stream({ action: 'explain', ...q, turns: turns.map(t => ({ a: t.a, next: t.next, q: t.q })) }, t => { if (!alive()) return; s += t; out.innerHTML = fmt(s); }, c.signal);
        if (!alive()) return; turns.push({ a: s }); yen += r.yen || 0; if (r.cut) out.insertAdjacentHTML('beforeend', '<p class="sub">（長いので途中までです）</p>');
        $('aY').textContent = yen ? `ここまで約${yen < 1 ? yen.toFixed(1) : Math.round(yen)}円` : '';
      } catch (x) { if (!alive()) return; out.innerHTML = `<p class="err">${esc(x.message)}</p><button data-k="again">もう一度</button>`; out._retry = [next, text]; if (turns.length) delete turns.at(-1).next; }
      finally { if (ctl === c) ctl = null; }
      if (alive() && turns.length) foot();
    };
    box.onclick = async ev => {
      const g = ev.target.closest('.aq'); if (g) return void g.classList.toggle('open');
      const t = ev.target.closest('button'); if (!t) return; const k = t.dataset.k;
      if (k === 'again') { const o = t.parentNode, [n, x] = o._retry; if (o.previousElementSibling?.classList.contains('you')) o.previousElementSibling.remove(); o.remove(); return ask(n, x); }
      if (k === 'copy') { const s = turns.map(x => x.a).join('\n\n'); try { await navigator.clipboard.writeText(s); toast('コピーしました'); } catch { toast('コピーできませんでした', 1); } return; }
      if (k === 'easy' || k === 'eg') ask(k);
    };
    ask();
  }
  // 初めて本を開いたときに1回だけ、使い方を知らせる
  function holdTip() { if (S.cfg.get('holdTip', 0) || !C.rs().hold || C.rs().hold === 'none') return; S.cfg.set('holdTip', 1); setTimeout(() => toast('わからない段落を長押しすると、AIがかみくだいて説明します'), 2500); }
  return { hold, holdTip, end };
}
