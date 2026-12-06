// Cache-busting for every push: writes an import map into index.html and test.html that maps each module
// (src/**/*.js, vendor/*.js) to the same file with ?v=<version>, and sets window.__V so images and sounds load
// with the same ?v. Discord's proxy and browsers keep old copies of plain URLs; a new version means new URLs.
// Run before every push: node tools/stamp.mjs
import { readdirSync, readFileSync, writeFileSync, statSync } from 'fs';
import { join } from 'path';
const root = new URL('..', import.meta.url).pathname;
const V = Date.now().toString(36);
const files = [];
const walk = d => { for (const f of readdirSync(join(root, d))) { const p = join(d, f); if (statSync(join(root, p)).isDirectory()) walk(p); else if (f.endsWith('.js')) files.push(p); } };
walk('src'); walk('vendor');
const map = Object.fromEntries(files.sort().map(f => ['./' + f, `./${f}?v=${V}`]));
const block = `<!--STAMP--><script>window.__V = '${V}';</script><script type="importmap">${JSON.stringify({ imports: map })}</script><!--/STAMP-->`;
for (const page of ['index.html', 'test.html']) {
  let s = readFileSync(join(root, page), 'utf8');
  s = /<!--STAMP-->[\s\S]*?<!--\/STAMP-->/.test(s) ? s.replace(/<!--STAMP-->[\s\S]*?<!--\/STAMP-->/, block) : s.replace(/(<script type="module")/, block + '\n$1');
  s = s.replace(/<script type="module" src="src\/main\.js[^"]*">/, `<script type="module" src="src/main.js?v=${V}">`);
  writeFileSync(join(root, page), s);
}
console.log('stamped', V, files.length, 'modules');
