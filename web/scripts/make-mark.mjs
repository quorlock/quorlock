// Writes public/brand/mark.svg (and a favicon variant) from the same geometry as the 3D emblem.
// Run: node scripts/make-mark.mjs   (Node 23.6+ strips the TypeScript types of src/lib/mark.ts)
import { writeFileSync } from 'node:fs';
import { markPolygons, bounds } from '../src/lib/mark.ts';

const polys = markPolygons();
const b = bounds(polys);
const pad = 0.08;
const f = (n) => +n.toFixed(4);
const ring = (pts) => 'M' + pts.map(([x, y]) => `${f(x)} ${f(-y)}`).join('L') + 'Z';
const d = polys.map((p) => ring(p.outer) + p.holes.map(ring).join('')).join('');
const vb = `${f(b.x0 - pad)} ${f(-b.y1 - pad)} ${f(b.w + 2 * pad)} ${f(b.h + 2 * pad)}`;

const svg = (fill, defs = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}">${defs}<path fill-rule="nonzero" fill="${fill}" d="${d}"/></svg>\n`;
const chrome = `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".45" stop-color="#9aa0a4"/><stop offset=".55" stop-color="#d8dcde"/><stop offset="1" stop-color="#6d7276"/></linearGradient></defs>`;
writeFileSync(new URL('../public/brand/mark.svg', import.meta.url), svg('url(#g)', chrome));
writeFileSync(new URL('../public/brand/mark-mono.svg', import.meta.url), svg('#e1e5e5'));
writeFileSync(new URL('../src/app/icon.svg', import.meta.url), svg('#e1e5e5').replace('<path', '<rect x="-2" y="-2" width="6" height="6" fill="#080808"/><path'));
console.log('mark written', vb);
