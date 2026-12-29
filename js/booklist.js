// NotionのBook Listに登録する画面。項目（Category・Scoreなど）と Thoughts の質問は、Book List そのものから読む。
// 読み書きは Booklip の関数 book-clip を使う。Notionにもう入っている内容は、ここで直した所だけ書きかえる
import * as S from './store.js';
const FN = 'book-clip', TPL = 'eee0a18a-852f-489f-87d5-5f10559bf510', MINE = '自炊';   // TPL = Book List のテンプレート（New Book）
const QS = [['💡', 'この本、どう思う？'], ['📝', 'この本を読んで、今までの自分に足りなかった何かに気付いた？'], ['📝', 'Pointsをもう一度読んで感じたこと。'], ['📝', '本の内容を振り返って、自分にとって一番刺さった箇所はどこか？'], ['📝', 'この本を読んだ後、どう行動を変えていくか？'], ['🗣', '知り合いにこの本を紹介するならなんて話す？']].map(([icon, q]) => ({ icon, q, answer: '' }));
const KEYS = ['title', 'author', 'year', 'categories', 'score', 'finish', 'app', 'pause', 'count'], flat = v => Array.isArray(v) ? [...v].sort().join('\n') : typeof v === 'boolean' ? String(v) : String(v ?? '').trim(), qk = q => q.replace(/\s/g, '');
const EMPTY = { title: '', author: '', year: '', categories: [], score: '', finish: '', app: '', pause: false, count: '', cover: '' };
// Notionの1段落は1900字まで。長い段落は文の切れ目で分ける
const para = t => t.split('\n').map(p => p.length <= 1800 ? p : (p.match(/[\s\S]{1,1700}(?:[。！？]|$)|[\s\S]{1,1700}/g) ?? [p]).join('\n')).join('\n');

