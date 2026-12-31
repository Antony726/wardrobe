import { suggestColors, rgbToLab, nearest } from './palette.js';
async function decode(file) {
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* try <img> below */ }
  const url = URL.createObjectURL(file);
  try { const img = new Image(); img.src = url; await img.decode(); return img; } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
}
function draw(src, max) {
  const w = src.naturalWidth || src.width, h = src.naturalHeight || src.height, k = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(src, 0, 0, c.width, c.height);
  return c;
}
// Shrinks a photo for storage and guesses its colours. Re-encoding also drops GPS and camera data.
export async function readPhoto(file) {
  const src = await decode(file), big = draw(src, 1000), small = draw(big, 72);
  src.close?.();
  const photo = await new Promise((r) => big.toBlob(r, 'image/jpeg', 0.82));
  if (!photo) throw new Error('Could not read photo');
  return { photo, guesses: suggestColors(small.getContext('2d').getImageData(0, 0, small.width, small.height).data, small.width, small.height) };
}
// Colour under a tap. fx, fy are 0..1 positions inside the shown image.
export function colorAt(img, fx, fy) {
  const c = draw(img, 300), r = 4;
  const x = Math.max(0, Math.min(c.width - r * 2, Math.round(fx * c.width) - r)), y = Math.max(0, Math.min(c.height - r * 2, Math.round(fy * c.height) - r));
  const d = c.getContext('2d').getImageData(x, y, r * 2, r * 2).data, s = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) s[k] += d[i + k];
  return nearest(rgbToLab(...s.map((v) => v / (d.length / 4)))).slice(0, 4).map((p) => p.id);
}
