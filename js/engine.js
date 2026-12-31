// Outfit matching. Pure functions, no browser code, so it can be tested in Node.
import { COLOR } from './palette.js';

const key = (a, b) => [a, b].sort().join('+');
const table = (spec, value) => Object.entries(spec).flatMap(([a, list]) => list.split(' ').map((b) => [key(a, b), value]));

const CLASSIC = new Map(table({
  white: 'navy black denim lightdenim beige khaki charcoal olive grey brown', sky: 'navy charcoal grey beige khaki denim',
  navy: 'beige khaki grey lightgrey cream tan', black: 'grey lightgrey beige denim lightdenim khaki cream',
  pink: 'navy grey charcoal denim', lavender: 'charcoal navy grey', maroon: 'beige grey navy black khaki denim',
  olive: 'beige black cream denim', mustard: 'navy denim charcoal', bottle: 'beige khaki cream black',
  cream: 'brown denim', peach: 'navy beige denim', brown: 'beige denim lightdenim', teal: 'beige charcoal navy',
  blue: 'white beige grey khaki', red: 'black denim navy', yellow: 'navy denim', mint: 'navy beige charcoal',
  green: 'beige white navy', purple: 'charcoal grey black', charcoal: 'lightgrey',
}, 1));
const CLASH = new Map(table({
  black: 'navy brown', brown: 'charcoal grey', red: 'green pink hotpink orange purple', orange: 'purple pink hotpink',
  green: 'blue purple orange', maroon: 'brown red', olive: 'khaki', yellow: 'pink cream',
}, 0.3));

function colorScore(a, b) {
  const A = COLOR[a], B = COLOR[b];
  if (!A || !B) return 0.5;
  if (a === b) return { black: 0.75, white: 0.6 }[a] ?? (A.neutral ? 0.42 : 0.3);
  const k = key(a, b);
  const contrast = Math.min(Math.abs(A.lab[0] - B.lab[0]) / 50, 1);
  if (CLASSIC.has(k)) return 0.93 + 0.07 * contrast;
  if (CLASH.has(k)) return CLASH.get(k);
  if (A.neutral && B.neutral) return 0.55 + 0.3 * contrast;
  if (A.neutral || B.neutral) return 0.6 + 0.26 * contrast;
  let d = Math.abs(A.hue - B.hue); if (d > 180) d = 360 - d;
  const soft = Math.min(A.chroma, B.chroma) < 30 ? 0.1 : 0;
  return (d < 35 || d > 145 ? 0.42 : 0.28) + 0.15 * contrast + soft;
}

const contrastBand = (s, p) => {
  const d = Math.abs(COLOR[s.color].lab[0] - COLOR[p.color].lab[0]);
  return d > 40 ? 'high' : d > 18 ? 'mid' : 'low';
};
const fits = (item, mode) => !mode || mode === 'all' || item.style === mode || item.style === 'both';

function fabricScore(s, p) {
  const f = [s.fabric, p.fabric];
  if (f[0] === 'Denim' && f[1] === 'Denim') return contrastBand(s, p) === 'low' ? 0.2 : 0.6;
  if (f.includes('Linen') && (f.includes('Wool') || f.includes('Corduroy'))) return 0.2;
  if (f[0] === 'Linen' && f[1] === 'Linen') return 1;
  if (f.includes('Linen') && f.includes('Cotton')) return 1;
  if (f.includes('Silk') && f.includes('Denim')) return 0.4;
  return 0.8;
}

// ---- personal taste ------------------------------------------------------
export const pairId = (s, p) => `${s.id}|${p.id}`;
const WEIGHT = { pair: 8, top: 3, bottom: 3, pattern: 3, type: 4, fabric: 3, contrast: 4 };
export function traits(s, p) {
  return [`pair:${s.color}+${p.color}`, `top:${s.color}`, `bottom:${p.color}`, `pattern:${s.pattern}+${p.pattern}`,
    `type:${s.type}+${p.type}`, `fabric:${s.fabric}+${p.fabric}`, `contrast:${contrastBand(s, p)}`];
}
// votes: [{ value: 1 like | -1 dislike | 0.5 worn, traits }]
export function learn(votes) {
  const taste = new Map();
  for (const v of votes) for (const t of v.traits) taste.set(t, (taste.get(t) || 0) + v.value);
  return taste;
}
export function tasteScore(taste, s, p) {
  let sum = 0;
  for (const t of traits(s, p)) if (taste.has(t)) sum += WEIGHT[t.split(':')[0]] * Math.tanh(taste.get(t) / 2);
  return Math.max(-25, Math.min(25, sum));
}

