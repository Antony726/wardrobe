// The colours a garment can be labelled with. `neutral` colours pair with almost anything.
const raw = [
  ['white', 'White', '#f7f7f5', 1], ['cream', 'Cream', '#f1e6c8', 1], ['lightgrey', 'Light grey', '#c4c7ca', 1],
  ['grey', 'Grey', '#85898d', 1], ['charcoal', 'Charcoal', '#43474b', 1], ['black', 'Black', '#17181a', 1],
  ['beige', 'Beige', '#d9c7a3', 1], ['khaki', 'Khaki', '#b09a6b', 1], ['tan', 'Tan', '#b98350', 1],
  ['brown', 'Brown', '#6b4428', 1], ['navy', 'Navy', '#1d2a4d', 1], ['denim', 'Denim blue', '#4f6f97', 1],
  ['lightdenim', 'Light denim', '#8fabc6', 1], ['sky', 'Sky blue', '#a9d2f0', 0], ['blue', 'Royal blue', '#2b5fc0', 0],
  ['teal', 'Teal', '#1f7a7d', 0], ['mint', 'Mint', '#b5e0cb', 0], ['green', 'Green', '#2f8a4b', 0],
  ['olive', 'Olive', '#6a6b34', 1], ['bottle', 'Bottle green', '#1d4634', 0], ['yellow', 'Yellow', '#f0cc3c', 0],
  ['mustard', 'Mustard', '#c8962a', 0], ['orange', 'Orange', '#e5792b', 0], ['peach', 'Peach', '#f5bfa0', 0],
  ['pink', 'Pink', '#f0a9bf', 0], ['hotpink', 'Hot pink', '#d63d7d', 0], ['red', 'Red', '#c62b2f', 0],
  ['maroon', 'Maroon', '#6a1f2c', 0], ['lavender', 'Lavender', '#c3b4e0', 0], ['purple', 'Purple', '#673a8c', 0],
];

export function rgbToLab(r, g, b) {
  const lin = (v) => ((v /= 255) > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92);
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const R = lin(r), G = lin(g), B = lin(b);
  const x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047);
  const y = f(0.2126 * R + 0.7152 * G + 0.0722 * B);
  const z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
export const labDist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export const PALETTE = raw.map(([id, name, hex, neutral]) => {
  const n = parseInt(hex.slice(1), 16);
  const lab = rgbToLab(n >> 16, (n >> 8) & 255, n & 255);
  return { id, name, hex, neutral: !!neutral, lab, chroma: Math.hypot(lab[1], lab[2]), hue: (Math.atan2(lab[2], lab[1]) * 180) / Math.PI };
});
export const COLOR = Object.fromEntries(PALETTE.map((c) => [c.id, c]));
export const nearest = (lab) => [...PALETTE].sort((a, b) => labDist(a.lab, lab) - labDist(b.lab, lab));

// Pixels (RGBA) -> up to 5 likely palette ids, best first. Favours the middle of
// the photo and plays down whatever colour fills the corners (usually background).
export function suggestColors(data, w, h) {
  const px = [];
  const corner = Math.max(2, Math.round(Math.min(w, h) * 0.1));
  const corners = [[0, 0], [w - corner, 0], [0, h - corner], [w - corner, h - corner]].map(([x0, y0]) => {
    const sum = [0, 0, 0];
    for (let y = y0; y < y0 + corner; y++) for (let x = x0; x < x0 + corner; x++) {
      const i = (y * w + x) * 4;
      for (let k = 0; k < 3; k++) sum[k] += data[i + k];
    }
    return rgbToLab(...sum.map((v) => v / corner ** 2));
  });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (data[i + 3] < 128) continue;
    const lab = rgbToLab(data[i], data[i + 1], data[i + 2]);
    const dx = x / w - 0.5, dy = y / h - 0.5;
    let weight = Math.exp(-(dx * dx + dy * dy) * 9);
    if (corners.some((c) => labDist(c, lab) < 10)) weight *= 0.1;
    px.push({ lab, weight });
  }
  if (!px.length) return ['grey'];
  // k-means, seeded with points far apart from each other
  const total = [0, 0, 0]; let tw = 0;
  for (const p of px) { tw += p.weight; for (let k = 0; k < 3; k++) total[k] += p.lab[k] * p.weight; }
  let centres = [total.map((v) => v / tw)];
  while (centres.length < 4) {
    let best = px[0], bd = -1;
    for (const p of px) {
      const d = Math.min(...centres.map((c) => labDist(c, p.lab))) * p.weight;
      if (d > bd) { bd = d; best = p; }
    }
    centres.push(best.lab);
  }
  let groups;
  for (let n = 0; n < 8; n++) {
    groups = centres.map(() => ({ w: 0, s: [0, 0, 0] }));
    for (const p of px) {
      let bi = 0, bd = Infinity;
      centres.forEach((c, i) => { const d = labDist(c, p.lab); if (d < bd) { bd = d; bi = i; } });
      groups[bi].w += p.weight;
      for (let k = 0; k < 3; k++) groups[bi].s[k] += p.lab[k] * p.weight;
    }
    centres = groups.map((g, i) => (g.w ? g.s.map((v) => v / g.w) : centres[i]));
  }
  const ranked = groups.map((g, i) => ({ share: g.w / tw, near: nearest(centres[i]) })).sort((a, b) => b.share - a.share);
  const out = [ranked[0].near[0].id];
  for (const g of ranked.slice(1)) if (g.share > 0.15) out.push(g.near[0].id);
  out.push(ranked[0].near[1].id, ranked[0].near[2].id, ranked[0].near[3].id);
  return [...new Set(out)].slice(0, 5);
}
