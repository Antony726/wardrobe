import { PALETTE, COLOR } from './palette.js';
import { outfits, pickShoe, surprise, learn, traits, pairId, scorePair, planWeek, rankForDay, idle } from './engine.js';
import * as store from './store.js';
import { readPhoto, colorAt } from './photo.js';

// ---- tiny DOM helper: text is always inserted as text, never as HTML --------
function h(tag, props = {}, ...kids) {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'vars') for (const [a, b] of Object.entries(v)) el.style.setProperty(a, b);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(3).filter((x) => x != null && x !== false));
  return el;
}
const $ = (id) => document.getElementById(id);
const ICONS = {
  match: 'M9 4 4 7l2 4 2-1v4h8v-4l2 1 2-4-5-3c-.5 1.3-1.600 2-3 2s-2.500-.7-3-2ZM8 17h8l1 4h-4l-1-2-1 2H7Z',
  closet: 'M12 8a2 2 0 1 1 2-2c0 1.500-2 1.700-2 3.500M12 9.500 3 16v2h18v-2Z',
  heart: 'M12 20S4 15 4 9.300A4.300 4.300 0 0 1 12 7a4.300 4.300 0 0 1 8 2.300C20 15 12 20 12 20Z',
  week: 'M4 6h16v14H4ZM4 10h16M8 3v4M16 3v4M8 14h3M13 14h3', tune: 'M4 8h9M18 8h2M4 16h2M11 16h9M13 5h5v6h-5ZM6 13h5v6H6Z',
  swipe: 'M8 4h11v14H8ZM5 7v14h11', undo: 'M8 5 4 9l4 4M4 9h10a5 5 0 0 1 0 10H9', up: 'M12 19V5M6 11l6-6 6 6',
  more: 'M4 7h16M4 12h16M4 17h16', x: 'M6 6l12 12M18 6 6 18', plus: 'M12 5v14M5 12h14',
  check: 'M5 13l4 4L19 7', shuffle: 'M4 7h3l9 10h4M4 17h3l3-3.300M13 10l3-3h4M18 4.500 20.500 7 18 9.500M18 14.500l2.500 2.500-2.500 2.500',
};
function icon(n) {
  const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.classList.add('icon'); p.setAttribute('d', ICONS[n]); s.append(p); return s;
}

// ---- labels ------------------------------------------------------------------
const CAT = { shirt: 'Shirt', pant: 'Pant', shoe: 'Shoes' }, CATS = { shirt: 'Shirts', pant: 'Pants', shoe: 'Shoes' };
const TYPES = {
  shirt: { 'Formal shirt': 'formal', 'Casual shirt': 'casual', 'T-shirt': 'casual', Polo: 'casual', Kurta: 'both', Overshirt: 'casual', Hoodie: 'casual', Sweater: 'both' },
  pant: { 'Formal trousers': 'formal', Chinos: 'both', Jeans: 'casual', Cargos: 'casual', Joggers: 'casual', 'Linen pants': 'casual', Shorts: 'casual' },
  shoe: { 'Formal shoes': 'formal', Loafers: 'both', Sneakers: 'casual', Boots: 'casual', Sandals: 'casual' },
};
const TYPE_FABRIC = { Jeans: 'Denim', 'Linen pants': 'Linen' };
const FABRICS = { cloth: ['Cotton', 'Linen', 'Denim', 'Polyester', 'Wool', 'Silk', 'Rayon', 'Corduroy', 'Blend'], shoe: ['Leather', 'Suede', 'Canvas', 'Mesh', 'Rubber'] };
const PATTERNS = ['Plain', 'Checked', 'Striped', 'Printed', 'Textured'];
const STYLES = { formal: 'Formal', casual: 'Casual', both: 'Both' };

// ---- state -------------------------------------------------------------------
const S = { week: {}, rhythm: ['off', 'formal', 'formal', 'formal', 'formal', 'formal', 'casual'], weekOff: new Date().getDay() === 0 ? 1 : 0, items: [], votes: {}, worn: [], tags: {}, mine: {}, skips: { date: '', ids: [] }, lastSwipe: null, keepSwiping: false, tagFilter: null, lastBackup: 0, snooze: 0, tab: 'match', view: 'list', mode: 'all', fabric: null, anchor: null, shown: 24, closet: 'shirt', saved: 'likes', installEvent: null };
const day = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (d, n) => { const [y, m, dd] = d.split('-').map(Number); return day(new Date(y, m - 1, dd + n)); };
const dateOf = (d) => new Date(`${d}T12:00`);
const byId = (id) => S.items.find((i) => i.id === id);
const urls = new Map();
const urlOf = (item) => { if (!urls.has(item.id)) urls.set(item.id, URL.createObjectURL(item.photo)); return urls.get(item.id); };
const label = (i) => (i.ready ? `${COLOR[i.color].name}${i.pattern === 'Plain' ? '' : ` ${i.pattern.toLowerCase()}`} ${i.type}` : 'Needs labels');
const ctx = () => ({
  taste: learn([...Object.values(S.votes), ...Object.values(S.mine).map((m) => ({ value: 1, traits: m.traits })), ...S.worn.map((w) => ({ value: 0.5, traits: w.traits }))]),
  worn: S.worn, today: day(), hidden: new Set(Object.keys(S.votes).filter((k) => S.votes[k].value < 0)),
});
// If the user chose shoes for a combination, those win over the suggested pair.
const withShoe = (o) => { const s = byId(S.mine[o.id]?.shoe); return s?.ready ? { ...o, shoe: s } : o; };
const compute = () => outfits(S.items, { ...ctx(), mode: S.mode, fabric: S.fabric, anchor: byId(S.anchor) }).map(withShoe);
const saveVotes = () => store.setMeta('votes', S.votes).catch(storageError);
const saveWeek = () => {
  const old = addDays(day(), -14); for (const d of Object.keys(S.week)) if (d < old) delete S.week[d];
  store.setMeta('week', S.week).catch(storageError);
};
const saveMine = () => store.setMeta('mine', S.mine).catch(storageError);
const saveTags = () => store.setMeta('tags', S.tags).catch(storageError);
const saveWorn = () => store.setMeta('worn', S.worn).catch(storageError);

let toastTimer;
function toast(msg, action, fn) {
  const t = $('toast'); clearTimeout(toastTimer);
  t.replaceChildren(h('span', {}, msg), action ? h('button', { onclick: () => { t.className = ''; fn(); } }, action) : '');
  // A modal dialog covers the page, so the message has to sit inside it while one is open.
  ($('sheet').open ? $('sheet') : document.body).append(t);
  t.className = 'on'; toastTimer = setTimeout(() => (t.className = ''), action ? 6000 : 3500);
}
function storageError(e) {
  console.error(e);
  toast(e?.name === 'QuotaExceededError' ? 'This device is out of storage. Free some space and try again.' : 'Could not save on this device. Private browsing may be blocking storage.');
}

// ---- shared pieces -------------------------------------------------------------
const chip = (text, on, onclick, extra = {}) => h('button.chip', { type: 'button', 'aria-pressed': String(!!on), onclick, ...extra }, text);
const photo = (item, cls = '') => h(`img${cls}`, { src: urlOf(item), alt: label(item), loading: 'lazy', decoding: 'async' });
// Scale colour: red up to 20, orange by 35, yellow by 60, green from 80, blended in between.
const STOPS = [[20, 236, 104, 96], [35, 243, 153, 63], [60, 245, 208, 66], [80, 104, 193, 112]];
function scaleColor(v) {
  if (v <= STOPS[0][0]) return `rgb(${STOPS[0].slice(1).join(' ')})`;
  const i = STOPS.findIndex((s) => v < s[0]);
  if (i < 0) return `rgb(${STOPS.at(-1).slice(1).join(' ')})`;
  const [a, b] = [STOPS[i - 1], STOPS[i]], k = (v - a[0]) / (b[0] - a[0]);
  return `rgb(${[1, 2, 3].map((n) => Math.round(a[n] + (b[n] - a[n]) * k)).join(' ')})`;
}
const tape = (o, big) => { const v = Math.round(o.score); return h('div.tape', { vars: { '--v': `${v}%`, '--m': scaleColor(v) } }, big && h('strong', { 'aria-hidden': 'true' }, String(v)), h('span', {}, o.tier, ' ', h('b', {}, `${v}%`)), h('i')); };
// The two garment colours, used to light the space around an outfit.
const glow = (o) => ({ '--a': COLOR[o.shirt.color].hex, '--b': COLOR[o.pant.color].hex });

