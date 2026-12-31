// Everything lives in this browser's IndexedDB. Nothing is ever sent anywhere.
import { COLOR } from './palette.js';
let db;
const wrap = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
export async function open() {
  const req = indexedDB.open('wardrobe-app', 1);
  req.onupgradeneeded = () => { req.result.createObjectStore('items', { keyPath: 'id' }); req.result.createObjectStore('meta'); };
  db = await wrap(req);
}
function write(store, fn) {
  return new Promise((res, rej) => {
    const tx = db.transaction(store, 'readwrite');
    tx.oncomplete = res; tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error);
    fn(tx.objectStore(store));
  });
}
export const allItems = () => wrap(db.transaction('items').objectStore('items').getAll());
export const putItem = (i) => write('items', (s) => s.put(i));
export const putItems = (list) => write('items', (s) => list.forEach((i) => s.put(i)));
export const deleteItem = (id) => write('items', (s) => s.delete(id));
export const getMeta = async (k, fallback) => (await wrap(db.transaction('meta').objectStore('meta').get(k))) ?? fallback;
export const setMeta = (k, v) => write('meta', (s) => s.put(v, k));

// ---- backup ----------------------------------------------------------------
const toDataUrl = (blob) => new Promise((res, rej) => {
  const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(blob);
});
function toBlob(url) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(url);
  if (!m) return null;
  return new Blob([Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0))], { type: m[1] });
}
export async function makeBackup(items, meta) {
  const head = JSON.stringify({ app: 'wardrobe', version: 1, exportedAt: new Date().toISOString(), meta });
  const parts = [head.slice(0, -1), ',"items":['];
  for (let i = 0; i < items.length; i++) parts.push(i ? ',\n' : '\n', JSON.stringify({ ...items[i], photo: await toDataUrl(items[i].photo) }));
  parts.push('\n]}');
  return new Blob(parts, { type: 'application/json' });
}
const text = (v) => (typeof v === 'string' ? v.slice(0, 60) : '');
const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v);
// Reads a backup file, keeping only the fields the app knows. Throws if it is not one.
export function parseBackup(raw) {
  let d;
  try { d = JSON.parse(raw); } catch { throw new Error('This file is not a wardrobe backup.'); }
  if (d?.app !== 'wardrobe' || !Array.isArray(d.items)) throw new Error('This file is not a wardrobe backup.');
  const items = [];
  for (const i of d.items) {
    const photo = typeof i?.photo === 'string' ? toBlob(i.photo) : null;
    if (!photo || !text(i.id) || !['shirt', 'pant', 'shoe'].includes(i.cat)) continue;
    const item = { id: text(i.id), cat: i.cat, type: text(i.type), fabric: text(i.fabric), pattern: text(i.pattern),
      style: ['formal', 'casual', 'both'].includes(i.style) ? i.style : '', color: COLOR[i.color] ? i.color : '',
      color2: COLOR[i.color2] ? i.color2 : '', guesses: (Array.isArray(i.guesses) ? i.guesses : []).filter((c) => COLOR[c]),
      addedAt: +i.addedAt || Date.now(), updatedAt: +i.updatedAt || 0, photo };
    item.ready = !!(i.ready && item.type && item.fabric && item.pattern && item.style && item.color);
    items.push(item);
  }
  const m = d.meta || {}, votes = {};
  for (const [k, v] of Object.entries(m.votes || {})) {
    if ([1, -1].includes(v?.value) && Array.isArray(v.traits)) votes[k] = { value: v.value, traits: v.traits.filter((t) => typeof t === 'string'), at: +v.at || 0 };
  }
  const worn = (Array.isArray(m.worn) ? m.worn : []).filter((w) => w && isDay(w.date) && text(w.shirt) && text(w.pant))
    .map((w) => ({ date: w.date, ...(Number.isFinite(w.at) && w.at > 0 && w.at < 8e15 ? { at: w.at } : {}), shirt: w.shirt, pant: w.pant, traits: (Array.isArray(w.traits) ? w.traits : []).filter((t) => typeof t === 'string') }));
  const tags = {};
  for (const [k, list] of Object.entries(m.tags || {})) {
    const names = (Array.isArray(list) ? list : []).map((t) => text(t).trim().slice(0, 24)).filter(Boolean);
    if (names.length) tags[k] = [...new Set(names)];
  }
  const mine = {};
  for (const [k, v] of Object.entries(m.mine || {})) if (v && Array.isArray(v.traits)) mine[k] = { shoe: text(v.shoe), at: +v.at || 0, traits: v.traits.filter((t) => typeof t === 'string') };
  const week = {};
  for (const [d, p] of Object.entries(m.week || {})) if (isDay(d) && text(p?.shirt) && text(p?.pant)) week[d] = { shirt: p.shirt, pant: p.pant };
  const rhythm = Array.isArray(m.rhythm) && m.rhythm.length === 7 && m.rhythm.every((r) => ['formal', 'casual', 'all', 'off'].includes(r)) ? m.rhythm : null;
  return { items, votes, worn, tags, mine, week, rhythm, skipped: d.items.length - items.length };
}
