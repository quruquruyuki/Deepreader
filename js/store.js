// 端末の中の保存（IndexedDB）。PDFは4MBずつに分けて入れ、必要な所だけ読む（大きな自炊本でもメモリを使いすぎない）
let dbp;
function open() {
  return dbp ??= new Promise((ok, ng) => {
    const r = indexedDB.open('deepbook', 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore('items', { keyPath: 'id' });   // 本・線・記録（同期する）
      d.createObjectStore('chunks');                     // PDF本体 [本のid, 番号]
      d.createObjectStore('files', { keyPath: 'id' });   // この端末にあるPDFの大きさ
      d.createObjectStore('blobs');                      // 表紙、AIに読ませる切り抜き
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { dbp = null; ng(r.error); };
  });
}
export async function tx(store, mode, fn) {
  const d = await open();
  return new Promise((ok, ng) => {
    const t = d.transaction(store, mode); let v;
    const r = fn(t.objectStore(store));
    if (r) r.onsuccess = () => { v = r.result; };
    t.oncomplete = () => ok(v);
    t.onerror = t.onabort = () => ng(t.error || new Error('保存できませんでした'));
  });
}
export const get = (s, k) => tx(s, 'readonly', o => o.get(k));
export const keys = (s, r) => tx(s, 'readonly', o => o.getAllKeys(r));
export const all = s => tx(s, 'readonly', o => o.getAll());
export const put = (s, v, k) => tx(s, 'readwrite', o => k === undefined ? o.put(v) : o.put(v, k));
export const del = (s, k) => tx(s, 'readwrite', o => o.delete(k));

const CH = 4 * 1024 * 1024;
export async function saveFile(id, file, onProgress) {
  await dropFile(id);
  const n = Math.ceil(file.size / CH);
  try {
    for (let i = 0; i < n; i++) {
      const buf = await file.slice(i * CH, (i + 1) * CH).arrayBuffer();
      if (buf.byteLength !== Math.min(CH, file.size - i * CH)) throw new Error('ファイルを最後まで読めませんでした');
      await put('chunks', buf, [id, i]);
      onProgress?.((i + 1) / n);
    }
    await put('files', { id, size: file.size });
  } catch (e) {
    await dropFile(id).catch(() => {});
    throw e?.name === 'QuotaExceededError' ? new Error('iPadの空きが足りません。読み終えた本のPDFを消してから、もう一度入れてください') : e;
  }
}
export async function dropFile(id) {
  await del('files', id);
  await del('chunks', IDBKeyRange.bound([id, 0], [id, Infinity]));
}
// PDFの一部分を読む関数を作る
export function fileReader(id, size) {
  const cache = new Map();
  const chunk = i => {
    if (!cache.has(i)) {
      cache.set(i, get('chunks', [id, i]).then(b => { if (!b) throw new Error('PDFの一部がありません。入れ直してください'); return new Uint8Array(b); }));
      if (cache.size > 4) cache.delete(cache.keys().next().value);
    }
    return cache.get(i);
  };
  return async (b, e) => {
    e = Math.min(e, size);
    const out = new Uint8Array(e - b);
    for (let i = Math.floor(b / CH); i * CH < e; i++) {
      const c = await chunk(i), s = Math.max(b, i * CH), t = Math.min(e, (i + 1) * CH);
      out.set(c.subarray(s - i * CH, t - i * CH), s - b);
    }
    return out;
  };
}

// ── 同期する記録（メモリに全部のせて使う） ──
export const items = new Map();
let onDirty = () => {};
export const setOnDirty = f => { onDirty = f; };
export async function loadItems() { for (const r of await all('items')) items.set(r.id, r); }
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
const live = k => [...items.values()].filter(r => r.kind === k && !r.data.deleted);
export const books = () => live('book').map(r => ({ id: r.id, ...r.data }));
export const audios = () => live('audio').map(r => ({ id: r.id, ...r.data }));
export const audio = id => { const r = items.get(id); return r && !r.data.deleted ? { id, ...r.data } : null; };
export const folders = () => live('folder').map(r => ({ id: r.id, ...r.data })).sort((a, b) => a.name.localeCompare(b.name, 'ja', { numeric: true }));
export const book = id => { const r = items.get(id); return r && !r.data.deleted ? { id, ...r.data } : null; };
export const marks = b => live('mark').filter(r => r.data.book === b).map(r => ({ id: r.id, ...r.data })).sort((x, y) => x.page - y.page || x.at - y.at);
export const sessions = b => live('session').filter(r => !b || r.data.book === b).map(r => ({ id: r.id, ...r.data }));
export function save(kind, id, patch) {
  const old = items.get(id);
  const r = { id, kind, data: { ...(old?.data ?? {}), ...patch }, updated: Math.max(Date.now(), (old?.updated ?? 0) + 1), dirty: 1 };
  items.set(id, r); onDirty();
  return put('items', r);
}
// 本の記録を、もとの場所ごと空にする。「消した」印だけ残すのは、ほかの端末に消したことを伝えるため（行ごと消すと、ほかの端末から戻ってくる）
export const rowsOf = id => [...items.values()].filter(r => (r.id === id || r.data.book === id));
export async function wipe(id) {
  for (const old of rowsOf(id)) { const r = { id: old.id, kind: old.kind, data: { deleted: true }, updated: Math.max(Date.now(), old.updated + 1), dirty: 1 }; items.set(r.id, r); await put('items', r); }
  onDirty();
}
export const dirtyRows = () => [...items.values()].filter(r => r.dirty).slice(0, 300);
export async function applyRemote(sent, rows) {
  for (const s of sent) { const r = items.get(s.id); if (r && r.updated === s.updated) { r.dirty = 0; await put('items', r); } }
  let changed = false;
  for (const x of rows) {
    const r = items.get(x.id);
    if (r && r.updated >= x.updated) continue;
    const n = { id: x.id, kind: x.kind, data: x.data, updated: x.updated, dirty: 0 };
    items.set(x.id, n); await put('items', n); changed = true;
  }
  return changed;
}
export const cfg = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('db_' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('db_' + k, JSON.stringify(v)); } catch {} },
};

