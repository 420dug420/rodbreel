// Inlines src/shared/*.js into server/worker.src.js → server/worker.js (single file to paste into the Cloudflare dashboard).
import { readFileSync, writeFileSync } from 'node:fs';
const here = p => new URL(p, import.meta.url);
const order = ['rules.js', 'tackle.js', 'lake_01.js', 'lake_01_pois.js', 'lakes.js', 'bite.js', 'population.js'];
const shared = order.map(f => {
  const src = readFileSync(here('../src/shared/' + f), 'utf8')
    .replace(/^import .*$/gm, '')
    .replace(/^export \{[^}]*\};?$/gm, '')
    .replace(/^export (const|function|let|class)/gm, '$1');
  return `// ---- shared/${f} ----\n${src}`;
}).join('\n');
const worker = readFileSync(here('../server/worker.src.js'), 'utf8').replace('/*@@SHARED@@*/', shared);
writeFileSync(here('../server/worker.js'), worker);
console.log('server/worker.js written', worker.length, 'bytes');
