// Cloudflare Worker (free tier), deployed as "rodbreel" → https://rodbreel.420dirtydoug420.workers.dev
// Build with: node tools/build-worker.mjs → server/worker.js, then upload (Cloudflare connector or dashboard).
// Bindings (wrangler.toml or dashboard): Durable Object classes Tournament + Index (SQLite-backed).
//
// Routes
//   GET  /ws?tid&id              presence websocket (positions + catch feed)
//   POST /cast  {tid,id,spotId,lureIdx,color}         one encounter roll per cast at that POI; server decides species + weight
//   POST /land  {tid,id,name,look,fishId}             records a landed fish (and hands back any lures it held)
//   POST /escape {tid,id,fishId,how,lureIdx,color}    a hooked fish got away: a snap leaves the lure in its mouth;
//                                                     the monster grows (once per angler per day) and remembers who
//   GET  /me?tid&id              my catches today
//   GET  /board?tid              leaderboard (best 5 per angler)
//   GET  /pending?id             latest closed tournament this angler played and hasn't seen
//   POST /ack   {id,tid}
//   POST /token {code,client_id}   Discord Activity sign-in (needs secret DISCORD_CLIENT_SECRET)

/*@@SHARED@@*/

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', ...CORS } });
const bad = (m, s = 400) => json({ error: m }, s);
const isTid = t => /^\d{4}-\d{2}-\d{2}$/.test(t || '');
const isId = t => typeof t === 'string' && t.length > 0 && t.length <= 64;

// Discord Activity: swap the authorize code for an access token. The client secret is a worker secret
// (DISCORD_CLIENT_SECRET, set in the Cloudflare dashboard); the client id is public.
async function discordToken(body, env) {
  const id = env.DISCORD_CLIENT_ID || String((body && body.client_id) || ''), secret = env.DISCORD_CLIENT_SECRET;
  if (!secret || !/^\d{5,25}$/.test(id) || !body || typeof body.code !== 'string') return bad('token setup', 500);
  const r = await fetch('https://discord.com/api/oauth2/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: id, client_secret: secret, grant_type: 'authorization_code', code: body.code }) });
  const j = await r.json().catch(() => ({}));
  return j.access_token ? json({ access_token: j.access_token }) : bad('token', 401);
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    const url = new URL(req.url);
    const path = url.pathname.replace(/^\/\.proxy/, '').replace(/^\/(server|api)(?=\/)/, '');   // Discord proxy: /.proxy/server/... → /...
    let body = null;
    if (req.method === 'POST') { try { body = await req.json(); } catch { return bad('json'); } }
    const q = k => url.searchParams.get(k) || (body && body[k]);
    if (path === '/token') return discordToken(body, env);                  // Discord Activity sign-in
    if (path === '/pending' || path === '/ack') {
      const id = q('id'); if (!isId(id)) return bad('id');
      return env.INDEX.get(env.INDEX.idFromName('index')).fetch(new Request('https://x' + path, { method: 'POST', body: JSON.stringify({ id, tid: q('tid') }) }));
    }
    const tid = q('tid'); if (!isTid(tid)) return bad('tid');
    const stub = env.TOURNAMENT.get(env.TOURNAMENT.idFromName(tid));
    if (path === '/ws') return stub.fetch(req);
    return stub.fetch(new Request('https://x' + path, { method: 'POST', body: JSON.stringify({ ...(body || {}), tid, id: q('id') }) }));
  },
};

