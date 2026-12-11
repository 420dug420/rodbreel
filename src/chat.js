// Live feed (catches from everyone + chat) and the chat line. T opens chat, Enter sends, Esc cancels.
import { ctx, text, input, currentScreen } from './engine.js';
import { sendChat, setCatchFeed, online } from './net/net.js';
import { state } from './state.js';

const feed = [];                                   // { s, c, t }
let open = false, buf = '';
export function feedPush(s, c = '#fff') { feed.push({ s: String(s).toUpperCase().slice(0, 60), c, t: performance.now() }); if (feed.length > 30) feed.shift(); }
setCatchFeed(m => {
  if (m.t === 'chat') return feedPush(`${m.who}: ${m.text}`, '#c0e0ff');
  if (m.t === 'escape') return feedPush(m.grew ? `THE MONSTER BROKE OFF ${m.who}. NOW ${m.lb.toFixed(1)} LB` : `THE MONSTER GOT AWAY FROM ${m.who}`, '#ff9040');
  if (m.id === state.profile?.id) return;
  feedPush(`${m.who} LANDED A ${m.lb.toFixed(1)} LB ${m.name}${m.monster ? '  MONSTER!' : ''}`, m.monster ? '#ff9040' : '#f0d060');
});

addEventListener('keydown', e => {
  if (!open) {
    if (e.code === 'KeyT' && !input.textMode && state.profile && [window.screens?.lake, window.screens?.fishing].includes(currentScreen())) {
      open = true; buf = ''; input.chatOpen = true; for (const k in input.down) input.down[k] = false; e.preventDefault();
    }
    return;
  }
  e.preventDefault();
  if (e.key === 'Enter') { if (buf.trim()) { if (online()) sendChat(buf.trim()); feedPush(`${state.profile.name}: ${buf.trim()}${online() ? '' : '  (OFFLINE)'}`, '#c0e0ff'); } close(); }
  else if (e.key === 'Escape') close();
  else if (e.key === 'Backspace') buf = buf.slice(0, -1);
  else if (e.key.length === 1 && buf.length < 120) buf += e.key;
}, true);
function close() { open = false; buf = ''; setTimeout(() => { input.chatOpen = false; }, 0); }

// draw the last few feed lines (8 s each) at x,y; while chatting, the typing line at the bottom of the area
export function drawFeed(x, y, w, h) {
  const now = performance.now(), live = feed.filter(f => open || now - f.t < 8000).slice(open ? -8 : -4);
  live.forEach((f, i) => { const yy = y + i * 10; text(f.s, x + 1, yy + 1, '#000'); text(f.s, x, yy, f.c); });
  if (open) {
    ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(x - 2, y + h - 14, w, 12);
    const s = 'SAY: ' + buf.toUpperCase().slice(-50) + ((performance.now() >> 8) & 1 ? '_' : '');
    text(s, x, y + h - 12, '#fff');
  }
}