// ---- tags the user makes up, such as Office or Wedding ---------------------------
const allTags = () => [...new Set(Object.values(S.tags).flat())].sort((a, b) => a.localeCompare(b));
function toggleTag(id, name) {
  const now = S.tags[id] || [], next = now.includes(name) ? now.filter((t) => t !== name) : [...now, name];
  if (next.length) S.tags[id] = next; else delete S.tags[id];
  saveTags();
}
const tagRow = (o) => h('div.tags', {}, S.mine[o.id] && h('span.tag.own', {}, 'Your combo'), (S.tags[o.id] || []).map((t) => h('span.tag', {}, t)), h('button.addtag', { type: 'button', 'aria-label': `Tag ${label(o.shirt)} with ${label(o.pant)}`, onclick: () => { openOutfit(o); sheet.querySelector('.tagbox').scrollIntoView({ block: 'center' }); } }, icon('plus'), 'Tag'));
function tagEditor(o) {
  const box = h('div.tagbox', { role: 'group', 'aria-label': 'Tags' });
  const paint = (focus) => {
    const mine = S.tags[o.id] || [], names = [...new Set([...allTags(), 'Office', 'Party', 'Travel', 'Festival'])];
    const inp = h('input', { type: 'text', maxlength: 24, 'aria-label': 'New tag', placeholder: 'Your own tag', enterkeyhint: 'done' });
    const add = () => {
      const typed = inp.value.trim().replace(/\s+/g, ' '); if (!typed) return;
      const name = names.find((n) => n.toLowerCase() === typed.toLowerCase()) || typed;
      if (!mine.includes(name)) toggleTag(o.id, name);
      paint(true);
    };
    inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } };
    box.replaceChildren(h('h3', {}, 'Tags'), h('div.chips', {}, names.map((n) => chip(n, mine.includes(n), () => { toggleTag(o.id, n); paint(); }))),
      h('div.other', {}, inp, h('button.btn', { type: 'button', onclick: add }, 'Add tag')));
    if (focus) inp.focus();
  };
  paint(); return box;
}

function garments(o) {
  return h('div.lay', {}, photo(o.shirt, '.top'), photo(o.pant, '.bottom'), o.shoe && photo(o.shoe, '.shoe'));
}
function vote(o, value) {
  const before = S.votes[o.id];
  if (before?.value === value) delete S.votes[o.id];
  else S.votes[o.id] = { value, traits: traits(o.shirt, o.pant), at: Date.now() };
  saveVotes();
  if (value < 0) toast('Hidden. Similar outfits will rank lower.', 'Undo', () => { if (before) S.votes[o.id] = before; else delete S.votes[o.id]; saveVotes(); render(); });
}
const timeOf = (t) => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const wornToday = (o) => S.worn.findIndex((w) => w.date === day() && w.shirt === o.shirt.id && w.pant === o.pant.id);
function toggleWorn(o) {
  const i = wornToday(o);
  if (i >= 0) S.worn.splice(i, 1);
  else { S.worn.push({ date: day(), at: Date.now(), shirt: o.shirt.id, pant: o.pant.id, traits: traits(o.shirt, o.pant) }); toast('Added to your timeline. It will rank lower for two weeks.'); }
  saveWorn();
}
function actions(o, { after, onhide }) {
  const heart = h('button.act', { type: 'button', 'aria-label': 'Like', 'aria-pressed': String(S.votes[o.id]?.value === 1) }, icon('heart'));
  heart.onclick = () => { vote(o, 1); heart.setAttribute('aria-pressed', String(S.votes[o.id]?.value === 1)); after?.(); };
  const wear = h('button.act.wide', { type: 'button', 'aria-pressed': String(wornToday(o) >= 0) });
  const paint = () => { const on = wornToday(o) >= 0; wear.setAttribute('aria-pressed', String(on)); const w = S.worn[wornToday(o)]; wear.setAttribute('aria-label', on ? 'Worn today, tap to undo' : 'Wear today'); wear.replaceChildren(on ? icon('check') : '', on ? (w.at ? timeOf(w.at) : 'Worn') : 'Wear today'); };
  wear.onclick = () => { toggleWorn(o); paint(); after?.(); }; paint();
  return h('div.acts', {}, h('button.act', { type: 'button', 'aria-label': 'Not for me', onclick: () => { vote(o, -1); onhide(); } }, icon('x')), wear, heart);
}
function card(o, hero) {
  const el = h(hero === true ? 'article.card.hero' : 'article.card', { vars: glow(o) },
    h('button.open', { type: 'button', 'aria-label': `Open ${label(o.shirt)} with ${label(o.pant)}`, onclick: () => openOutfit(o) }, garments(o)),
    h('div.info', {}, tape(o, hero === true), h('h3', {}, `${label(o.shirt)} + ${label(o.pant)}`), h('p', {}, o.why[0]), tagRow(o)),
    actions(o, { onhide: () => (hero === true ? render() : el.remove()) }));
  return el;
}

// ---- views -----------------------------------------------------------------------
function banners() {
  const out = [], todo = S.items.filter((i) => !i.ready).length;
  if (todo) out.push(h('div.note', {}, h('p', {}, `${todo} ${todo === 1 ? 'item needs' : 'items need'} labels before matching.`), h('button.btn', { onclick: () => labelQueue(S.items.filter((i) => !i.ready)) }, 'Add labels')));
  if (backupDue()) out.push(h('div.note.tapey', {}, h('p', {}, h('b', {}, 'Weekly backup. '), S.lastBackup ? `Last saved ${ago(S.lastBackup)}.` : 'Your wardrobe exists only on this device.'),
    h('button.btn', { onclick: backup }, 'Save backup'), h('button.link', { onclick: () => { S.snooze = Date.now() + 864e5; store.setMeta('snooze', S.snooze); render(); } }, 'Tomorrow')));
  return out;
}
const WEEK = 7 * 864e5;
const backupDue = () => S.items.length > 0 && Date.now() > S.snooze && Date.now() - (S.lastBackup || Math.min(...S.items.map((i) => i.addedAt))) >= WEEK;
const ago = (t) => { const d = Math.floor((Date.now() - t) / 864e5); return d < 1 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`; };

const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const inApp = /FBAN|FBAV|Instagram|WhatsApp|; wv\)/.test(navigator.userAgent);
function placeTip() {
  if (inApp) return h('div.note.tapey', {}, h('p', {}, h('b', {}, 'Open this in Chrome or Safari first. '), 'You are inside another app\'s browser, and clothes added here may not be there next time.'));
  if (ios && !installed) return h('div.note.tapey', {}, h('p', {}, h('b', {}, 'Add to Home Screen first. '), 'Tap Share, then Add to Home Screen, and open it from there. The installed app keeps its own wardrobe, separate from Safari.'));
  return null;
}
const addButtons = () => h('div.adds', {}, Object.keys(CATS).map((c) => h('button.btn.big', { onclick: () => pickFiles(c) }, icon('plus'), c === 'shoe' ? 'Shoes (optional)' : CATS[c])));

function viewMatch() {
  const ready = S.items.filter((i) => i.ready), count = (c) => ready.filter((i) => i.cat === c).length;
  if (!count('shirt') || !count('pant')) {
    const missing = !S.items.length ? 'Add photos of your shirts and pants. You will see what goes with what as soon as one of each is labelled.'
      : !count('shirt') ? 'Add and label at least one shirt to see matches.' : 'Add and label at least one pant to see matches.';
    return [h('header', {}, h('h1', {}, 'Your matches')), placeTip(), banners(), h('p.lead', {}, missing), addButtons(), h('p.quiet', {}, 'Photos stay on this device. There is no account and no upload.')];
  }
  const list = compute(), anchor = byId(S.anchor);
  const set = (k, v) => () => { S[k] = v; S.shown = 24; render(); };
  const fabrics = [...new Set(ready.filter((i) => i.cat !== 'shoe').map((i) => i.fabric))].sort();
  const strip = (cat) => h('div.strip', { role: 'group', 'aria-label': `Start from a ${CAT[cat].toLowerCase()}`, 'data-strip': cat }, h('span.striplabel', {}, CATS[cat]),
    ready.filter((i) => i.cat === cat).map((i) => h('button.pick', { type: 'button', 'aria-pressed': String(S.anchor === i.id), 'aria-label': label(i), onclick: set('anchor', S.anchor === i.id ? null : i.id) }, photo(i))));
  const modeName = S.mode === 'all' ? '' : `${S.mode} `;
  return [
    h('header.split', {}, h('h1', {}, 'Your matches')),
    banners(),
    h('div.modes', { role: 'group', 'aria-label': 'Occasion' }, [['all', 'All'], ['formal', 'Formal'], ['casual', 'Casual']].map(([m, t]) => h('button', { type: 'button', 'aria-pressed': String(S.mode === m), onclick: set('mode', m) }, t))),
    list.length > 0 && S.view === 'list' && card(list[0], true),
    h('div.duo', {}, h('button.btn', { onclick: () => openBuilder() }, icon('plus'), 'Make your own'), h('button.btn.primary', { disabled: !list.length, onclick: () => startSurprise() }, icon('shuffle'), 'Surprise me')),
    fabrics.length > 1 && h('div.chips.scroll', { role: 'group', 'aria-label': 'Fabric' }, chip('Any fabric', !S.fabric, set('fabric', null)), fabrics.map((f) => chip(f, S.fabric === f, set('fabric', S.fabric === f ? null : f)))),
    h('section.start', {}, strip('shirt'), strip('pant')),
    h('div.row.sub', {}, h('h2', {}, anchor ? `Goes with ${label(anchor)}` : `${list.length} ${modeName}${list.length === 1 ? 'match' : 'matches'}`), anchor && h('button.link', { onclick: set('anchor', null) }, 'Show all'),
      h('div.modes.view', { role: 'group', 'aria-label': 'View' }, [['list', 'List'], ['map', 'Map']].map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(S.view === k), onclick: set('view', k) }, t)))),
    list.length ? (S.view === 'map' ? matchMap(list) : h('div.grid', {}, list.slice(1, S.shown).map((o) => card(o)))) : h('p.lead', {}, `No ${modeName}matches here. Try another occasion or fabric, or change an item's style label in the closet.`),
    S.view === 'list' && list.length > S.shown && h('button.btn.moreb', { onclick: () => { S.shown += 24; render(); } }, `Show more (${list.length - S.shown} left)`),
  ];
}