// ページの文字（検索・コピー用。この端末の中だけ） キーは t:本のid:ページ
export const saveText = (id, i, t) => put('blobs', t, `t:${id}:${i}`);
export const saveLines = (id, i, a) => put('blobs', a, `l:${id}:${i}`), getLines = (id, i) => get('blobs', `l:${id}:${i}`);   // 行ごとの場所と文字
export async function texts(id) {
  const r = IDBKeyRange.bound(`t:${id}:`, `t:${id}:\uffff`), d = await open(); const m = new Map();
  await new Promise((ok, ng) => { const q = d.transaction('blobs').objectStore('blobs').openCursor(r); q.onsuccess = () => { const c = q.result; if (!c) return ok(); m.set(+c.key.split(':')[2], c.value); c.continue(); }; q.onerror = () => ng(q.error); });
  return m;
}
// 読み取った文字の大きさ。ai = 場所の記録がない＝AIで読んだページ
export async function textSize() {
  const d = await open(), n = s => { let b = 0; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); b += c < 128 ? 1 : c < 2048 ? 2 : 3; } return b; }, o = { bytes: 0, pages: 0, ai: 0, books: new Set() }, lines = new Set(), t = [];
  await new Promise((ok, ng) => { const q = d.transaction('blobs').objectStore('blobs').openCursor(IDBKeyRange.bound('l:', 't:\uffff')); q.onsuccess = () => { const c = q.result; if (!c) return ok(); const k = c.key; if (k.startsWith('l:')) { lines.add(k.slice(2)); o.bytes += n(JSON.stringify(c.value)); } else if (k.startsWith('t:')) { t.push(k.slice(2)); o.bytes += n(c.value); } c.continue(); }; q.onerror = () => ng(q.error); });
  for (const k of t) { o.pages++; o.books.add(k.split(':')[0]); if (!lines.has(k)) o.ai++; } o.books = o.books.size; return o;
}
export const dropAllTexts = async () => { for (const k of 'tl') await del('blobs', IDBKeyRange.bound(`${k}:`, `${k}:\uffff`)); };
export const dropTexts = async id => { for (const k of 'tl') await del('blobs', IDBKeyRange.bound(`${k}:${id}:`, `${k}:${id}:\uffff`)); };
