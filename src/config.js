// Edit these to match your art and server.
export const CONFIG = {
  W: 384, H: 288,            // internal resolution = lake.json camera viewport (art hand-off)
  WORKER_URL: '',            // e.g. 'https://bassgame.<you>.workers.dev' — empty = offline mode (local leaderboard)
  PRESENCE_HZ: 5,            // position updates per second sent to the server
  DEBUG: false,
};
// testing: ?worker=http://localhost:8787 overrides WORKER_URL
const q = new URLSearchParams(location.search).get('worker');
if (q) CONFIG.WORKER_URL = q;