// Shirts on the left, pants on the right, joined by lines in the score colour.
// Tap one piece: the other side sorts itself by score. Tap again there to open the outfit.
const STEP = 80;
function matchMap(list) {
  const NS = 'http://www.w3.org/2000/svg', links = new Map(list.map((o) => [o.id, o]));
  const sides = { shirt: [...new Set(list.map((o) => o.shirt))], pant: [...new Set(list.map((o) => o.pant))] };
  const H = Math.max(sides.shirt.length, sides.pant.length) * STEP, get = (a, b) => links.get(a.cat === 'shirt' ? pairId(a, b) : pairId(b, a));
  // At rest, draw only each piece's two best links, or the picture turns to noise.
  const rest = new Set(), seen = new Map();
  for (const o of [...list].sort((a, b) => b.score - a.score)) {
    const n = [o.shirt.id, o.pant.id].map((id) => seen.get(id) || 0);
    if (Math.min(...n) < 2 && o.score >= 55) { rest.add(o.id); seen.set(o.shirt.id, n[0] + 1); seen.set(o.pant.id, n[1] + 1); }
  }
  let sel = null;
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', `0 0 100 ${H}`); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('aria-hidden', 'true');
  const nodes = new Map();
  const box = h('div.map', { vars: { '--h': `${H}px` } }, svg), tip = h('p.quiet.maptip', { 'aria-live': 'polite' });
  for (const [cat, items] of Object.entries(sides)) for (const i of items) {
    const badge = h('b'), el = h(`button.node.${cat}`, { type: 'button', onclick: () => {
      if (sel && sel.cat !== i.cat) { const o = get(sel, i); if (o) return openOutfit(o); }
      sel = sel === i ? null : i; paint();
    } }, photo(i), badge);
    nodes.set(i, { el, badge }); box.append(el);
  }
  function paint() {
    const y = new Map();
    for (const items of Object.values(sides)) items.forEach((i, n) => y.set(i, (H / items.length) * (n + 0.5)));
    let show = list.filter((o) => rest.has(o.id));
    if (sel) {
      const other = sides[sel.cat === 'shirt' ? 'pant' : 'shirt'], ranked = other.filter((i) => get(sel, i)).sort((a, b) => get(sel, b).score - get(sel, a).score);
      const all = [...ranked, ...other.filter((i) => !ranked.includes(i))], top = Math.max(0, Math.min(H - all.length * STEP, y.get(sel) - STEP * 1.5));
      all.forEach((i, n) => y.set(i, top + STEP * (n + 0.5)));
      show = ranked.map((i) => get(sel, i));
    }
    for (const [i, { el, badge }] of nodes) {
      const o = sel && sel.cat !== i.cat ? get(sel, i) : null, v = o && Math.round(o.score);
      el.style.setProperty('--y', `${y.get(i) - 32}px`); el.style.setProperty('--m', o ? scaleColor(v) : 'transparent');
      el.setAttribute('aria-pressed', String(sel === i)); el.classList.toggle('off', !!sel && sel !== i && !o);
      el.setAttribute('aria-label', o ? `${label(i)}, ${v}% with ${label(sel)}, open outfit` : label(i)); badge.textContent = o ? `${v}%` : '';
    }
    svg.replaceChildren(...show.map((o) => {
      const p = document.createElementNS(NS, 'path'), a = y.get(o.shirt), b = y.get(o.pant);
      p.setAttribute('d', `M0 ${a}C45 ${a} 55 ${b} 100 ${b}`); p.setAttribute('stroke', scaleColor(o.score)); p.setAttribute('stroke-width', sel ? 1.5 + o.score / 28 : 2); return p;
    }));
    tip.textContent = sel ? `${label(sel)}: tap a ${sel.cat === 'shirt' ? 'pant' : 'shirt'} to open that outfit, best at the top.` : 'Tap any piece to see how everything else scores with it.';
  }
  paint(); return h('div.mapwrap', {}, tip, box);
}

