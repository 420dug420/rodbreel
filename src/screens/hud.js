import { ctx, text, box, wrap, art } from '../engine.js';
import { CONFIG } from '../config.js';
import { localParts } from '../shared/rules.js';

export const PALETTE = {
  boats: ['#c03030', '#3060c0', '#e0c030', '#30a050', '#a040c0', '#e07020', '#e0e0e0', '#303030'],
  caps: ['#2040a0', '#c02020', '#20a040', '#e0e0e0', '#202020', '#e0a020'],
  shirts: ['#30a050', '#c03030', '#3060c0', '#e0c030', '#a040c0', '#808080'],
};

export function clock() {
  const p = localParts(Date.now());
  const h12 = ((p.h + 11) % 12) + 1;
  return `${h12}:${String(p.min).padStart(2, '0')}${p.h < 12 ? 'A' : 'P'}`;
}
export function topHud(tempF) {
  text(`${tempF.toFixed(1)}F`, 4, 4, '#e0f0ff');
  const c = clock(); text(c, CONFIG.W - c.length * 6 - 4, 4, '#e0f0ff');
}
// Guide speech box (bottom). Portrait: assets/ui/guide.png (32x32) or placeholder.
export function speech(msg, x = 40, y = CONFIG.H - 52, w = CONFIG.W - 44) {
  box(x, y, w, 48);
  art('ui/guide', x + 4, y + 8, (px, py) => { ctx.fillStyle = '#c08860'; ctx.fillRect(px, py, 32, 32); ctx.fillStyle = '#402010'; ctx.fillRect(px, py, 32, 8); ctx.fillStyle = '#000'; ctx.fillRect(px + 6, py + 12, 20, 5); });
  wrap(msg, Math.floor((w - 48) / 6)).slice(0, 4).forEach((l, i) => text(l, x + 42, y + 6 + i * 10));
}
export function meter(x, y, h, v, label1, label2, color = '#e03030') {
  ctx.fillStyle = '#000'; ctx.fillRect(x, y, 10, h);
  ctx.fillStyle = '#4090e0'; ctx.fillRect(x - 1, y - 1, 12, 1); ctx.fillRect(x - 1, y + h, 12, 1);
  const f = Math.max(0, Math.min(1, v)) * (h - 2);
  ctx.fillStyle = color; ctx.fillRect(x + 2, y + h - 1 - f, 6, f);
  if (label1) text(label1, x - 6, y - 10, '#fff');
  if (label2) text(label2, x - 6, y + h + 3, '#fff');
}
