// Edit these to match your art and server.
export const CONFIG = {
  W: 384, H: 288,            // internal resolution = lake.json camera viewport (art hand-off)
  WORKER_URL: 'https://rodbreel.420dirtydoug420.workers.dev',   // the project's Cloudflare worker (free plan); '' = offline mode
  PRESENCE_HZ: 5,            // position updates per second sent to the server
  DEBUG: false,
};
// testing: ?worker=http://localhost:8787 overrides WORKER_URL
const q = new URLSearchParams(location.search).get('worker');
if (q) CONFIG.WORKER_URL = q;