// ---- swipe: right = wear today, left = not today, up = like -------------------------
const skipped = () => (S.skips.date === day() ? S.skips.ids : []);
const setSkips = (ids) => { S.skips = { date: day(), ids }; store.setMeta('skips', S.skips).catch(storageError); };
function deck() {
  const gone = new Set(skipped()), tired = new Map(), today = new Set(S.worn.filter((w) => w.date === day()).map((w) => `${w.shirt}|${w.pant}`));
  // A piece turned down several times today drops back, so the next cards feel different.
  for (const id of gone) for (const piece of id.split('|')) tired.set(piece, (tired.get(piece) || 0) + 1);
  const rank = (o) => o.score - 4 * (tired.get(o.shirt.id) || 0) - 4 * (tired.get(o.pant.id) || 0);
  const list = outfits(S.items, { ...ctx(), mode: S.mode }).map(withShoe).filter((o) => o.score >= 55 && !gone.has(o.id) && !today.has(o.id)).map((o, n) => [o, rank(o), n]).sort((a, b) => b[1] - a[1] || a[2] - b[2]).map(([o]) => o);
  const plan = planned(day());
  if (!plan || gone.has(plan.id) || today.has(plan.id)) return list;
  return [{ ...plan, why: ['Planned for today', ...plan.why] }, ...list.filter((o) => o.id !== plan.id)];
}
function decide(o, way) {
  S.lastSwipe = { id: o.id, way, vote: S.votes[o.id] };
  if (way === 'right') { S.keepSwiping = false; toggleWorn(o); }
  else {
    if (way === 'up') { S.votes[o.id] = { value: 1, traits: traits(o.shirt, o.pant), at: Date.now() }; saveVotes(); toast('Liked. Find it in Saved.'); }
    setSkips([...skipped(), o.id]);
  }
  render();
}
function undoSwipe() {
  const l = S.lastSwipe; if (!l) return;
  if (l.way === 'right') { S.worn = S.worn.filter((w) => !(w.date === day() && `${w.shirt}|${w.pant}` === l.id)); saveWorn(); }
  else setSkips(skipped().filter((id) => id !== l.id));
  if (l.way === 'up') { if (l.vote) S.votes[l.id] = l.vote; else delete S.votes[l.id]; saveVotes(); }
  S.lastSwipe = null; render();
}
let flying = false;
function fly(el, o, way) {
  if (flying) return; flying = true;
  el.classList.add('fly'); el.dataset.way = way;
  el.style.setProperty('--x', way === 'up' ? '0px' : way === 'right' ? '120vw' : '-120vw'); el.style.setProperty('--dy', way === 'up' ? '-120vh' : '40px');
  setTimeout(() => { flying = false; decide(o, way); }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 260);
}
function draggable(el, o) {
  let from = null, moved = false;
  const way = (x, y) => (-y > 90 && -y > Math.abs(x) * 1.2 ? 'up' : x > 90 ? 'right' : x < -90 ? 'left' : '');
  const reset = () => { from = null; el.classList.remove('drag'); el.dataset.way = ''; el.style.setProperty('--x', '0px'); el.style.setProperty('--dy', '0px'); };
  el.onpointerdown = (e) => { if (flying || from || e.button) return; from = { x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId }; moved = false; };
  el.onpointermove = (e) => {
    if (!from || e.pointerId !== from.id) return;
    const x = e.clientX - from.x, y = e.clientY - from.y;
    if (!moved && Math.hypot(x, y) < 8) return;
    if (!moved) { moved = true; el.setPointerCapture(e.pointerId); el.classList.add('drag'); }
    el.style.setProperty('--x', `${x}px`); el.style.setProperty('--dy', `${Math.min(y, 40)}px`); el.dataset.way = way(x, y);
  };
  el.onpointerup = (e) => {
    if (!from || e.pointerId !== from.id) return;
    const x = e.clientX - from.x, y = e.clientY - from.y, quick = Math.abs(x) > 35 && Math.abs(x) > Math.abs(y) && Math.abs(x) / Math.max(1, e.timeStamp - from.t) > 0.5;
    const w = moved && (way(x, y) || (quick ? (x > 0 ? 'right' : 'left') : ''));
    if (w) { from = null; el.classList.remove('drag'); fly(el, o, w); } else reset();
  };
  el.onpointercancel = reset;
  el.addEventListener('click', (e) => { if (moved) { e.stopPropagation(); e.preventDefault(); } }, true);
}
function swipeCard(o, n) {
  const el = h(`article.swipe${n ? '' : '.top'}`, { vars: { ...glow(o), '--n': n }, 'aria-hidden': n ? 'true' : null, inert: n > 0 },
    h('button.open', { type: 'button', 'aria-label': `Details: ${label(o.shirt)} with ${label(o.pant)}`, onclick: () => openOutfit(o) }, garments(o)),
    h('div.info', {}, tape(o, true), h('h3', {}, `${label(o.shirt)} + ${label(o.pant)}`), h('p', {}, o.why[0])),
    h('b.stamp.yes', { 'aria-hidden': 'true' }, 'Wear today'), h('b.stamp.no', { 'aria-hidden': 'true' }, 'Not today'), h('b.stamp.love', { 'aria-hidden': 'true' }, 'Like'));
  el.querySelectorAll('img').forEach((i) => { i.draggable = false; i.loading = 'eager'; });
  if (!n) draggable(el, o);
  return el;
}
function viewSwipe() {
  const ready = (c) => S.items.some((i) => i.ready && i.cat === c), head = (t) => h('header', {}, h('h1', {}, t));
  if (!ready('shirt') || !ready('pant')) return [head('Wear it today?'), placeTip(), banners(), h('p.lead', {}, 'Add and label at least one shirt and one pant, then swipe through your outfits here.'), addButtons()];
  const undo = h('button.act', { type: 'button', 'aria-label': 'Undo last swipe', disabled: !S.lastSwipe, onclick: undoSwipe }, icon('undo'));
  const w = S.worn.filter((x) => x.date === day()).at(-1), a = w && byId(w.shirt), b = w && byId(w.pant);
  if (a?.ready && b?.ready && !S.keepSwiping) {
    const o = withShoe({ id: pairId(a, b), shirt: a, pant: b, shoe: null, ...scorePair(a, b, { ...ctx(), worn: [] }) });
    o.shoe ||= outfits([a, b, ...S.items.filter((i) => i.cat === 'shoe')], {})[0]?.shoe;
    return [head('You\u2019re set for today'), h('div.chosen', { vars: glow(o) }, h('button.open', { type: 'button', 'aria-label': `Details: ${label(a)} with ${label(b)}`, onclick: () => openOutfit(o) }, garments(o)),
      h('h2', {}, `${label(a)} + ${label(b)}`), h('p', {}, w.at ? `Chosen at ${timeOf(w.at)} and added to your timeline.` : 'Added to your timeline.'),
      h('div.duo', {}, h('button.btn', { onclick: () => { S.lastSwipe = { id: o.id, way: 'right' }; undoSwipe(); } }, icon('undo'), 'Undo'), h('button.btn.primary', { onclick: () => { S.keepSwiping = true; render(); } }, 'Keep swiping')))];
  }
  const cards = deck().slice(0, 3);
  const go = (way) => () => { const el = document.querySelector('.swipe.top'); if (el) fly(el, cards[0], way); };
  return [head('Wear it today?'),
    h('div.modes', { role: 'group', 'aria-label': 'Occasion' }, [['all', 'All'], ['formal', 'Formal'], ['casual', 'Casual']].map(([m, t]) => h('button', { type: 'button', 'aria-pressed': String(S.mode === m), onclick: () => { S.mode = m; render(); } }, t))),
    cards.length ? h('div.deck', {}, cards.map(swipeCard).reverse())
      : h('div.deck.empty', {}, h('p.lead', {}, skipped().length ? 'You have been through every good match for today.' : 'No good matches for this occasion yet.'), skipped().length > 0 && h('button.btn.primary', { onclick: () => { setSkips([]); S.lastSwipe = null; render(); } }, 'Start again')),
    h('div.swipebar', {}, undo, cards.length > 0 && [h('button.act.no', { type: 'button', onclick: go('left') }, icon('x'), 'Not today'), h('button.act.yes', { type: 'button', onclick: go('right') }, icon('check'), 'Wear today'), h('button.act', { type: 'button', 'aria-label': 'Like and move on', onclick: go('up') }, icon('heart'))])];
}
addEventListener('keydown', (e) => {
  const way = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up' }[e.key], el = document.querySelector('.swipe.top');
  if (!way || !el || S.tab !== 'swipe' || sheet.open || e.repeat) return;
  e.preventDefault(); fly(el, deck()[0], way);
});

// ---- week planner ------------------------------------------------------------------------
const MODES = { formal: 'Formal', casual: 'Casual', all: 'Any', off: 'Off' };
const modeOf = (d) => S.rhythm[dateOf(d).getDay()];
const weekDates = () => { const t = new Date(), mon = addDays(day(), -((t.getDay() + 6) % 7) + 7 * S.weekOff); return Array.from({ length: 7 }, (_, n) => addDays(mon, n)); };
const outfitOf = (a, b) => (a?.ready && b?.ready ? withShoe({ id: pairId(a, b), shirt: a, pant: b, shoe: pickShoe(S.items.filter((i) => i.ready && i.cat === 'shoe'), a, b), ...scorePair(a, b, { ...ctx(), worn: [] }) }) : null);
const planned = (d) => { const p = S.week[d]; return p ? outfitOf(byId(p.shirt), byId(p.pant)) : null; };
const wornOn = (d) => S.worn.filter((w) => w.date === d).at(-1);
// What the other days of a week already use: worn if worn, otherwise planned.
const usedIn = (dates, except) => dates.filter((d) => !except.includes(d)).flatMap((d) => { const x = wornOn(d) || (d >= day() || !S.week[d] ? S.week[d] : null); return x ? [{ date: d, shirt: x.shirt, pant: x.pant }] : []; });
function fill(targets, rnd) {
  const dates = weekDates(), days = targets.filter((d) => modeOf(d) !== 'off').map((d) => ({ date: d, mode: modeOf(d) }));
  const plan = planWeek(S.items, days, usedIn(dates, targets), ctx(), rnd);
  for (const d of targets) { if (plan[d]) S.week[d] = { shirt: plan[d].shirt.id, pant: plan[d].pant.id }; else delete S.week[d]; }
  saveWeek(); render();
}
function swapDay(d) {
  const list = rankForDay(outfits(S.items, { ...ctx(), mode: modeOf(d) }), d, usedIn(weekDates(), [d])), now = S.week[d];
  const at = list.findIndex((o) => o.shirt.id === now.shirt && o.pant.id === now.pant), next = list[(at + 1) % list.length];
  if (!next || list.length < 2) return toast('No other match for this day.');
  S.week[d] = { shirt: next.shirt.id, pant: next.pant.id }; saveWeek(); render();
}
function viewWeek() {
  const has = (c) => S.items.some((i) => i.ready && i.cat === c);
  if (!has('shirt') || !has('pant')) return [h('header', {}, h('h1', {}, 'Your week')), placeTip(), banners(), h('p.lead', {}, 'Add and label some shirts and pants, and the app will plan a week of outfits for you.'), addButtons()];
  const dates = weekDates(), today = day(), open = dates.filter((d) => d >= today && !wornOn(d) && modeOf(d) !== 'off'), empty = open.filter((d) => !planned(d));
  const reshuffle = () => { const old = structuredClone(S.week); fill(open, Math.random); toast('New week planned.', 'Undo', () => { S.week = old; saveWeek(); render(); }); };
  const rows = dates.map((d) => {
    const w = wornOn(d), o = w ? outfitOf(byId(w.shirt), byId(w.pant)) : planned(d), past = d < today, off = modeOf(d) === 'off', name = dateOf(d).toLocaleDateString(undefined, { weekday: 'long' });
    return { d, o, el: h(`li.day${d === today ? '.now' : ''}${past ? '.past' : ''}`, { vars: o ? glow(o) : {} },
      h('div.when', {}, h('h2', {}, dateOf(d).toLocaleDateString(undefined, { weekday: 'short' })), h('span', {}, d === today ? 'Today' : dateOf(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }))),
      o ? h('button.fit', { type: 'button', 'aria-label': `${name}: ${label(o.shirt)} with ${label(o.pant)}`, onclick: () => openOutfit(o) }, photo(o.shirt), photo(o.pant))
        : h('p.none.quiet', {}, past ? 'Nothing recorded' : off ? 'Day off' : planTried.has(d) ? `No ${modeOf(d) === 'all' ? '' : `${modeOf(d)} `}match found` : 'Not planned yet'),
      h('div.about', {}, o && h('p', {}, h('b', {}, label(o.shirt)), h('br'), label(o.pant)),
        w ? h('p.quiet.done', {}, icon('check'), w.at ? `Worn at ${timeOf(w.at)}` : 'Worn') : past ? (o && h('p.quiet', {}, 'Planned, not marked as worn')) : h('div.tools', {},
          h('select', { 'aria-label': `Style for ${name}`, onchange: (e) => { S.rhythm = S.rhythm.with(dateOf(d).getDay(), e.target.value); store.setMeta('rhythm', S.rhythm).catch(storageError); planTried.add(d); fill([d]); } }, Object.entries(MODES).map(([k, t]) => h('option', { value: k, selected: modeOf(d) === k }, t))),
          o && !off && h('button.act', { type: 'button', 'aria-label': `Swap ${name}`, onclick: () => swapDay(d) }, icon('shuffle')))),
      d === today && o && !w && h('button.btn.primary.wearit', { type: 'button', onclick: () => { toggleWorn(o); render(); } }, icon('check'), 'Wear today')) };
  });
  const shirts = rows.filter((r) => r.o).map((r) => r.o.shirt.id), repeats = shirts.length - new Set(shirts).size;
  return [
    h('header', {}, h('h1', {}, 'Your week')),
    h('div.modes', { role: 'group', 'aria-label': 'Week' }, [[0, 'This week'], [1, 'Next week']].map(([n, t]) => h('button', { type: 'button', 'aria-pressed': String(S.weekOff === n), onclick: () => { S.weekOff = n; render(); } }, t))),
    h('div.weekbar', { 'aria-hidden': 'true' }, rows.map((r) => h(`div${r.o ? '' : '.gap'}`, { vars: r.o ? glow(r.o) : {} }, h('i'), h('i')))),
    open.length > 0 && h('div.duo', {}, empty.length > 0 && h('button.btn.primary', { onclick: () => { open.forEach((d) => planTried.add(d)); fill(empty); } }, icon('week'), empty.length === open.length ? 'Plan my week' : 'Fill empty days'),
      empty.length < open.length && h(`button.btn${empty.length ? '' : '.primary'}`, { onclick: reshuffle }, icon('shuffle'), 'Reshuffle')),
    repeats > 0 && h('p.quiet.rep', {}, `${repeats === 1 ? 'One shirt repeats' : `${repeats} shirts repeat`}, because there are not enough matching shirts for every day.`),
    h('ul.days', {}, rows.map((r) => r.el)),
  ];
}
const planTried = new Set();
// In an outfit's details: put it on one of the next seven days.
function planRow(o) {
  const box = h('div.tagbox', { role: 'group', 'aria-label': 'Plan for a day' });
  const paint = () => box.replaceChildren(h('h3', {}, 'Plan for'), h('div.chips', {}, Array.from({ length: 7 }, (_, n) => addDays(day(), n)).map((d, n) => {
    const on = S.week[d]?.shirt === o.shirt.id && S.week[d]?.pant === o.pant.id;
    return chip(n ? `${dateOf(d).toLocaleDateString(undefined, { weekday: 'short' })} ${dateOf(d).getDate()}` : 'Today', on, () => { if (on) delete S.week[d]; else S.week[d] = { shirt: o.shirt.id, pant: o.pant.id }; saveWeek(); paint(); });
  })));
  paint(); return box;
}

