// Edit these to match your art and server.
export const CONFIG = {
  W: 384, H: 288,            // internal resolution = lake.json camera viewport (art hand-off)
  WORKER_URL: 'https://rodbreel.420dirtydoug420.workers.dev',   // the project's Cloudflare worker (free plan); '' = offline mode
  PRESENCE_HZ: 5,            // position updates per second sent to the server
  DEBUG: false,
  DISCORD_CLIENT_ID: '1578992990792450068',   // the Discord application id (Rod and Reel Activity)
};
// inside the Discord Activity everything goes through Discord's proxy: URL mapping /server → the worker
export const IN_DISCORD = new URLSearchParams(location.search).has('frame_id') || /discordsays\.com$/.test(location.hostname);
if (IN_DISCORD) CONFIG.WORKER_URL = location.origin + '/.proxy/server';
// testing: ?worker=http://localhost:8787 overrides WORKER_URL, ?worker= plays offline
const qs = new URLSearchParams(location.search);
if (qs.has('worker')) CONFIG.WORKER_URL = qs.get('worker');   // ?worker= (blank) = offline
