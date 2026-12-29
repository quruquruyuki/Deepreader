// 読んだ記録：週・月・年。本ごとに、いつからいつまで何日かけて読んだかを出す
import * as S from './store.js';
const D = 864e5, noon = t => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12).getTime(); }, gap = (a, z) => Math.round((noon(z) - noon(a)) / D), add = (t, n) => { const d = new Date(noon(t)); d.setDate(d.getDate() + n); return d.getTime(); };
// その本を読み始めた日・最後（読了）の日・日数・読んだ日
export function span(b, ss = S.sessions(b.id)) {
  const t = ss.map(s => s.start), done = b.status === 'done' && b.finished; if (!t.length && !b.started && !done) return null;
  let a = b.startedSet ? b.started : Math.min(...t, b.started || Infinity, ...(t.length || b.started ? [] : [b.finished])), z = done ? b.finished : Math.max(...t, a); if (z < a) z = a; a = noon(a); z = noon(z);
  const on = new Map(); let sec = 0; for (const s of ss) { const k = noon(s.start); if (k < a || k > z) continue; on.set(k, (on.get(k) || 0) + s.sec); sec += s.sec; }   // 期間の外（読み直しなど）は数えない
  return { a, z, done: !!done, n: gap(a, z) + 1, on, sec, only: !t.length && !b.started };
}
export function log({ esc, mins, cfg, cover, box }) {
  let off = 0;
  const f = (t, y) => { const d = new Date(t); return `${y ? d.getFullYear() + '年' : ''}${d.getMonth() + 1}月${d.getDate()}日`; }, yr = t => new Date(t).getFullYear();
  const say = (b, s) => {
    const y = yr(s.a) !== yr(Date.now()) || yr(s.a) !== yr(s.z), rd = s.on.size, tail = `${rd ? `・読んだ日 ${rd}日` : ''}${s.sec ? `・合計 ${mins(s.sec)}` : ''}`;
    return s.only ? `${f(s.z, y)} 読了` : s.done ? `${f(s.a, y)}〜${f(s.z, y)}　<b>${s.n}日で読了</b>${tail}` : `${f(s.a, y)}から　<b>${gap(s.a, Date.now()) + 1}日目</b>・${Math.round((b.page + 1) / b.pages * 100)}%${tail}`;
  };
  function range(m) {
    const n = new Date(); if (m === 'w') { const z = add(Date.now(), off * 7); return { a: add(z, -6), z, t: off ? `${f(add(z, -6))}〜${f(z)}` : 'この7日間' }; }
    if (m === 'm') { const d = new Date(n.getFullYear(), n.getMonth() + off, 1, 12), z = new Date(d.getFullYear(), d.getMonth() + 1, 0, 12); return { a: d.getTime(), z: z.getTime(), t: `${d.getFullYear()}年${d.getMonth() + 1}月` }; }
    const y = n.getFullYear() + off; return { a: new Date(y, 0, 1, 12).getTime(), z: new Date(y, 11, 31, 12).getTime(), t: `${y}年` };
  }
  const TOP = 5; let more = false;   // 「本ごと」は、最近読んだ5冊だけ出しておく。押すと全部
  function draw() {
    const bs = S.books(), all = S.sessions(), m = cfg.get('per', 'm'), R = range(m), N = gap(R.a, R.z) + 1, today = noon(Date.now()); if (!bs.length) { box.innerHTML = box._h = ''; return; }
    const by = new Map(), per = new Map(); for (const s of all) { const k = noon(s.start); if (k < R.a || k > R.z) continue; const o = by.get(k) ?? { sec: 0, b: new Map() }; o.sec += s.sec; o.b.set(s.book, (o.b.get(s.book) || 0) + s.sec); by.set(k, o); }
    for (const s of all) (per.get(s.book) ?? per.set(s.book, []).get(s.book)).push(s);
    const list = bs.map(b => ({ b, s: span(b, per.get(b.id) ?? []) })).filter(x => x.s && x.s.a <= R.z && x.s.z >= R.a).sort((x, y) => x.s.a - y.s.a || x.s.z - y.s.z), tot = [...by.values()].reduce((q, o) => q + o.sec, 0), fin = list.filter(x => x.s.done && x.s.z >= R.a && x.s.z <= R.z), avg = fin.filter(x => !x.s.only), id = new Map(bs.map(b => [b.id, b]));
    const thumb = b => b ? cover(b) : '';
    let top = '';
    if (m === 'w') { const mx = Math.max(600, ...[...by.values()].map(o => o.sec)); top = `<div class="week">${Array.from({ length: 7 }, (_, i) => { const t = add(R.a, i), v = by.get(t)?.sec || 0; return `<div>${v >= 60 ? Math.round(v / 60) + '分' : ''}<i class="${v ? '' : 'z'}" style="height:${v ? Math.max(4, v / mx * 64) : 2}px"></i>${'日月火水木金土'[new Date(t).getDay()]}</div>`; }).join('')}</div>`; }
    if (m === 'm') {
      const lead = new Date(R.a).getDay();
      top = `<div class="cal">${[...'日月火水木金土'].map(x => `<b>${x}</b>`).join('')}${'<div class="no"></div>'.repeat(lead)}${Array.from({ length: N }, (_, i) => { const t = add(R.a, i), o = by.get(t), l = o ? [...o.b].sort((x, y) => y[1] - x[1]).map(x => id.get(x[0])).filter(Boolean) : [], end = fin.filter(x => x.s.z === t); for (const x of end) if (!l.includes(x.b)) l.push(x.b); return `<div class="${t === today ? 'td' : ''}${t > today ? ' ft' : ''}"><span>${i + 1}</span><p>${l.slice(0, 2).map(b => `<button data-info="${b.id}" aria-label="${esc(b.title)}">${thumb(b)}${end.some(x => x.b === b) ? '<u>読了</u>' : ''}</button>`).join('')}</p><small>${l.length > 2 ? `ほか${l.length - 2}冊 ` : ''}${o ? mins(o.sec) : ''}</small></div>`; }).join('')}</div>`;
    }
    if (m === 'y') {
      const y = yr(R.a), mo = Array.from({ length: 12 }, () => ({ s: 0, n: 0 })); for (const [t, o] of by) mo[new Date(t).getMonth()].s += o.sec; for (const x of fin) mo[new Date(x.s.z).getMonth()].n++; const mx = Math.max(3600, ...mo.map(x => x.s));
      top = `<div class="year">${mo.map((x, i) => `<button data-mo="${(y - new Date().getFullYear()) * 12 + i - new Date().getMonth()}" aria-label="${i + 1}月を見る"><em>${x.n ? x.n + '冊' : ''}</em><i class="${x.s ? '' : 'z'}" style="height:${x.s ? Math.max(4, x.s / mx * 70) : 2}px"></i>${i + 1}月<small>${x.s ? mins(x.s) : ''}</small></button>`).join('')}</div>`;
    }
    const pos = t => gap(R.a, t) / N * 100, wd = 100 / N, axis = m === 'y' ? Array.from({ length: 12 }, (_, i) => [pos(new Date(yr(R.a), i, 1, 12)), i + 1]) : m === 'm' ? [1, 5, 10, 15, 20, 25, 30].filter(d => d <= N).map(d => [(d - 1) * wd, d]) : Array.from({ length: 7 }, (_, i) => [i * wd, new Date(add(R.a, i)).getDate()]);
    const line = ({ b, s }) => { const a = Math.max(s.a, R.a), z = Math.min(s.z, R.z); return `<span class="ln">${axis.map(([x]) => `<q style="left:${x}%"></q>`).join('')}<i style="left:${pos(a)}%;width:${(gap(a, z) + 1) * wd}%" class="${s.a < R.a ? 'l' : ''}${s.z > R.z ? ' r' : ''}"></i>${[...s.on.keys()].filter(t => t >= R.a && t <= R.z).map(t => `<b style="left:${pos(t)}%;width:${m === 'y' ? `max(${wd}%,2px)` : wd + '%'}"></b>`).join('')}${s.done && s.z >= R.a && s.z <= R.z ? `<u style="left:${Math.min(97, pos(s.z) + wd / 2)}%"></u>` : ''}</span>`; };
    // 新しく読んだ順。この期間に読んだ日のない本（読みかけのまま）は後ろ
    const lastIn = new Map(list.map(x => [x, Math.max(0, ...[...x.s.on.keys()].filter(t => t >= R.a && t <= R.z))])), rows = [...list].sort((x, y) => lastIn.get(y) - lastIn.get(x) || y.s.z - x.s.z), cut = rows.length > TOP + 1 && !more ? rows.slice(0, TOP) : rows;
    const h = `<div class="pr0"><h2>読んだ記録</h2><div class="seg">${[['w', '週'], ['m', '月'], ['y', '年']].map(([k, l]) => `<button data-per="${k}" class="${k === m ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      <div class="pr1"><button data-off="-1" aria-label="前へ">‹</button><b>${R.t}</b><button data-off="1" aria-label="次へ" ${off >= 0 ? 'disabled' : ''}>›</button></div>
      <p class="sub sm">${tot || fin.length ? [`読了 ${fin.length}冊`, `合計 ${mins(tot)}`, `読んだ日 ${by.size}日`, avg.length ? `1冊にかけた日数 平均${Math.round(avg.reduce((q, x) => q + x.s.n, 0) / avg.length)}日` : ''].filter(Boolean).join('　') : 'この期間の記録はありません。'}</p>${top}
      ${list.length ? `<h3 class="bh">本ごと<span>${list.length}冊</span></h3><div class="lg"><div class="ax">${axis.map(([x, l]) => `<span style="left:${x}%">${l}${m === 'y' ? '月' : ''}</span>`).join('')}</div>${cut.map(x => `<button class="lr" data-info="${x.b.id}"><span class="lc">${thumb(x.b)}</span><span class="lt"><strong>${esc(x.b.title)}</strong>${line(x)}<small>${say(x.b, x.s)}</small></span></button>`).join('')}</div>${rows.length > TOP + 1 ? `<button class="link more" data-more>${more ? `最近の${TOP}冊だけにする` : `ほかの${rows.length - TOP}冊も見る`}</button>` : ''}<p class="sub key"><i class="k1"></i>読んだ日　<i class="k2"></i>読み始めから終わりまで　<i class="k3"></i>読了</p>` : ''}`;
    if (box._h !== h) { box._h = h; box.innerHTML = h; }
  }
  box.addEventListener('click', e => {
    const d = e.target.closest('button')?.dataset; if (!d) return;
    if ('more' in d) { more = !more; e.stopPropagation(); draw(); if (!more) box.querySelector('.bh')?.scrollIntoView({ block: 'nearest' }); return; } more = false;
    if (d.per) { cfg.set('per', d.per); off = 0; } else if (d.off) off = Math.min(0, off + +d.off); else if (d.mo) { if (+d.mo > 0) return; cfg.set('per', 'm'); off = +d.mo; } else return; e.stopPropagation(); draw();
  });
  return { draw, say };
}
