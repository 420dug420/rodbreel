// Lake art + masks from the hand-off. Masks are sampled without filtering (1 byte per map pixel).
import { LAKES } from './shared/lakes.js';
import { getImage, loadImages } from './engine.js';

export const lake = { id: null, w: 0, h: 0, img: null, over: null, boat: null, fish: null };

function maskBytes(img) {
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const px = g.getImageData(0, 0, c.width, c.height).data, out = new Uint8Array(c.width * c.height);
  for (let i = 0, j = 0; i < out.length; i++, j += 4) out[i] = px[j] > 127 ? 1 : 0;
  return out;
}

export async function loadLake(id) {
  const base = `lakes/${id}/`;
  await loadImages([base + 'map', base + 'over', base + 'boatmask', base + 'fishmask']);
  const map = getImage(base + 'map');
  if (!map) throw new Error('lake art missing: assets/' + base + 'map.png');
  Object.assign(lake, { id, w: map.width, h: map.height, img: map, over: getImage(base + 'over') || null,
    boat: maskBytes(getImage(base + 'boatmask')), fish: maskBytes(getImage(base + 'fishmask')) });
}

const at = (m, x, y) => { x |= 0; y |= 0; return x >= 0 && y >= 0 && x < lake.w && y < lake.h && m[y * lake.w + x] === 1; };
export const boatOk = (x, y) => at(lake.boat, x, y);   // white = boat centre allowed
export const fishOk = (x, y) => at(lake.fish, x, y);   // white = fishable water
export { LAKES };
