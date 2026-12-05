// Lists every .png under assets/ into assets/manifest.json so the game only requests art that exists.
// Run after adding art:  node tools/make-manifest.mjs
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
const root = new URL('../assets/', import.meta.url).pathname;
const out = [];
(function walk(d) {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (f.endsWith('.png')) out.push(relative(root, p).replace(/\\/g, '/').slice(0, -4));
  }
})(root);
writeFileSync(join(root, 'manifest.json'), JSON.stringify(out.sort(), null, 1));
console.log(`${out.length} images listed`);
