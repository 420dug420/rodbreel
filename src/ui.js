// Menu backgrounds. Style from ?bg= (marina | stage | lake | water) for comparing; default marina.
import { ctx, getImage, sceneSnap } from './engine.js';
import { CONFIG } from './config.js';

const W = CONFIG.W, H = CONFIG.H;
const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('bg') : null;
export let BG_STYLE = q || 'marina';

function cover(img, sx = 0, sy = 0, sw = img.width, sh = img.height) {
  const k = Math.max(W / sw, H / sh), w = sw * k, h = sh * k;
  ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, (W - w) / 2, (H - h) / 2, w, h); ctx.restore();
}
function shade(top, bottom) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, `rgba(6,14,18,${top})`); g.addColorStop(1, `rgba(6,14,18,${bottom})`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}

export function menuBg(style = BG_STYLE) {
  const snap = sceneSnap();
  if (snap && snap.live && style !== 'stage') { ctx.drawImage(snap, 0, 0); ctx.fillStyle = 'rgba(6,14,18,0.35)'; ctx.fillRect(0, 0, W, H); return; }   // in game: menu over the scene
  ctx.fillStyle = '#0a1418'; ctx.fillRect(0, 0, W, H);
  const t = Date.now() / 1000;
  if (style === 'marina' && getImage('startup/marina')) { cover(getImage('startup/marina')); shade(0.35, 0.6); return; }
  if (style === 'stage' && getImage('weighin/stage/marina')) { cover(getImage('weighin/stage/marina')); shade(0.5, 0.78); return; }
  const lake = typeof window !== 'undefined' && window.__lakeImg && window.__lakeImg();
  if (style === 'lake' && lake) {                      // the lake map drifting slowly under a dark wash
    const x = 600 + Math.sin(t / 40) * 200, y = 1400 + Math.cos(t / 55) * 300;
    ctx.save(); ctx.imageSmoothingEnabled = false; ctx.drawImage(lake, x, y, W / 2, H / 2, 0, 0, W, H); ctx.restore();
    shade(0.6, 0.8); return;
  }
  // water: deep gradient with slow light shafts
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#1d5a63'); g.addColorStop(0.5, '#0e333d'); g.addColorStop(1, '#061820');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 6; i++) {
    const x = ((i * 83 + t * 6) % (W + 120)) - 60;
    ctx.fillStyle = 'rgba(120,200,200,0.05)'; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 30, 0); ctx.lineTo(x - 40, H); ctx.lineTo(x - 90, H); ctx.fill();
  }
  ctx.restore();
}