// ---- forgotten clothes ---------------------------------------------------------------------
const MONTH = 30;
const forgotten = () => idle(S.items, S.worn, day()).filter((x) => x.days >= MONTH);
function forgottenList() {
  const all = idle(S.items, S.worn, day()), old = all.filter((x) => x.days >= MONTH), fresh = all.filter((x) => x.never && x.days < MONTH), c = ctx();
  const row = ({ item, never, days }) => {
    const best = outfits(S.items, { ...c, anchor: item })[0], other = best && (item.cat === 'shirt' ? best.pant : best.shirt);
    return h('li.lost', { vars: best ? glow(best) : {} }, h('button.fit', { type: 'button', 'aria-label': `Details: ${label(item)}`, onclick: () => openItem(item) }, photo(item)),
      h('div.about', {}, h('b', {}, label(item)), h('p.quiet', {}, never ? (days < 1 ? 'Added today, never worn' : `Never worn in ${days} ${days === 1 ? 'day' : 'days'}`) : `Last worn ${days} days ago`),
        best ? h('button.revive', { type: 'button', onclick: () => openOutfit(withShoe(best)) }, photo(other), h('span', {}, `Bring it back with ${label(other)}, ${Math.round(best.score)}%`)) : h('p.quiet', {}, 'Nothing to pair it with yet')));
  };
  return [h('h2.gap', {}, `Not worn for a month${old.length ? ` (${old.length})` : ''}`),
    old.length ? h('ul.days', {}, old.map(row)) : h('p.lead', {}, 'Nothing forgotten. Shirts and pants show up here after 30 days without being worn.'),
    fresh.length > 0 && [h('h2.gap', {}, `New and still waiting (${fresh.length})`), h('ul.days', {}, fresh.map(row))]];
}

function viewCloset() {
  const lost = S.closet === 'lost', list = S.items.filter((i) => i.cat === S.closet).sort((a, b) => a.ready - b.ready || b.addedAt - a.addedAt);
  return [
    h('header.row', {}, h('h1', {}, 'Closet'), !lost && h('button.btn.primary', { onclick: () => pickFiles(S.closet) }, icon('plus'), `Add ${CATS[S.closet]?.toLowerCase()}`)),
    placeTip(), banners(),
    h('div.modes.five', { role: 'group', 'aria-label': 'Category' }, [...Object.entries(CATS), ['lost', 'Forgotten']].map(([c, t]) => h('button', { type: 'button', 'aria-pressed': String(S.closet === c), onclick: () => { S.closet = c; render(); } }, `${t} ${c === 'lost' ? forgotten().length || '' : S.items.filter((i) => i.cat === c).length}`.trim()))),
    lost ? forgottenList() : list.length ? h('div.grid.small', {}, list.map((i) => h('button.item', { type: 'button', onclick: () => (i.ready ? openItem(i) : labelQueue([i])) }, photo(i), h('b', {}, label(i)), h('span', {}, i.ready ? `${i.fabric}, ${i.pattern.toLowerCase()}, ${i.style === 'both' ? 'formal or casual' : i.style}` : 'Tap to label'))))
      : h('p.lead', {}, S.closet === 'shoe' ? 'Shoes are optional. Shirts and pants are matched without them.' : `No ${CATS[S.closet].toLowerCase()} yet. You can pick many photos at once.`),
  ];
}