// ---- scoring --------------------------------------------------------------
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

export function scorePair(s, p, ctx = {}) {
  const { taste = new Map(), worn = [], today } = ctx;
  const why = [];
  const S = COLOR[s.color], P = COLOR[p.color];
  let c = colorScore(s.color, p.color);
  const seconds = [];
  if (s.color2 && s.color2 !== p.color) seconds.push(colorScore(s.color2, p.color));
  if (p.color2 && p.color2 !== s.color) seconds.push(colorScore(s.color, p.color2));
  if (seconds.length) c = c * 0.75 + (seconds.reduce((a, b) => a + b, 0) / seconds.length) * 0.25;
  const echo = s.color2 === p.color || p.color2 === s.color;
  if (echo) c = Math.min(1, c + 0.12);

  const like = tasteScore(taste, s, p);
  if (like > 6) why.push('Similar to outfits you like');
  const band = contrastBand(s, p);
  if (echo) why.push(`The ${(s.color2 === p.color ? P : S).name.toLowerCase()} appears in both pieces`);
  if (CLASSIC.has(key(s.color, p.color))) why.push(`${S.name} with ${P.name.toLowerCase()} is a classic pair`);
  else if (CLASH.has(key(s.color, p.color))) why.push(`${S.name} and ${P.name.toLowerCase()} can fight each other`);
  else if (s.color === p.color) why.push(`One colour from top to bottom`);
  else if (band === 'high') why.push(S.lab[0] > P.lab[0] ? 'Light top, dark bottom: clear contrast' : 'Dark top, light bottom: clear contrast');
  else if (S.neutral || P.neutral) why.push(`${(S.neutral ? S : P).name} keeps it calm`);
  else why.push(c > 0.5 ? 'Two colours that sit well together' : 'A bold colour mix');

  const plain = [s, p].filter((i) => i.pattern === 'Plain').length;
  const pat = [0.15, 1, 0.85][plain];
  if (plain === 1) why.push(`Plain ${s.pattern === 'Plain' ? 'top' : 'pant'} balances the ${(s.pattern === 'Plain' ? p : s).pattern.toLowerCase()} ${s.pattern === 'Plain' ? 'pant' : 'top'}`);
  if (plain === 0) why.push('Two patterns together is busy');
  const mismatch = s.style !== p.style && s.style !== 'both' && p.style !== 'both';
  if (mismatch) why.push('Mixes formal and casual');
  if (s.fabric === 'Linen' && p.fabric === 'Linen') why.push('Linen on linen, good for hot days');

  let score = 100 * (0.55 * c + 0.15 * pat + 0.2 * (mismatch ? 0.1 : 1) + 0.1 * fabricScore(s, p)) + like;
  // A real clash should not be rescued by everything else being right.
  if (c < 0.35) score -= 12;
  if (today) for (const w of worn) {
    const d = daysBetween(w.date, today);
    if (d < 0) continue;
    if (w.shirt === s.id && w.pant === p.id && d < 14) score -= 14 - d;
    else if (w.shirt === s.id && d < 4) score -= 8 - d * 2;
  }
  score = Math.max(0, Math.min(100, score));
  return { score, why: why.slice(0, 2), tier: score >= 85 ? 'Great match' : score >= 70 ? 'Good match' : score >= 55 ? 'Okay match' : 'Weak match' };
}

export function pickShoe(shoes, s, p, mode) {
  let best = null, top = 0.5;
  for (const sh of shoes) {
    if (!fits(sh, mode)) continue;
    const outfitStyle = p.style === 'both' ? s.style : p.style;
    let v = colorScore(sh.color, p.color) * 0.7 + colorScore(sh.color, s.color) * 0.3;
    if (sh.color === p.color) v = Math.max(v, 0.8);
    if (outfitStyle !== 'both' && !fits(sh, outfitStyle)) v -= 0.4;
    if (v > top) { top = v; best = sh; }
  }
  return best;
}