export class Tournament {
  constructor(ctx, env) {
    this.ctx = ctx; this.env = env; this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS hooks (fish_id TEXT PRIMARY KEY, player TEXT, sp INT, cls INT, lb REAL, stamina INT, t INT, landed INT DEFAULT 0)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS catches (player TEXT, name TEXT, sp INT, lb REAL, t INT, look TEXT)`);
    try { this.sql.exec(`ALTER TABLE catches ADD COLUMN released INT DEFAULT 0`); } catch {}   // player let it go (livewell limit / non-bass)
    this.sql.exec(`CREATE TABLE IF NOT EXISTS lastHook (player TEXT PRIMARY KEY, t INT)`);
    // daily-seed fish: which slots are fished out (shared by every player); hooks remember the slot they came from
    this.sql.exec(`CREATE TABLE IF NOT EXISTS caught (spot TEXT, slot INT, gen INT, at INT, PRIMARY KEY (spot, slot))`);
    for (const c of ['spot TEXT', 'slot INT', 'gen INT', 'monster INT DEFAULT 0']) try { this.sql.exec(`ALTER TABLE hooks ADD COLUMN ${c}`); } catch {}
    // lures left in fish mouths today (line snapped); the monster's lures live with it in Index
    this.sql.exec(`CREATE TABLE IF NOT EXISTS lurefish (spot TEXT, slot INT, gen INT, lure INT, color INT, name TEXT)`);
    this.mon = null;                                                // cached monster row from Index
  }
  open(tid) { return tournamentId(Date.now()) === tid; }

  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === '/ws') return this.ws(req, url);
    const b = await req.json();
    const now = Date.now();
    if (url.pathname === '/cast') {
      if (!this.open(b.tid)) return bad('closed', 409);
      if (!isId(b.id)) return bad('id');
      const lureIdx = b.lureIdx | 0, color = b.color ? 1 : 0;
      const lakeId = lakeFor(b.tid), spot = spotById(lakeId, String(b.spotId || ''));
      if (lureIdx < 0 || lureIdx >= LURES.length || !spot) return bad('args');
      const last = this.sql.exec(`SELECT t FROM lastHook WHERE player=?`, b.id).toArray()[0];
      if (last && now - last.t < 2500) return bad('slow down', 429);
      this.sql.exec(`INSERT OR REPLACE INTO lastHook VALUES (?,?)`, b.id, now);
      const hour = localParts(now).h;
      const tempF = waterTemp(lakeId, spot, hour, weatherFor(b.tid), b.tid);
      const f = rollCast({ lakeId, spotId: spot.id, lureIdx, color, tempF, hour }, crypto.getRandomValues(new Uint32Array(1))[0]);
      if (!f) return json({ none: true, spot: spot.id, tempF });
      const fishId = crypto.randomUUID();
      this.sql.exec(`INSERT INTO hooks VALUES (?,?,?,?,?,?,?,0)`, fishId, b.id, f.sp, f.cls, f.lb, f.stamina, now);
      return json({ fishId, ...f, spot: spot.id, tempF });
    }
    // the fish at a spot right now (seeded by the tournament, minus slots still empty after a catch)
    if (url.pathname === '/spot') return json({ fish: await this.fishAt(b.tid, String(b.spotId || '')) });
    // a player's lure drew one of those fish: remember it so /land can record the catch and empty the slot
    if (url.pathname === '/hook') {
      if (!this.open(b.tid)) return bad('closed', 409);
      if (!isId(b.id)) return bad('id');
      const last = this.sql.exec(`SELECT t FROM lastHook WHERE player=?`, b.id).toArray()[0];
      if (last && now - last.t < 1500) return bad('slow down', 429);
      this.sql.exec(`INSERT OR REPLACE INTO lastHook VALUES (?,?)`, b.id, now);
      const f = (await this.fishAt(b.tid, String(b.spotId || ''))).find(x => x.slot === (b.slot | 0));
      if (!f) return bad('gone', 410);                              // someone else caught it first
      const fishId = crypto.randomUUID();
      this.sql.exec(`INSERT INTO hooks (fish_id, player, sp, cls, lb, stamina, t, landed, spot, slot, gen, monster) VALUES (?,?,?,?,?,?,?,0,?,?,?,?)`,
        fishId, b.id, f.sp, f.cls, f.lb, f.stamina, now, String(b.spotId), f.slot, f.gen, f.monster ? 1 : 0);
      return json({ fishId, ...f });
    }
    if (url.pathname === '/land') {
      if (!this.open(b.tid)) return bad('closed', 409);
      const h = this.sql.exec(`SELECT * FROM hooks WHERE fish_id=? AND player=?`, b.fishId, b.id).toArray()[0];
      if (!h || h.landed) return bad('unknown fish', 404);
      const minMs = minFightMs(h.stamina) - 500;                   // from the cast; small allowance for latency
      if (now - h.t < minMs) return bad('too fast', 409);
      if (now - h.t > 10 * 60000) return bad('expired', 410);
      const name = String(b.name || 'ANGLER').toUpperCase().replace(/[^A-Z0-9 \-]/g, '').slice(0, 12) || 'ANGLER';
      this.sql.exec(`UPDATE hooks SET landed=1 WHERE fish_id=?`, b.fishId);
      const look = String(b.look || '').replace(/[^a-z0-9_\/|]/g, '').slice(0, 64);
      this.sql.exec(`INSERT INTO catches (player, name, sp, lb, t, look) VALUES (?,?,?,?,?,?)`, b.id, name, h.sp, h.lb, now, look);
      await this.env.INDEX.get(this.env.INDEX.idFromName('index')).fetch(new Request('https://x/played', { method: 'POST', body: JSON.stringify({ id: b.id, tid: b.tid }) }));
      const c = { sp: h.sp, lb: h.lb, name: SPECIES[h.sp].name, at: now, monster: !!h.monster, lures: [] };
      if (h.monster) {                                              // the monster is landed: it hands back every lure it held; a new one starts tomorrow
        const m = await this.index('/monster-caught', { lake: lakeFor(b.tid) }); this.mon = null;
        if (m && m.lb) { c.lures = JSON.parse(m.lures || '[]'); c.title = monsterTitle(m); }
      } else if (h.spot != null) {
        c.lures = this.sql.exec(`SELECT lure, color, name FROM lurefish WHERE spot=? AND slot=? AND gen=?`, h.spot, h.slot, h.gen | 0).toArray();
        this.sql.exec(`DELETE FROM lurefish WHERE spot=? AND slot=? AND gen=?`, h.spot, h.slot, h.gen | 0);
      }
      if (h.spot != null) {                                         // that fish is gone for everyone until a new one moves in
        this.sql.exec(`INSERT OR REPLACE INTO caught VALUES (?,?,?,?)`, h.spot, h.slot, (h.gen | 0) + 1, now);
        this.broadcast({ t: 'gone', spot: h.spot, slot: h.slot });
      }
      this.broadcast({ t: 'catch', id: b.id, who: name, ...c });
      return json({ ok: true, catch: c });
    }
    if (url.pathname === '/escape') {
      const h = this.sql.exec(`SELECT * FROM hooks WHERE fish_id=? AND player=?`, b.fishId, b.id).toArray()[0];
      if (!h || h.landed) return bad('unknown fish', 404);
      this.sql.exec(`UPDATE hooks SET landed=2 WHERE fish_id=?`, b.fishId);   // 2 = got away
      const name = String(b.name || 'ANGLER').toUpperCase().replace(/[^A-Z0-9 \-]/g, '').slice(0, 12) || 'ANGLER';
      const snap = b.how === 'snap', lure = b.lureIdx | 0, color = b.color ? 1 : 0, keep = snap && lure >= 0 && lure < LURES.length;
      if (h.monster) {
        const m = await this.index('/monster-escape', { lake: lakeFor(b.tid), lb: h.lb, who: b.id, name, tid: b.tid, lure: keep ? { lure, color, name } : null });
        this.mon = m;
        const out = { monster: true, lb: m.lb, grew: m.grew, title: monsterTitle(m), lures: JSON.parse(m.lures || '[]') };
        this.broadcast({ t: 'escape', who: name, ...out });
        return json(out);
      }
      if (keep && h.spot != null) this.sql.exec(`INSERT INTO lurefish VALUES (?,?,?,?,?,?)`, h.spot, h.slot, h.gen | 0, lure, color, name);
      return json({ monster: false, lures: h.spot != null ? this.sql.exec(`SELECT lure, color, name FROM lurefish WHERE spot=? AND slot=? AND gen=?`, h.spot, h.slot, h.gen | 0).toArray() : [] });
    }
    if (url.pathname === '/me') return json({ catches: this.sql.exec(`SELECT sp, lb, t AS at, released FROM catches WHERE player=? ORDER BY t`, b.id).toArray() });
    if (url.pathname === '/release') { this.sql.exec(`UPDATE catches SET released=1 WHERE player=? AND t=?`, b.id, Number(b.at) || 0); return json({ ok: true }); }
    if (url.pathname === '/board') return json(this.board(b.tid));
    return bad('route', 404);
  }

  async index(path, body) {
    const r = await this.env.INDEX.get(this.env.INDEX.idFromName('index')).fetch(new Request('https://x' + path, { method: 'POST', body: JSON.stringify(body) }));
    return r.json();
  }
  async monster(lake) {                                             // the lake's lasting monster (null until it first gets away)
    if (!this.mon || Date.now() - this.mon.at > 60000) { const m = await this.index('/monster', { lake }); this.mon = { ...m, at: Date.now() }; }
    return this.mon.lb ? this.mon : null;
  }

  async fishAt(tid, spotId) {
    const lakeId = lakeFor(tid), spot = spotId === 'open_water' ? OPEN_WATER : spotById(lakeId, spotId);
    if (!spot) return [];
    const done = new Map(this.sql.exec(`SELECT slot, gen, at FROM caught WHERE spot=?`, spot.id).toArray().map(r => [r.slot, r])), now = Date.now(), out = [];
    for (let s = 0; s < slotsFor(spot, tid, now); s++) {
      const e = done.get(s);
      if (e && now - e.at < REFILL_MS) continue;
      const f = slotFish(tid, lakeId, spot, s, e ? e.gen : 0); if (!f) continue;
      if (f.monster) {                                              // it carries its size, name and lures from day to day
        const m = await this.monster(lakeId);
        if (m) { f.lb = m.lb; f.stamina = Math.round(m.lb * 5 * (f.type < 2 ? 1.25 : 0.8)); f.title = monsterTitle(m); f.lures = JSON.parse(m.lures || '[]'); }
      } else f.lures = this.sql.exec(`SELECT lure, color, name FROM lurefish WHERE spot=? AND slot=? AND gen=?`, spot.id, s, f.gen).toArray();
      out.push(f);
    }
    return out;
  }

  board(tid) {
    const rows = this.sql.exec(`SELECT player, name, sp, lb, look FROM catches WHERE released=0`).toArray()
      .map(r => ({ ...r, score: scoreLb(r) })).sort((a, b) => b.score - a.score);
    const by = new Map();
    let bonus = null;   // side award: heaviest non-bass fish of the day
    for (const r of rows) {
      const e = by.get(r.player) || { id: r.player, name: r.name, look: r.look, fish: 0, total: 0, big: 0 };
      if (e.fish < RULES.scoreFish) { e.fish++; e.total += r.score; }
      if (isBass(r.sp)) e.big = Math.max(e.big, r.lb);
      // side award for non-bass is off while only bass score
      e.name = r.name; by.set(r.player, e);
    }
    const list = [...by.values()].map(e => ({ ...e, total: Math.round(e.total * 10) / 10 }))
      .sort((a, b) => b.total - a.total || b.big - a.big);
    return { tid, closed: !this.open(tid), lake: lakeFor(tid), rows: list, bonus };
  }

  // ---- presence (hibernating websockets) ----
  ws(req, url) {
    if (req.headers.get('upgrade') !== 'websocket') return bad('upgrade', 426);
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1], [url.searchParams.get('id') || 'anon']);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }
  webSocketMessage(ws, msg) {
    let m; try { m = JSON.parse(msg); } catch { return; }
    const id = this.ctx.getTags(ws)[0];
    if (m.t === 'chat') {                                           // in-game chat: relayed to everyone, no filter
      const text = String(m.text || '').slice(0, 120); if (!text) return;
      return this.broadcast({ t: 'chat', id, who: String(m.name || '').toUpperCase().slice(0, 12), text });
    }
    if (m.t !== 'pos') return;
    const out = JSON.stringify({ t: 'pos', id, name: String(m.name || '').slice(0, 12), boat: m.boat | 0, x: +m.x || 0, y: +m.y || 0, a: +m.a || 0, mode: String(m.mode || '').slice(0, 10) });
    for (const o of this.ctx.getWebSockets()) if (o !== ws) try { o.send(out); } catch {}
  }
  webSocketClose(ws) { const id = this.ctx.getTags(ws)[0]; this.broadcast({ t: 'bye', id }, ws); }
  broadcast(m, except) { const s = JSON.stringify(m); for (const o of this.ctx.getWebSockets()) if (o !== except) try { o.send(s); } catch {} }
}

// Who played which tournament, and which weigh-ins they have seen.
export class Index {
  constructor(ctx, env) {
    this.ctx = ctx; this.env = env; this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS played (player TEXT, tid TEXT, seen INT DEFAULT 0, PRIMARY KEY (player, tid))`);
    // one lasting monster per lake: weight, who it got away from (ids + names), the lures in its mouth, growth per angler per day
    this.sql.exec(`CREATE TABLE IF NOT EXISTS monster (lake TEXT PRIMARY KEY, lb REAL, who TEXT, names TEXT, lures TEXT, grown TEXT)`);
  }
  async fetch(req) {
    const url = new URL(req.url), b = await req.json();
    if (url.pathname === '/played') { this.sql.exec(`INSERT OR IGNORE INTO played (player, tid) VALUES (?,?)`, b.id, b.tid); return json({ ok: true }); }
    if (url.pathname === '/ack') { this.sql.exec(`UPDATE played SET seen=1 WHERE player=? AND tid=?`, b.id, b.tid); return json({ ok: true }); }
    if (url.pathname === '/monster') return json(this.sql.exec(`SELECT * FROM monster WHERE lake=?`, b.lake).toArray()[0] || {});
    if (url.pathname === '/monster-caught') {
      const m = this.sql.exec(`SELECT * FROM monster WHERE lake=?`, b.lake).toArray()[0] || {};
      this.sql.exec(`DELETE FROM monster WHERE lake=?`, b.lake); return json(m);
    }
    if (url.pathname === '/monster-escape') {
      const m = this.sql.exec(`SELECT * FROM monster WHERE lake=?`, b.lake).toArray()[0] || { lake: b.lake, lb: +b.lb || 20, who: '[]', names: '[]', lures: '[]', grown: '[]' };
      const who = JSON.parse(m.who), names = JSON.parse(m.names), lures = JSON.parse(m.lures), grown = JSON.parse(m.grown), key = b.tid + ':' + b.who;
      if (!who.includes(b.who)) { who.push(b.who); names.push(b.name); }
      let grew = 0;
      if (!grown.includes(key)) { grown.push(key); const nlb = Math.min(MONSTER_MAX_LB, Math.round(m.lb * MONSTER_GROW * 10) / 10); grew = Math.round((nlb - m.lb) * 10) / 10; m.lb = nlb; }
      if (b.lure) lures.push(b.lure);
      const row = { lake: b.lake, lb: m.lb, who: JSON.stringify(who), names: JSON.stringify(names), lures: JSON.stringify(lures.slice(-12)), grown: JSON.stringify(grown.slice(-200)) };
      this.sql.exec(`INSERT OR REPLACE INTO monster VALUES (?,?,?,?,?,?)`, row.lake, row.lb, row.who, row.names, row.lures, row.grown);
      return json({ ...row, grew });
    }
    if (url.pathname === '/pending') {
      const cur = tournamentId(Date.now());
      const row = this.sql.exec(`SELECT tid FROM played WHERE player=? AND seen=0 AND tid<? ORDER BY tid DESC LIMIT 1`, b.id, cur).toArray()[0];
      if (!row) return json({});
      const t = this.env.TOURNAMENT.get(this.env.TOURNAMENT.idFromName(row.tid));
      return t.fetch(new Request('https://x/board', { method: 'POST', body: JSON.stringify({ tid: row.tid }) }));
    }
    return bad('route', 404);
  }
}