function viewSaved() {
  const c = ctx();
  const build = (id) => { const [a, b] = id.split('|').map(byId); return a?.ready && b?.ready ? withShoe({ id, shirt: a, pant: b, shoe: null, ...scorePair(a, b, c) }) : null; };
  const pick = (v) => Object.entries(S.votes).filter(([, x]) => x.value === v).sort((a, b) => b[1].at - a[1].at).map(([id]) => build(id)).filter(Boolean);
  let body;
  if (S.saved === 'worn') {
    const when = (w) => w.at || Date.parse(`${w.date}T00:00`), days = new Map();
    for (const w of [...S.worn].sort((a, b) => b.date.localeCompare(a.date) || when(b) - when(a))) {
      const o = build(`${w.shirt}|${w.pant}`); if (!o) continue;
      if (!days.has(w.date)) days.set(w.date, []);
      days.get(w.date).push({ w, o });
    }
    const title = (d) => (d === day() ? 'Today' : d === day(new Date(Date.now() - 864e5)) ? 'Yesterday' : new Date(`${d}T12:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
    const drop = (w) => { S.worn = S.worn.filter((x) => x !== w); saveWorn(); render(); toast('Removed from your timeline.', 'Undo', () => { S.worn.push(w); saveWorn(); render(); }); };
    body = days.size ? h('div.timeline', {}, [...days].map(([d, list]) => h('section', {}, h('h2', {}, title(d)), h('ul.log', {}, list.map(({ w, o }) => h('li', {},
      h('button', { onclick: () => openOutfit(o) }, photo(o.shirt), photo(o.pant), h('span', {}, h('b', {}, w.at ? h('time', { datetime: new Date(w.at).toISOString() }, timeOf(w.at)) : 'Time not saved'), `${label(o.shirt)} + ${label(o.pant)}`, (S.tags[o.id] || []).length > 0 && h('small', {}, S.tags[o.id].join(', ')))),
      h('button.act', { 'aria-label': `Remove ${label(o.shirt)} from timeline`, onclick: () => drop(w) }, icon('x'))))))))
      : h('p.lead', {}, 'Nothing worn yet. Tap "Wear today" on an outfit to keep a record.');
  } else if (S.saved === 'mine') {
    const l = Object.entries(S.mine).sort((a, b) => b[1].at - a[1].at).map(([id]) => build(id)).filter(Boolean);
    const can = ['shirt', 'pant'].every((k) => S.items.some((i) => i.ready && i.cat === k));
    body = [h('button.btn.primary.make', { disabled: !can, onclick: () => openBuilder() }, icon('plus'), 'Make your own'),
      l.length ? h('div.grid', {}, l.map((o) => card(o))) : h('p.lead', {}, can ? 'Pick a shirt, a pant and shoes yourself, and save the combination here.' : 'Add and label a shirt and a pant first.')];
  } else if (S.saved === 'tags') {
    const names = allTags(), on = names.includes(S.tagFilter) ? S.tagFilter : null;
    const l = Object.entries(S.tags).filter(([, t]) => !on || t.includes(on)).map(([id]) => build(id)).filter(Boolean).sort((a, b) => b.score - a.score);
    const set = (t) => () => { S.tagFilter = t; render(); };
    body = names.length ? [h('div.chips.scroll', { role: 'group', 'aria-label': 'Filter by tag' }, chip('All tags', !on, set(null)), names.map((t) => chip(t, on === t, set(t)))), h('div.grid', {}, l.map((o) => card(o)))]
      : h('p.lead', {}, 'No tags yet. Tap "Tag" on any match to add your own, such as Office or Wedding.');
  } else if (S.saved === 'hidden') {
    const l = pick(-1);
    body = l.length ? h('ul.log', {}, l.map((o) => h('li', {}, h('button', { onclick: () => openOutfit(o) }, photo(o.shirt), photo(o.pant), h('span', {}, `${label(o.shirt)} + ${label(o.pant)}`)), h('button.btn', { onclick: () => { delete S.votes[o.id]; saveVotes(); render(); } }, 'Bring back')))) : h('p.lead', {}, 'Nothing hidden.');
  } else {
    const l = pick(1);
    body = l.length ? h('div.grid', {}, l.map((o) => card(o))) : h('p.lead', {}, 'No liked outfits yet. Tap the heart on a match to keep it here and teach the app your taste.');
  }
  return [h('header', {}, h('h1', {}, 'Saved')), h('div.modes.five', { role: 'group', 'aria-label': 'Saved lists' }, [['likes', 'Liked'], ['mine', 'Mine'], ['tags', 'Tags'], ['worn', 'Timeline'], ['hidden', 'Hidden']].map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(S.saved === k), onclick: () => { S.saved = k; render(); } }, t))), body];
}

function viewMore() {
  const likes = Object.values(S.votes).filter((v) => v.value > 0).length, nos = Object.values(S.votes).length - likes;
  const taste = [...ctx().taste].filter(([t, v]) => /^(pair|top|bottom):/.test(t) && Math.abs(v) >= 1).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 6);
  const say = ([t, v]) => { const [k, c] = t.split(':'), n = c.split('+').map((x) => COLOR[x]?.name || x); return `${v > 0 ? 'Likes' : 'Avoids'} ${k === 'pair' ? n.join(' with ').toLowerCase() : `${n[0].toLowerCase()} ${k === 'top' ? 'shirts' : 'pants'}`}`; };
  return [
    h('header', {}, h('h1', {}, 'Backup and settings')),
    h('section.block', {}, h('h2', {}, 'Backup'),
      h('p', {}, S.lastBackup ? `Last saved ${ago(S.lastBackup)}.` : 'Never saved.', ' The app reminds you once a week. The file holds all your photos and labels, so keep it somewhere private.'),
      h('div.btns', {}, h('button.btn.primary', { disabled: !S.items.length, onclick: backup }, 'Save backup'), h('button.btn', { onclick: restore }, 'Restore from file')),
      h('p.quiet', {}, 'To use the same wardrobe on another device, save here and restore there. Restoring adds to what is already on the device.')),
    h('section.block', {}, h('h2', {}, 'Your taste'),
      h('p', {}, likes + nos + S.worn.length ? `Learned from ${likes} liked, ${nos} hidden and ${S.worn.length} worn.` : 'Like, hide and wear outfits, and matches shift towards what you choose.'),
      taste.length > 0 && h('div.chips', {}, taste.map((t) => h('span.tag', {}, say(t)))),
      likes + nos > 0 && h('button.btn', { onclick: () => { const old = S.votes; S.votes = {}; saveVotes(); render(); toast('Likes and hidden outfits cleared.', 'Undo', () => { S.votes = old; saveVotes(); render(); }); } }, 'Clear likes and hidden')),
    !installed && h('section.block', {}, h('h2', {}, 'Install on this device'),
      h('p', {}, S.installEvent ? 'Opens full screen and works without internet.' : ios ? 'In Safari, tap Share, then Add to Home Screen. Save a backup first if you already added clothes here: the installed app starts with an empty wardrobe.' : 'In your browser menu, choose Install app or Add to Home screen.'),
      S.installEvent && h('button.btn.primary', { onclick: async () => { S.installEvent.prompt(); await S.installEvent.userChoice; S.installEvent = null; render(); } }, 'Install')),
    h('section.block', {}, h('h2', {}, 'Privacy'), h('p', {}, 'Photos and labels are stored only in this browser. Clearing its site data deletes them, and only your backup file can bring them back. Anyone you share the link with gets their own empty wardrobe.')),
  ];
}

const TABS = { match: ['Match', viewMatch], swipe: ['Swipe', viewSwipe], week: ['Week', viewWeek], closet: ['Closet', viewCloset], saved: ['Saved', viewSaved], more: ['Backup', viewMore] };
const TAB_ICON = { match: 'match', swipe: 'swipe', week: 'week', closet: 'closet', saved: 'heart', more: 'more' };
function render() {
  const scroll = Object.fromEntries([...document.querySelectorAll('[data-strip]')].map((e) => [e.dataset.strip, e.scrollLeft]));
  const chips = document.querySelector('.chips.scroll')?.scrollLeft;
  const focus = document.activeElement?.getAttribute?.('aria-label') || document.activeElement?.textContent;
  $('nav').replaceChildren(...Object.entries(TABS).filter(([k]) => k !== 'more').map(([k, [t]]) => h('a', { href: `#${k}`, 'aria-current': S.tab === k ? 'page' : null }, icon(TAB_ICON[k]), t)));
  const light = S.tab === 'swipe' || (S.tab === 'match' && S.view === 'list');
  $('view').replaceChildren(...TABS[S.tab][1]().flat(3).filter(Boolean));
  if (S.tab !== 'more') $('view').append(h(`a.gear${backupDue() ? '.due' : ''}`, { href: '#more', 'aria-label': 'Backup and settings' }, icon('tune')));
  // The whole room is lit by the outfit on top.
  const hero = light && document.querySelector('.hero, .swipe.top, .chosen');
  for (const k of ['--a', '--b']) hero ? document.body.style.setProperty(k, hero.style.getPropertyValue(k)) : document.body.style.removeProperty(k);
  document.querySelectorAll('[data-strip]').forEach((e) => (e.scrollLeft = scroll[e.dataset.strip] || 0));
  const c = document.querySelector('.chips.scroll'); if (c && chips) c.scrollLeft = chips;
  if (focus && !$('sheet').open) [...$('view').querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || b.textContent) === focus)?.focus({ preventScroll: true });
}
function route() { const t = location.hash.slice(1); S.tab = TABS[t] ? t : 'match'; render(); scrollTo(0, 0); }

// ---- dialogs ------------------------------------------------------------------------
const sheet = $('sheet');
function show(...kids) { sheet.replaceChildren(...kids.flat(3).filter(Boolean)); if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0; }
const closeBtn = () => h('button.close', { type: 'button', 'aria-label': 'Close', onclick: () => sheet.close() }, icon('x'));
sheet.addEventListener('close', () => { document.body.append($('toast')); sheet.replaceChildren(); render(); });
sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });

function outfitBody(o, extra, onhide) {
  return h('div.outfit', { vars: glow(o) }, garments(o), h('div.side', {}, tape(o, true), h('h2', { id: 'sheet-title' }, `${label(o.shirt)} + ${label(o.pant)}`),
    h('ul', {}, o.why.map((w) => h('li', {}, w)), o.shoe && h('li', {}, `Wear with ${label(o.shoe)}`)), actions(o, { onhide }), extra, planRow(o), tagEditor(o),
    h('div.btns', {}, h('button.link', { type: 'button', onclick: () => openBuilder(o) }, 'Change pieces'), S.mine[o.id] && h('button.link.danger', { type: 'button', onclick: () => {
      const old = S.mine[o.id]; delete S.mine[o.id]; saveMine(); sheet.close(); toast('Removed from your combinations.', 'Undo', () => { S.mine[o.id] = old; saveMine(); render(); });
    } }, 'Remove from Mine'))));
}
const openOutfit = (o) => { sheet.setAttribute('aria-labelledby', 'sheet-title'); show(closeBtn(), outfitBody(o, null, () => sheet.close())); };
function startSurprise(last) {
  const o = surprise(compute(), last);
  if (!o) { sheet.close(); return toast('No outfits left to pick from.'); }
  const next = () => startSurprise(o.id);
  sheet.setAttribute('aria-labelledby', 'sheet-title');
  const lock = (i) => chip(`Keep this ${CAT[i.cat].toLowerCase()}`, S.anchor === i.id, () => { S.anchor = S.anchor === i.id ? null : i.id; e.replaceWith((e = locks())); });
  const locks = () => h('div.chips', {}, lock(o.shirt), lock(o.pant));
  let e = locks();
  show(closeBtn(), outfitBody(o, [e, h('button.btn.primary.big', { onclick: next }, icon('shuffle'), 'Another one')], next));
  spin(o);
}
// Pick every piece by hand. The score is advice only: any combination can be saved.
function openBuilder(from) {
  const start = byId(S.anchor), d = { shirt: from?.shirt || (start?.cat === 'shirt' ? start : null), pant: from?.pant || (start?.cat === 'pant' ? start : null), shoe: from?.shoe || null };
  const stage = h('div.lay'), info = h('div.verdict', { 'aria-live': 'polite' }), save = h('button.btn.primary.big', { type: 'button' });
  const rows = Object.keys(CATS).map((cat) => [cat, S.items.filter((i) => i.ready && i.cat === cat)]).filter(([, l]) => l.length);
  const picks = rows.map(([cat, l]) => h('div.strip', { role: 'group', 'aria-label': `Choose ${CATS[cat].toLowerCase()}` }, h('span.striplabel', {}, CATS[cat]),
    l.map((i) => h('button.pick', { type: 'button', 'data-id': i.id, 'aria-label': label(i), onclick: () => { d[cat] = d[cat] === i ? null : i; paint(); } }, photo(i)))));
  function paint() {
    for (const s of picks) for (const b of s.querySelectorAll('.pick')) b.setAttribute('aria-pressed', String(Object.values(d).some((i) => i?.id === b.dataset.id)));
    stage.replaceChildren(...[d.shirt ? photo(d.shirt, '.top') : h('div.blank', {}, 'Choose a shirt'), d.pant ? photo(d.pant, '.bottom') : h('div.blank', {}, 'Choose a pant'), d.shoe && photo(d.shoe, '.shoe')].filter(Boolean));
    const r = d.shirt && d.pant && scorePair(d.shirt, d.pant, ctx());
    sheet.querySelector('.builder')?.style.setProperty('--a', d.shirt ? COLOR[d.shirt.color].hex : 'transparent'); sheet.querySelector('.builder')?.style.setProperty('--b', d.pant ? COLOR[d.pant.color].hex : 'transparent');
    info.replaceChildren(...(r ? [tape(r), h('p', {}, r.why.join('. ') + '.')] : [h('p.quiet', {}, 'The match score appears once you choose a shirt and a pant.')]));
    save.disabled = !r; save.textContent = r && S.mine[pairId(d.shirt, d.pant)] ? 'Save changes' : 'Save combination';
  }
  save.onclick = () => {
    const id = pairId(d.shirt, d.pant);
    S.mine[id] = { shoe: d.shoe?.id || '', at: Date.now(), traits: traits(d.shirt, d.pant) }; saveMine();
    if (S.votes[id]?.value < 0) { delete S.votes[id]; saveVotes(); }
    openOutfit({ id, shirt: d.shirt, pant: d.pant, shoe: d.shoe, ...scorePair(d.shirt, d.pant, ctx()) });
    toast('Saved in Saved > Mine.');
  };
  paint(); sheet.setAttribute('aria-labelledby', 'sheet-title');
  show(closeBtn(), h('div.outfit.builder', {}, stage, h('div.side', {}, h('h2', { id: 'sheet-title' }, 'Make your own'), picks, info, h('div.foot', {}, save))));
  paint();
  sheet.querySelectorAll('.pick[aria-pressed=true]').forEach((b) => { b.parentElement.scrollLeft = b.offsetLeft - 120; });
}
// Surprise me flicks through the closet before landing on the outfit.
function spin(o) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const [cls, item, stop] of [['.top', o.shirt, 7], ['.bottom', o.pant, 11]]) {
    if (S.anchor === item.id) continue;
    const img = sheet.querySelector(`.lay ${cls}`), pool = S.items.filter((i) => i.ready && i.cat === item.cat); let n = 0;
    const t = setInterval(() => {
      if (!img.isConnected) return clearInterval(t);
      if (++n >= stop) { clearInterval(t); img.src = urlOf(item); img.classList.add('land'); } else img.src = urlOf(pool[Math.floor(Math.random() * pool.length)]);
    }, 65);
  }
}
function openItem(i) {
  sheet.setAttribute('aria-labelledby', 'sheet-title');
  const times = S.worn.filter((w) => w.shirt === i.id || w.pant === i.id).length;
  show(closeBtn(), h('div.outfit', {}, h('div.lay.one', {}, photo(i, '.top')), h('div.side', {}, h('h2', { id: 'sheet-title' }, label(i)),
    h('p', {}, `${i.fabric}, ${i.pattern.toLowerCase()}, ${i.style === 'both' ? 'formal or casual' : i.style}${i.color2 ? `, with ${COLOR[i.color2].name.toLowerCase()}` : ''}.${times ? ` Worn ${times} ${times === 1 ? 'time' : 'times'}.` : ''}`),
    i.cat !== 'shoe' && h('button.btn.primary.big', { onclick: () => { S.anchor = i.id; S.mode = 'all'; S.fabric = null; S.shown = 24; sheet.close(); location.hash = 'match'; } }, 'Show matches'),
    h('button.btn.big', { onclick: () => labelQueue([i]) }, 'Edit labels'), h('button.link.danger', { onclick: () => removeItem(i) }, 'Delete'))));
}
async function removeItem(i) {
  try { await store.deleteItem(i.id); } catch (e) { return storageError(e); }
  S.items = S.items.filter((x) => x !== i); if (S.anchor === i.id) S.anchor = null;
  sheet.close();
  toast(`${i.ready ? label(i) : 'Photo'} deleted.`, 'Undo', async () => { try { await store.putItem(i); S.items.push(i); render(); } catch (e) { storageError(e); } });
}

// ---- adding and labelling --------------------------------------------------------------
function chooseFile(accept, multiple, fn) {
  const inp = h('input', { type: 'file', accept, multiple, hidden: true });
  inp.onchange = () => { const f = [...inp.files]; inp.remove(); if (f.length) fn(f); };
  inp.oncancel = () => inp.remove();
  document.body.append(inp); inp.click();
}
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
const pickFiles = (cat) => chooseFile('image/*', true, async (files) => {
  navigator.storage?.persist?.().catch(() => {});
  const added = []; let bad = 0;
  for (const [n, f] of files.entries()) {
    toast(`Reading photo ${n + 1} of ${files.length}`);
    let read;
    try { read = await readPhoto(f); } catch { bad++; continue; }
    const now = Date.now();
    const item = { id: newId(), cat, type: '', fabric: '', pattern: '', style: '', color: '', color2: '', ready: false, addedAt: now, updatedAt: now, ...read };
    try { await store.putItem(item); } catch (e) { storageError(e); break; }
    S.items.push(item); added.push(item);
  }
  S.closet = cat; render();
  if (added.length) labelQueue(added);
  if (bad) toast(`${bad} ${bad === 1 ? 'photo' : 'photos'} could not be read. Try saving as JPG.`);
});

