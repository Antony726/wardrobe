import test from 'node:test';
import assert from 'node:assert/strict';
import { outfits, scorePair, learn, traits, surprise, pairId, planWeek, idle } from '../js/engine.js';
import { suggestColors, COLOR } from '../js/palette.js';

let n = 0;
const mk = (cat, color, o = {}) => ({ id: `${cat}${n++}`, cat, color, color2: '', type: cat === 'shirt' ? 'Formal shirt' : 'Trousers', fabric: 'Cotton', pattern: 'Plain', style: 'formal', ready: true, ...o });

test('classic beats clash', () => {
  const p = mk('pant', 'navy');
  assert.ok(scorePair(mk('shirt', 'white'), p).score > 85);
  assert.ok(scorePair(mk('shirt', 'red'), mk('pant', 'green')).score < 55);
});
test('works without shoes, and adds one when it suits', () => {
  const items = [mk('shirt', 'white'), mk('pant', 'navy')];
  assert.equal(outfits(items).length, 1);
  assert.equal(outfits(items)[0].shoe, null);
  assert.equal(outfits([...items, mk('shoe', 'tan')])[0].shoe.color, 'tan');
});
test('formal shows every formal pair and nothing casual', () => {
  const items = [mk('shirt', 'white'), mk('shirt', 'sky'), mk('shirt', 'red', { style: 'casual' }), mk('pant', 'navy'), mk('pant', 'grey', { style: 'both' }), mk('pant', 'denim', { style: 'casual' })];
  const list = outfits(items, { mode: 'formal' });
  assert.equal(list.length, 4);
  assert.ok(list.every((o) => o.shirt.style !== 'casual' && o.pant.style !== 'casual'));
});
test('anchor, fabric, hidden and unlabelled items', () => {
  const s = mk('shirt', 'white', { fabric: 'Linen' }), p = mk('pant', 'navy');
  const items = [s, mk('shirt', 'sky'), p, mk('pant', 'black', { ready: false })];
  assert.equal(outfits(items, { anchor: p }).length, 2);
  assert.equal(outfits(items, { fabric: 'Linen' }).length, 1);
  assert.equal(outfits(items, { hidden: new Set([pairId(s, p)]) }).length, 1);
});
test('likes and dislikes move similar outfits, not just the same one', () => {
  const s = mk('shirt', 'teal'), p = mk('pant', 'olive'), s2 = mk('shirt', 'teal'), p2 = mk('pant', 'olive');
  const base = scorePair(s2, p2).score;
  assert.ok(scorePair(s2, p2, { taste: learn([{ value: 1, traits: traits(s, p) }]) }).score > base + 5);
  assert.ok(scorePair(s2, p2, { taste: learn([{ value: -1, traits: traits(s, p) }]) }).score < base - 5);
});
test('recently worn drops', () => {
  const s = mk('shirt', 'white'), p = mk('pant', 'navy');
  const worn = [{ date: '2026-12-30', shirt: s.id, pant: p.id }];
  assert.ok(scorePair(s, p, { worn, today: '2026-12-31' }).score < scorePair(s, p, { worn, today: '2027-02-01' }).score);
});
test('large wardrobe is quick and complete; surprise does not repeat', () => {
  const ids = Object.keys(COLOR), items = [];
  for (let i = 0; i < 150; i++) items.push(mk('shirt', ids[i % 30]));
  for (let i = 0; i < 80; i++) items.push(mk('pant', ids[(i * 7) % 30]));
  const t = performance.now(), list = outfits(items);
  assert.equal(list.length, 12000);
  assert.equal(new Set(list.map((o) => o.id)).size, 12000);
  assert.ok(performance.now() - t < 1500);
  for (let i = 0; i < 50; i++) assert.notEqual(surprise(list.slice(0, 5), list[0].id).id, list[0].id);
});
test('colour detection ignores the background', () => {
  const w = 64, d = new Uint8ClampedArray(w * w * 4);
  const paint = (hex, inside) => { const v = parseInt(hex.slice(1), 16); for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
    if (inside !== (x > 16 && x < 48 && y > 12 && y < 54)) continue;
    d.set([v >> 16, (v >> 8) & 255, v & 255, 255], (y * w + x) * 4); } };
  for (const c of ['navy', 'maroon', 'olive', 'sky', 'black', 'pink']) { paint('#c9a27a', false); paint(COLOR[c].hex, true); assert.equal(suggestColors(d, w, w)[0], c); }
});
test('surprise avoids mixing formal and casual when enough outfits match', () => {
  const items = [mk('shirt', 'white'), mk('shirt', 'sky'), mk('shirt', 'grey', { style: 'casual' }), mk('pant', 'navy'), mk('pant', 'charcoal')];
  const list = outfits(items);
  for (let i = 0; i < 100; i++) assert.notEqual(surprise(list).shirt.style, 'casual');
});
const week = ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'];
test('week: right style each day, no shirt twice, no pant two days running', () => {
  const items = [...['white', 'sky', 'pink', 'lightgrey', 'cream'].map((c) => mk('shirt', c)), ...['maroon', 'olive'].map((c) => mk('shirt', c, { style: 'casual' })), ...['navy', 'charcoal', 'black'].map((c) => mk('pant', c)), mk('pant', 'denim', { style: 'casual' })];
  for (let run = 0; run < 20; run++) {
    const plan = planWeek(items, week.map((date, n) => ({ date, mode: n < 5 ? 'formal' : 'casual' })), [], {}, run ? Math.random : undefined);
    assert.equal(Object.keys(plan).length, 6);
    assert.equal(new Set(Object.values(plan).map((o) => o.shirt.id)).size, 6);
    week.forEach((d, n) => { assert.equal(plan[d].shirt.style, n < 5 ? 'formal' : 'casual'); if (n) assert.notEqual(plan[d].pant.id, plan[week[n - 1]].pant.id); });
  }
});
test('week: avoids what is already used, repeats only when out of shirts, skips impossible days', () => {
  const a = mk('shirt', 'white'), b = mk('shirt', 'sky'), p = mk('pant', 'navy'), q = mk('pant', 'charcoal');
  assert.equal(planWeek([a, b, p, q], [{ date: week[1], mode: 'formal' }], [{ date: week[0], shirt: a.id, pant: p.id }])[week[1]].shirt.id, b.id);
  const three = planWeek([a, b, p, q], week.slice(0, 3).map((date) => ({ date, mode: 'formal' })), []);
  assert.equal(three[week[0]].shirt.id, three[week[2]].shirt.id);
  assert.deepEqual(planWeek([a, p], [{ date: week[0], mode: 'casual' }], []), {});
});
test('idle: counts from last wear, or from when it was added', () => {
  const now = Date.parse('2026-12-31T12:00Z'), s = mk('shirt', 'white', { addedAt: now - 90 * 864e5 }), p = mk('pant', 'navy', { addedAt: now - 40 * 864e5 });
  const r = idle([s, p, mk('shoe', 'black')], [{ date: '2026-11-01', shirt: s.id, pant: 'gone' }, { date: '2026-12-21', shirt: s.id, pant: 'gone' }], '2026-12-31', now);
  assert.deepEqual(r.map((x) => [x.item.id, x.days, x.never]), [[p.id, 40, true], [s.id, 10, false]]);
});