// Every shirt + pant combination, best first. Shoes are added when some suit, never required.
export function outfits(items, opts = {}) {
  const { mode = 'all', fabric = null, anchor = null, hidden = new Set() } = opts;
  const ready = items.filter((i) => i.ready);
  const pool = (cat) => (anchor?.cat === cat ? [anchor] : ready.filter((i) => i.cat === cat && fits(i, mode)));
  const shoes = ready.filter((i) => i.cat === 'shoe');
  const all = [];
  for (const s of pool('shirt')) for (const p of pool('pant')) {
    if (hidden.has(pairId(s, p))) continue;
    if (fabric && s.fabric !== fabric && p.fabric !== fabric) continue;
    all.push({ id: pairId(s, p), shirt: s, pant: p, ...scorePair(s, p, opts) });
  }
  all.sort((a, b) => b.score - a.score);
  const list = spread(all);
  for (const o of list) o.shoe = pickShoe(shoes, o.shirt, o.pant, mode);
  return list;
}

// Stop one very matchable pant from filling the whole first screen.
function spread(sorted, n = 40) {
  const seen = new Map(), out = [], rest = sorted.slice();
  while (out.length < n && rest.length) {
    let bi = 0, bv = -Infinity;
    for (let i = 0; i < rest.length; i++) {
      if (rest[i].score <= bv) break;
      const v = rest[i].score - 5 * (seen.get(rest[i].shirt.id) || 0) - 3 * (seen.get(rest[i].pant.id) || 0);
      if (v > bv) { bv = v; bi = i; }
    }
    const [o] = rest.splice(bi, 1);
    for (const id of [o.shirt.id, o.pant.id]) seen.set(id, (seen.get(id) || 0) + 1);
    out.push(o);
  }
  return out.concat(rest);
}

// Random, but only among outfits that genuinely match (falls back to the best few).
export function surprise(list, lastId, rnd = Math.random) {
  let pool = list.filter((o) => o.score >= 80);
  if (pool.length < 3) pool = list.slice(0, 5);
  if (pool.length > 1) pool = pool.filter((o) => o.id !== lastId);
  return pool[Math.floor(rnd() * pool.length)] || null;
}

// ---- week planner ------------------------------------------------------------
// Ranks outfits for one day, given what the rest of that week already uses:
// [{ date, shirt, pant }] with item ids. A repeated shirt loses more than any score gap,
// so it only comes back when nothing else is left, and then after the longest rest.
export function rankForDay(list, date, used, rnd = () => 0) {
  return list.filter((o) => o.score >= 55).map((o) => {
    const gaps = used.filter((u) => u.shirt === o.shirt.id).map((u) => Math.abs(daysBetween(u.date, date)));
    const pants = used.filter((u) => u.pant === o.pant.id).map((u) => Math.abs(daysBetween(u.date, date)));
    let v = o.score + rnd() * 10 - pants.length * 6 - (pants.includes(1) ? 25 : 0);
    if (gaps.length) v -= 80 - Math.min(...gaps) * 3;
    return { ...o, value: v, repeat: gaps.length > 0 };
  }).sort((a, b) => b.value - a.value);
}
// days: [{ date, mode }] to fill. Returns { date: outfit } and leaves out days with no match.
export function planWeek(items, days, used, opts = {}, rnd) {
  const lists = {}, plan = {}, taken = [...used];
  for (const { mode } of days) lists[mode] ||= outfits(items, { ...opts, mode });
  // Days with the fewest shirts to choose from pick first.
  const choice = (m) => new Set(lists[m].filter((o) => o.score >= 55).map((o) => o.shirt.id)).size;
  for (const d of [...days].sort((a, b) => choice(a.mode) - choice(b.mode) || a.date.localeCompare(b.date))) {
    const o = rankForDay(lists[d.mode], d.date, taken, rnd)[0];
    if (o) { plan[d.date] = o; taken.push({ date: d.date, shirt: o.shirt.id, pant: o.pant.id }); }
  }
  return plan;
}

// ---- forgotten clothes ---------------------------------------------------------
// Every shirt and pant with how long it has been left alone, longest first.
export function idle(items, worn, today, now = Date.now()) {
  const last = new Map();
  for (const w of worn) for (const id of [w.shirt, w.pant]) if (w.date <= today && w.date > (last.get(id) || '')) last.set(id, w.date);
  return items.filter((i) => i.ready && i.cat !== 'shoe').map((item) => {
    const date = last.get(item.id);
    return { item, never: !date, days: date ? daysBetween(date, today) : Math.max(0, Math.floor((now - item.addedAt) / 864e5)) };
  }).sort((a, b) => b.days - a.days);
}