function labelQueue(queue, at = 0) {
  const item = queue[at];
  if (!item) return sheet.close();
  const d = { cat: item.cat, type: item.type, fabric: item.fabric, pattern: item.pattern, style: item.style, color: item.color, color2: item.color2 };
  let guesses = item.guesses, target = 'color', allColors = false, tapped = false, other = null;
  const img = h('img', { src: urlOf(item), alt: 'Photo to label. Tap the cloth to pick its colour.' });
  img.onclick = (e) => {
    const r = img.getBoundingClientRect(), k = Math.min(r.width / img.naturalWidth, r.height / img.naturalHeight);
    const w = img.naturalWidth * k, hh = img.naturalHeight * k, fx = (e.clientX - r.left - (r.width - w) / 2) / w, fy = (e.clientY - r.top - (r.height - hh) / 2) / hh;
    if (fx < 0 || fy < 0 || fx > 1 || fy > 1) return;
    guesses = colorAt(img, fx, fy); d[target] = guesses[0]; tapped = true; paint();
  };
  const form = h('div.form'), save = h('button.btn.primary.big', { type: 'button' });
  const need = () => [['type', 'type'], ['color', 'colour'], ['pattern', 'pattern'], ['fabric', d.cat === 'shoe' ? 'material' : 'fabric'], ['style', 'style']].filter(([k]) => !d[k]).map(([, n]) => n);
  // Chips for one label, plus anything the user typed before, plus "Other".
  const options = (field, base) => {
    const used = S.items.filter((i) => i.cat === d.cat && i[field]).map((i) => i[field]);
    const list = [...new Set([...base, ...used, ...(d[field] ? [d[field]] : [])])];
    const set = (v) => { other = null; d[field] = v; if (field === 'type') { const st = TYPES[d.cat][v]; if (st) d.style = st; if (TYPE_FABRIC[v]) d.fabric = TYPE_FABRIC[v]; } paint(); };
    const chips = h('div.chips', {}, list.map((v) => chip(v, d[field] === v, () => set(v))), other !== field && chip('Other…', false, () => { other = field; paint(); form.querySelector('input')?.focus(); }));
    if (other !== field) return chips;
    const inp = h('input', { type: 'text', maxlength: 30, 'aria-label': `Other ${field}`, placeholder: 'Type a name' }), ok = () => inp.value.trim() && set(inp.value.trim());
    inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); ok(); } };
    return [chips, h('div.other', {}, inp, h('button.btn', { type: 'button', onclick: ok }, 'Use'))];
  };
  const swatch = (id) => h('button.sw', { type: 'button', 'aria-pressed': String(d[target] === id), vars: { '--c': COLOR[id].hex }, onclick: () => { d[target] = id; paint(); } }, h('i'), COLOR[id].name);
  const field = (t, ...k) => h('fieldset', {}, h('legend', {}, t), ...k);
  function paint() {
    const y = sheet.scrollTop, fy = form.scrollTop, mats = d.cat === 'shoe' ? FABRICS.shoe : FABRICS.cloth;
    form.replaceChildren(
      field('What is it?', h('div.chips', {}, Object.entries(CAT).map(([c, t]) => chip(t, d.cat === c, () => { if (d.cat !== c) { d.cat = c; d.type = d.fabric = d.style = ''; other = null; } paint(); })))),
      field('Type', options('type', Object.keys(TYPES[d.cat]))),
      field('Colour',
        h('div.chips', {}, chip(d.color ? [h('i.dot', { vars: { '--c': COLOR[d.color].hex } }), `Main: ${COLOR[d.color].name}`] : 'Main colour', target === 'color', () => { target = 'color'; paint(); }),
          chip(d.color2 ? [h('i.dot', { vars: { '--c': COLOR[d.color2].hex } }), `Second: ${COLOR[d.color2].name}`] : 'Second colour (optional)', target === 'color2', () => { target = 'color2'; allColors = true; paint(); }),
          d.color2 && chip('Remove second', false, () => { d.color2 = ''; target = 'color'; paint(); })),
        h('p.quiet', {}, tapped ? 'Closest colours to where you tapped:' : 'Tap the right colour. Not here? Tap the cloth in the photo, or open the full palette.'),
        h('div.sws', {}, (allColors ? PALETTE.map((c) => c.id) : [...new Set([...guesses, d.color].filter(Boolean))]).map(swatch)),
        h('button.link', { type: 'button', onclick: () => { allColors = !allColors; paint(); } }, allColors ? 'Show only suggestions' : 'Full palette')),
      field('Pattern', options('pattern', PATTERNS)),
      field(d.cat === 'shoe' ? 'Material' : 'Fabric', options('fabric', mats)),
      field('Wear it for', h('div.chips', {}, Object.entries(STYLES).map(([k, t]) => chip(t, d.style === k, () => { d.style = k; paint(); })))));
    const n = need(); save.disabled = n.length > 0;
    save.textContent = n.length ? `Still needed: ${n.join(', ')}` : at < queue.length - 1 ? 'Save and next' : 'Save';
    sheet.scrollTop = y; form.scrollTop = fy;
  }
  save.onclick = async () => {
    if (d.color2 === d.color) d.color2 = '';
    const next = { ...item, ...d, ready: true, updatedAt: Date.now() };
    try { await store.putItem(next); } catch (e) { return storageError(e); }
    Object.assign(item, next); S.closet = item.cat;
    if (at < queue.length - 1) labelQueue(queue, at + 1); else { sheet.close(); toast(queue.length > 1 ? `${queue.length} items labelled.` : `${label(item)} saved.`); }
  };
  paint();
  sheet.setAttribute('aria-labelledby', 'sheet-title');
  show(closeBtn(), h('div.labeller', {}, h('div.shot', {}, img), h('div.fields', {}, h('h2', { id: 'sheet-title' }, queue.length > 1 ? `Label ${at + 1} of ${queue.length}` : 'Label this item'), form,
    h('div.foot', {}, !item.ready && h('button.btn', { type: 'button', onclick: () => (at < queue.length - 1 ? labelQueue(queue, at + 1) : sheet.close()) }, 'Later'), save))));
}

// ---- backup --------------------------------------------------------------------------
async function backup() {
  try {
    toast('Preparing backup');
    const blob = await store.makeBackup(S.items, { votes: S.votes, worn: S.worn, tags: S.tags, mine: S.mine, week: S.week, rhythm: S.rhythm });
    const name = `wardrobe-backup-${day()}.json`, file = new File([blob], name, { type: 'application/json' });
    let shared = false;
    if (ios && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); shared = true; } catch (e) { if (e.name === 'AbortError') return toast('Backup cancelled.'); }
    }
    if (!shared) { const url = URL.createObjectURL(blob), a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); }
    S.lastBackup = Date.now(); await store.setMeta('lastBackup', S.lastBackup); render(); toast(`Backup file created (${(blob.size / 1048576).toFixed(1)} MB).`);
  } catch (e) { console.error(e); toast('Backup failed. Your wardrobe is unchanged.'); }
}
const restore = () => chooseFile('.json,application/json', false, async ([f]) => {
  let b;
  try { b = store.parseBackup(await f.text()); } catch (e) { return toast(e.message); }
  // Same item on both sides: keep whichever was edited last.
  const take = b.items.filter((i) => { const mine = byId(i.id); return !mine || i.updatedAt > mine.updatedAt; });
  const votes = { ...b.votes };
  for (const [k, v] of Object.entries(S.votes)) if (!votes[k] || v.at >= votes[k].at) votes[k] = v;
  const seen = new Set(), worn = [...S.worn, ...b.worn].filter((w) => { const k = `${w.date}|${w.shirt}|${w.pant}`; return !seen.has(k) && seen.add(k); }).sort((a, c) => a.date.localeCompare(c.date));
  const tags = { ...S.tags };
  for (const [k, t] of Object.entries(b.tags)) tags[k] = [...new Set([...(tags[k] || []), ...t])];
  const mine = { ...b.mine };
  for (const [k, m] of Object.entries(S.mine)) if (!mine[k] || m.at >= mine[k].at) mine[k] = m;
  const week = { ...b.week, ...S.week }, rhythm = (await store.getMeta('rhythm')) || b.rhythm || S.rhythm;
  try { await store.setMeta('week', week); await store.setMeta('rhythm', rhythm); await store.putItems(take); await store.setMeta('mine', mine); await store.setMeta('tags', tags); await store.setMeta('votes', votes); await store.setMeta('worn', worn); } catch (e) { return storageError(e); }
  for (const i of take) { URL.revokeObjectURL(urls.get(i.id)); urls.delete(i.id); }
  S.items = await store.allItems(); S.votes = votes; S.worn = worn; S.tags = tags; S.mine = mine; S.week = week; S.rhythm = rhythm; render();
  toast(`Restored ${take.length} ${take.length === 1 ? 'item' : 'items'}.${b.skipped ? ` ${b.skipped} could not be read.` : ''}`);
});

// ---- start ---------------------------------------------------------------------------
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); S.installEvent = e; if (S.tab === 'more') render(); });
addEventListener('hashchange', route);
try {
  await store.open();
  [S.items, S.votes, S.worn, S.lastBackup, S.snooze, S.tags, S.mine, S.skips, S.week, S.rhythm] = await Promise.all([store.allItems(), store.getMeta('votes', {}), store.getMeta('worn', []), store.getMeta('lastBackup', 0), store.getMeta('snooze', 0), store.getMeta('tags', {}), store.getMeta('mine', {}), store.getMeta('skips', { date: '', ids: [] }), store.getMeta('week', {}), store.getMeta('rhythm', S.rhythm)]);
  route();
} catch (e) {
  console.error(e);
  $('view').replaceChildren(h('h1', {}, 'Storage is blocked'), h('p.lead', {}, 'This browser will not let the app save anything. Leave private browsing, or open the link in Chrome or Safari.'));
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