export function bookList(C) {
  const { $, esc, api: call, dlg, shut, toast, cfg, norm, day, md, mins } = C, api = b => call(b, FN);
  async function form0() {   // 新しい本のときの、選択肢と質問（1日1回だけ読み直す）
    const c = cfg.get('bl', null); if (c && Date.now() - c.at < 864e5) return c;
    const get = p => Promise.all([api({ action: 'bookInfo', pageId: p }), api({ action: 'questions', pageId: p })]);
    try { const [i, q] = await get(TPL).catch(async x => { console.warn('template', x); const r = await api({ action: 'books' }); if (!r.books[0]) throw x; return get(r.books[0].id); }); const n = { at: Date.now(), options: i.options, qs: q.questions.map(({ q, icon }) => ({ q, icon, answer: '' })) }; cfg.set('bl', n); return n; }
    catch (e) { if (c) return c; throw e; }
  }
  async function open(id) {
    const b = S.book(id), ms = S.marks(id), sec = C.pace(b).sec, txt = ms.filter(m => m.text), wait = ms.length - txt.length, fresh = txt.filter(m => !m.sent).length;
    const draft = b.note?.v === 2 ? b.note : { info: {}, ans: {} };
    let to = null, base = null, v0 = null, opt = null, qs = [], desc = '', dead = false, busy = false, done = false, turn = 0, cats = [], score = '';
    const typed = { ...draft.ans };   // 書いた答え（まだ保存していない分）。登録先を変えても残す
    const el = dlg('Book Listに登録', `<p class="sub">線 ${ms.length}本${sec ? '・読んだ時間 ' + mins(sec) : ''}${b.noteAt ? '・' + md(b.noteAt) + 'に登録ずみ' : ''}</p>
      <h3>登録先</h3><div class="pick" id="nB"><p class="sub">${b.notion ? 'Book Listにある、この本のページに書きます。' : 'Book Listを調べています…'}</p></div>${b.notion ? '' : '<input id="nQ" type="search" placeholder="Book Listの中を書名で探す" aria-label="Book Listの中を書名で探す" style="margin-top:8px">'}
      <div id="nF"></div><p class="err" id="nE" role="alert"></p><div class="stF"><button class="primary grow" data-k="save" disabled>Book Listに登録</button></div>`, () => keep());
    const err = m => { if (!dead) $('nE').textContent = m; };
    const read = () => { if (!$('nT')) return null; const g = k => el.querySelector(`[data-f=${k}]`); return { title: g('title').value.trim(), author: g('author').value.trim(), year: g('year').value, categories: cats, score, finish: g('finish').value, app: g('app').value, pause: g('pause').checked, count: g('count').value }; };
    const answers = () => { el.querySelectorAll('[data-q]').forEach(t => { const q = qs[t.dataset.q], a = t.value.trim(); if (a !== q.answer.trim()) typed[q.q] = a; else delete typed[q.q]; }); return typed; };
    const keep = () => { dead = true; if (done || !v0) return; const v = read(), info = {}; for (const k of KEYS) if (flat(v[k]) !== flat(v0[k])) info[k] = v[k]; answers(); const n = Object.keys(info).length || Object.keys(typed).length ? { v: 2, page: to.id ?? 'new', info, ans: { ...typed } } : null; if (JSON.stringify(n) !== JSON.stringify(S.book(id)?.note ?? null)) S.save('book', id, { note: n }); };

    async function load(t) {
      if ($('nT')) answers(); to = t; v0 = null; const my = ++turn, btn = el.querySelector('[data-k=save]'); btn.disabled = true; err(''); $('nF').innerHTML = '<p class="sub">項目を読んでいます…</p>';
      const fin = b.finished ? day(b.finished) : ''; let v;
      try {
        if (t.id) {
          const [i, q] = await Promise.all([api({ action: 'bookInfo', pageId: t.id }), api({ action: 'questions', pageId: t.id }).catch(x => { if (/設問/.test(x.message)) return { questions: [] }; throw x; })]);
          if (dead || my !== turn) return; base = { ...EMPTY, ...i.info }; opt = i.options; qs = q.questions;
          v = { ...base, author: base.author || b.author || '', year: base.year || +(b.issued || '').slice(0, 4) || '', app: base.app || MINE, finish: base.finish || fin }; if (base.count === '' && v.finish) v.count = 1;
        } else {
          let f; try { f = await form0(); } catch (x) { console.warn(x); f = { options: { app: [MINE], score: [1, 2, 3, 4, 5].map(n => '☆'.repeat(n)), category: [] }, qs: QS }; err('Book Listの項目を読めなかったので、Categoryは選べません：' + x.message); }
          if (dead || my !== turn) return; base = { ...EMPTY }; opt = f.options; qs = f.qs.map(q => ({ ...q }));
          v = { ...EMPTY, title: b.title, author: b.author || '', year: +(b.issued || '').slice(0, 4) || '', app: MINE, finish: fin, count: fin ? 1 : '' };
        }
      } catch (x) { if (!dead && my === turn) { $('nF').innerHTML = '<div class="acts"><button data-k="retry">もう一度読む</button></div>'; err(x.message); } return; }
      v0 = { ...v }; if (draft.page === (t.id ?? 'new') || draft.page === 'new' && b.notion) Object.assign(v, draft.info);
      draw(v); btn.disabled = false;
      if (!t.id) look(my);
    }
    // 新しい本は、空いている著者・出版年を本の検索（無料）で補う
    async function look(my) {
      try { const r = await api({ action: 'searchBooks', q: b.title }), k = norm(b.title), h = r.items.find(x => { const a = norm(x.title); return a && (a.includes(k) || k.includes(a)); }); if (!h || dead || my !== turn) return; desc = h.description || '';
        for (const [f, x] of [['author', h.author], ['year', h.year]]) { const e = el.querySelector(`[data-f=${f}]`); if (x && e && !e.value.trim()) { e.value = x; v0[f] = String(x); } } } catch (x) { console.warn('look', x); }
    }
    const chips = () => { $('nCs').textContent = cats.length ? cats.join('・') : '未選択'; $('nC').innerHTML = (opt.category ?? []).map((c, i) => `<button data-cat="${i}" aria-pressed="${cats.includes(c)}" class="${cats.includes(c) ? 'on' : ''}">${esc(c)}</button>`).join(''); };
    function draw(v) {
      cats = [...(v.categories ?? [])]; score = v.score || ''; const a = [...new Set([...(opt.app ?? []), v.app].filter(Boolean))], again = base.finish && b.finished && day(b.finished) !== base.finish;
      $('nF').innerHTML = `<h3 id="nT">項目</h3><label>Title<input data-f="title" value="${esc(v.title)}"></label>
        <details class="how cat"><summary><span>Category<small id="nCs"></small></span></summary><div class="chs" id="nC"></div></details>
        <label>Score</label><div class="seg" id="nS">${(opt.score ?? []).map(s => `<button data-star="${esc(s)}" aria-pressed="${s === score}" class="${s === score ? 'on' : ''}">${esc(s)}</button>`).join('')}</div>
        <div class="two"><label>Finish Day<input type="date" data-f="finish" value="${esc(v.finish)}"></label><label>Book App<select data-f="app"><option value=""></option>${a.map(x => `<option ${x === v.app ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label></div>
        ${again ? `<p class="sub">Book Listでは${esc(base.finish.replace(/-/g, '/'))}に読了ずみです。</p><div class="acts"><button data-k="again">${md(b.finished)}に読み直したことにする（回数＋1）</button></div>` : ''}
        <label class="sw"><span>pause</span><input type="checkbox" data-f="pause" ${v.pause ? 'checked' : ''}></label>
        <div class="two"><label>回数<input type="number" inputmode="numeric" min="0" data-f="count" value="${esc(v.count)}"></label><label>出版年<input type="number" inputmode="numeric" data-f="year" value="${esc(v.year)}"></label></div>
        <label>著者<input data-f="author" value="${esc(v.author)}"></label>
        <p class="sub">Coverは、${base.cover ? 'Book Listに入っているものをそのまま使います。' : 'Deepreaderの表紙を入れます。'}</p>
        <h3>Thoughts</h3>${b.question ? `<p class="sub">読む目的：${esc(b.question)}</p>` : ''}${qs.length ? qs.map((q, i) => `<div class="tq2"><label>${esc(q.icon)} ${esc(q.q)}<textarea data-q="${i}">${esc(typed[q.q] ?? q.answer)}</textarea></label>${txt.length ? `<div class="row"><button class="link" data-h="${i}">書くきっかけをもらう</button><button class="link" data-d="${i}">下書きを作る</button></div><div id="nH${i}"></div>` : ''}</div>`).join('') + `<p class="sub">空欄のままでも登録できます。${txt.length ? 'きっかけと下書きは、線を引いた所をもとにAIが作ります（1回1〜2円）。' : ''}</p>` : '<p class="sub">このページには、Thoughtsの質問がありません。</p>'}
        <h3>Points</h3><p class="sub">${fresh ? `線を引いた文${fresh}本を入れます（ページ番号とメモつき）。` : txt.length ? '線を引いた文は、もう全部入っています。' : '線を引いた文はありません。'}${wait ? `まだ文字になっていない線が${wait}本あり、今回は入りません。` : ''}</p>
        <h3>Keyword</h3>${txt.length ? '<label class="sw"><span>Pointsから大事な言葉をAIに選んでもらう<small>1〜3個。1回1〜2円</small></span><input type="checkbox" id="nK"></label>' : '<p class="sub">線を引いた本だけ、AIに選んでもらえます。</p>'}`;
      chips();
    }
    const pts = () => txt.map(m => `・p.${C.label(b, m.page)} ${m.text}${m.memo ? '\n  💭 ' + m.memo : ''}`).join('\n').slice(0, 20000);
    async function ai(t, i, kind) {
      const a = el.querySelector(`[data-q="${i}"]`), h = $('nH' + i), w = t.textContent; if (kind === 'draft' && a.value.trim() && !t.dataset.ok) { t.dataset.ok = 1; t.textContent = 'もう一度押すと、今の文を書きかえます'; return; }
      delete t.dataset.ok; t.disabled = true; t.textContent = '考えています…'; const my = turn, old = a.value;
      try { const r = await api({ action: kind, q: qs[i].q, book: b.title, points: pts(), current: a.value, answers: qs.map((q, n) => ({ q: q.q, text: n === i ? '' : el.querySelector(`[data-q="${n}"]`)?.value ?? '' })) }); if (kind === 'draft' && dead && my === turn) { const n = S.book(id)?.note ?? { v: 2, page: to.id ?? 'new', info: {}, ans: {} }; if (r.text) S.save('book', id, { note: { ...n, ans: { ...n.ans, [qs[i].q]: r.text } } }); return; } if (dead || my !== turn) return;
        if (kind === 'hint') h.innerHTML = `<ul class="hn">${r.hints.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`; else if (a.value !== old) h.innerHTML = `<p class="sub">書いている途中だったので、下書きは下に出します。</p><p>${esc(r.text)}</p>`; else a.value = r.text; }
      catch (x) { if (!dead && my === turn) h.innerHTML = `<p class="err">${esc(x.message)}</p>`; } if (!dead && my === turn) { t.disabled = false; t.textContent = kind === 'hint' ? '書くきっかけをもらう' : '下書きを作る'; }
    }
    // 途中で失敗しても、もう一度押せば残りから続ける
    async function save(btn) {
      const v = read(); answers(); const want = { ...typed }, kw = $('nK')?.checked; if (!v.title) return err('Titleを入れてください');
      busy = true; btn.disabled = true; btn.textContent = '登録しています…'; err(''); const say = [];
      try {
        if (!to.id) {
          const { book } = await api({ action: 'newBook', title: v.title, author: v.author, year: +v.year || '', app: v.app, finishDay: v.finish, description: desc });
          to = { id: book.id, url: book.url }; base = { ...EMPTY, title: v.title, author: v.author, year: +v.year || '', app: v.app, finish: v.finish }; await S.save('book', id, { notion: to.id, url: to.url });
        } else if (b.notion !== to.id) await S.save('book', id, { notion: to.id, ...(to.url || base.url ? { url: to.url || base.url } : {}) });
        const up = {}; for (const k of KEYS) if (flat(v[k]) !== flat(base[k])) up[k] = v[k]; if (Object.keys(up).length) { await api({ action: 'updateBook', pageId: to.id, info: up }); Object.assign(base, up); }
        if (!base.cover) { const c = await C.coverOf(id); if (c) try { const f = new FormData(); f.append('action', 'uploadCover'); f.append('pageId', to.id); f.append('file', await (await fetch(c)).blob(), 'cover.jpg'); await api(f); base.cover = 'ok'; } catch (x) { console.warn('cover', x); say.push('表紙は入りませんでした'); } }
        const full = Object.entries(want).filter(([, a]) => a); if (Object.values(want).some(a => !a)) say.push('空にした答えは、Notionに前の文が残っています');
        if (full.length) {
          let q = []; for (let n = 0; n < 3 && !q.length; n++) { if (n) await new Promise(o => setTimeout(o, 1500)); q = await api({ action: 'questions', pageId: to.id }).then(r => r.questions, x => { if (/設問/.test(x.message)) return []; throw x; }); }
          const hit = [], miss = []; for (const [k, a] of full) { const x = q.find(y => qk(y.q) === qk(k)); x ? hit.push({ id: x.id, text: para(a) }) : miss.push(k); }
          if (hit.length) await api({ action: 'saveAnswers', answers: hit }); for (const [k, a] of full) if (!miss.includes(k)) { delete typed[k]; const x = qs.find(y => y.q === k); if (x) x.answer = a; }
          if (miss.length) throw new Error(`ほかは登録できましたが、「${miss[0]}」の欄がNotionのページに見つからず、答えを入れられませんでした。文はここに残しています`);
        }
        const L = S.marks(id).filter(m => m.text && !m.sent); for (let i = 0; i < L.length; i += 40) { const g = L.slice(i, i + 40); await api({ action: 'save', pageId: to.id, clips: g.map(m => ({ quote: m.text, points: m.memo || '', note: `p.${C.label(b, m.page)}` })) }); for (const m of g) await S.save('mark', m.id, { sent: true }); }
        if (kw) try { const r = await api({ action: 'keywords', pageId: to.id, book: v.title }); if (!r.keywords.length) say.push('新しいKeywordは見つかりませんでした'); } catch (x) { console.warn('kw', x); say.push('Keywordは入りませんでした'); }
        done = true; await S.save('book', id, { noteAt: Date.now(), note: null }); if (!dead) shut(); C.renderShelf(); toast('Book Listに登録しました' + (say.length ? `（${say.join('。')}）` : ''));
      } catch (x) { console.error(x); err(x.message); if (dead) toast('Book Listに登録できませんでした：' + x.message, 1); else { btn.disabled = false; btn.textContent = 'もう一度登録する'; } }
      busy = false;
    }
    el.onclick = e => {
      const t = e.target.closest('button'); if (!t || busy) return; const d = t.dataset;
      if (d.b) { $('nB').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === t)); return void load(d.b === 'new' ? {} : { id: d.b, url: d.u }); }
      if (d.star) { score = score === d.star ? '' : d.star; $('nS').querySelectorAll('button').forEach(x => { const on = x.dataset.star === score; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); }); }
      if (d.cat) { const c = opt.category[d.cat]; cats = cats.includes(c) ? cats.filter(x => x !== c) : [...cats, c]; chips(); }
      if (d.k === 'again') { el.querySelector('[data-f=finish]').value = day(b.finished); el.querySelector('[data-f=count]').value = (+base.count || 1) + 1; t.disabled = true; }
      if (d.h) ai(t, +d.h, 'hint'); if (d.d) ai(t, +d.d, 'draft'); if (d.k === 'retry') load(to); if (d.k === 'save') save(t);
    };
    async function find(q, auto) {
      const r = await api({ action: 'books', q }); if (dead) return; const key = norm(b.title), like = r.books.filter(x => { const k = norm(x.title); return k && (k.includes(key) || key.includes(k)); }), oth = r.books.filter(x => !like.includes(x)).slice(0, auto ? 4 : 8);
      $('nB').innerHTML = `<button data-b="new">新しいページを作る</button>` + [...like, ...oth].map(x => `<button data-b="${esc(x.id)}" data-u="${esc(x.url)}">「${esc(x.title)}」に書く${x.app || x.finish ? `<br><small class="sub">${esc([x.app, x.finish && x.finish + ' 読了'].filter(Boolean).join('・'))}</small>` : ''}</button>`).join('');
      if (auto) (like.length === 1 ? $('nB').children[1] : like.length ? null : $('nB').children[0])?.click(); else if (to) [...$('nB').children].find(x => x.dataset.b === (to.id ?? 'new'))?.classList.add('on');
    }
    if (b.notion) return load({ id: b.notion, url: b.url });
    $('nQ').onchange = () => { const q = $('nQ').value.trim(); if (q && !busy) find(q).catch(x => err(x.message)); };
    try { await find(b.title.split(/[\s　:：―—(（【]/)[0].slice(0, 12), true); } catch (x) { if (!dead) { $('nB').innerHTML = '<button data-b="new">新しいページを作る</button>'; err(x.message); } }
  }
  return { open };
}
