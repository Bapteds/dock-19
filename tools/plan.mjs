#!/usr/bin/env node
/**
 * La ville vue de dessus, et ses chiffres par quartier. Lit la vraie carte du jeu, ne modifie rien.
 *
 *   node tools/plan.mjs [--sortie=docs/art/grande-carte/vague3/plan.png] [--largeur=3400] [--cadre=x0,z0,x1,z1] [--noms] [--voies] [--chiffres] [--strict]
 *                       [--quartiers=<fichier.json : liste de quartiers à la place de ceux du jeu>]
 *
 * --chiffres : seulement le tableau (quelques secondes, sans navigateur). --strict : code de sortie 1 si une limite de docs/GDD-GRANDE-CARTE.md,
 * partie 0, est dépassée. Colonnes : part de sol bâti, plus longue rangée collée, plus grande distance d'une porte à un espace ouvert, plus
 * longue ligne droite, part des rues bordées d'un seul côté.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { rolldown } from 'rolldown';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), o = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, ...v] = a.replace(/^--/, '').split('='); return [k, v.join('=') || true]; }));
if (o.quartiers) globalThis.CLAN_QUARTIERS = JSON.parse(readFileSync(resolve(o.quartiers), 'utf8'));
const src = (p) => JSON.stringify(join(ROOT, 'src', p));
const code = `export { getMap, SHORES, TERRAINS } from ${src('core/world/index.ts')}; export { cellsOf } from ${src('core/query.ts')}; export { ASSETS, QUARTERS } from ${src('data/index.ts')}; export { GROUND_KINDS } from ${src('core/types.ts')};`;
const build = await rolldown({ input: 'v', platform: 'node', cwd: ROOT, logLevel: 'silent', plugins: [{ name: 'v', resolveId: (id) => (id === 'v' ? id : null), load: (id) => (id === 'v' ? { code, moduleType: 'ts' } : null) }] });
const file = join(tmpdir(), `clan-plan-${process.pid}.mjs`);
await build.write({ file, format: 'esm', codeSplitting: false });
const { getMap, SHORES, TERRAINS, cellsOf, ASSETS, QUARTERS, GROUND_KINDS } = await import(pathToFileURL(file).href);
rmSync(file, { force: true });
const map = getMap(), { x0: X0, z0: Z0, width: W, depth: D } = map;

// ------------------------------------------------------------------ Chiffres
/** Limites du document : part de sol bâti. Couronne : 5 %. */
const LIMIT = { terrasses: 20, lilas: 20, cedres: 20, corniche: 25, affaires: 30, fonderies: 30, zone: 30, vieille: 45 }, OUTSIDE = 5, OPEN_WITHIN = 150, STUCK = 3, STRAIGHT = 120;
const inside = (poly, x, z) => { let odd = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) odd = !odd; } return odd; };
const areaOf = (poly) => Math.abs(poly.reduce((n, a, i) => { const b = poly[(i + 1) % poly.length]; return n + a.x * b.z - b.x * a.z; }, 0)) / 2;
const cornersOf = (b, grow = 0) => { const { cx, cz, w, d } = b.rect, mx = cx + w / 2, mz = cz + d / 2, a = b.angle ?? 0, s = Math.sin(a), c = Math.cos(a), i = w / 2 + grow, j = d / 2 + grow; return [[-i, -j], [i, -j], [i, j], [-i, j]].map(([x, z]) => ({ x: mx + x * c + z * s, z: mz - x * s + z * c })); };
const segGap = (p, a, b) => { const dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t); };
const polyGap = (p, poly) => (inside(poly, p.x, p.z) ? 0 : poly.reduce((n, a, i) => Math.min(n, segGap(p, a, poly[(i + 1) % poly.length])), Infinity));
const GLUED = 1.2;
function glued(a, b) {
  const p = cornersOf(a), q = cornersOf(b);
  if (Math.abs(p[0].x - q[0].x) + Math.abs(p[0].z - q[0].z) > 140) return false;
  return p.some((v) => polyGap(v, q) < GLUED) || q.some((v) => polyGap(v, p) < GLUED);
}
/** Plus longue ligne droite d'une rue, ses morceaux du même nom compris : tant que la direction ne s'écarte pas de 3 degrés. */
function straightOf(streets) {
  let best = 0, where = '';
  for (const s of streets) {
    let start = 0;
    for (let i = 1; i < s.path.length; i++) {
      const far = (j) => { const a = s.path[start], b = s.path[j]; for (let k = start + 1; k < j; k++) if (segGap(s.path[k], a, b) > 0.8) return false; return true; };
      while (start < i - 1 && !far(i)) start++;
      const len = Math.hypot(s.path[i].x - s.path[start].x, s.path[i].z - s.path[start].z);
      if (len > best) { best = len; where = s.id; }
    }
  }
  return { best, where };
}
const OPEN = TERRAINS.filter((t) => !['parking', 'friche'].includes(t.kind) || areaOf(t.points) > 900), laid = map.laid.streets, streetIn = new Map(QUARTERS.flatMap((q) => q.streets.map((s) => [s.id, q.id])));
const rows = [], bad = [];
for (const q of QUARTERS) {
  const mine = map.buildings.filter((b) => (q.buildings ?? []).some((x) => x.id === b.id)), contour = q.district?.contour.map(([x, z]) => ({ x, z }));
  const streets = laid.filter((s) => streetIn.get(s.id) === q.id);
  if (!mine.length && !streets.length) continue;
  let built = 0;
  for (const b of mine) built += b.rect.w * b.rect.d;
  // Sol : son contour ; pour la couronne, ses terrains et 40 m de part et d'autre de ses rues.
  let ground = contour ? areaOf(contour) : 0;
  if (!contour) {
    const seen = new Set(), mark = (x, z) => seen.add(Math.floor(x / 10) * 4096 + Math.floor(z / 10));
    for (const t of TERRAINS.filter((t) => t.quarter === q.id)) { const xs = t.points.map((p) => p.x), zs = t.points.map((p) => p.z); for (let x = Math.min(...xs); x < Math.max(...xs); x += 10) for (let z = Math.min(...zs); z < Math.max(...zs); z += 10) if (inside(t.points, x, z)) mark(x, z); }
    for (const s of streets) for (const p of s.path) for (let i = -40; i <= 40; i += 10) for (let j = -40; j <= 40; j += 10) mark(p.x + i, p.z + j);
    ground = seen.size * 100;
  }
  const seen = new Set();
  let row = 0, rowAt = '';
  for (const b of mine) {
    if (seen.has(b.id)) continue;
    const group = [b]; seen.add(b.id);
    for (let i = 0; i < group.length; i++) for (const c of mine) if (!seen.has(c.id) && glued(group[i], c)) { seen.add(c.id); group.push(c); }
    if (group.length > row) { row = group.length; rowAt = b.id; }
  }
  let open = 0, openAt = '';
  const water = SHORES;
  for (const b of mine) { const p = { x: b.rect.cx + b.rect.w / 2, z: b.rect.cz + b.rect.d / 2 }, gap = Math.min(...OPEN.map((t) => polyGap(p, t.points)), ...water.map((t) => polyGap(p, t.points))); if (gap > open) { open = gap; openAt = b.id; } }
  const line = straightOf(streets.filter((s) => !['autoroute', 'bretelle', 'chemin'].includes(s.kind)));
  // Bords : un côté est bâti si des façades en occupent plus du quart.
  let one = 0, both = 0;
  for (const s of streets) {
    if (['autoroute', 'bretelle', 'chemin'].includes(s.kind) || s.length < 30) continue;
    const side = [0, 0];
    for (let i = 1; i < s.path.length; i++) {
      const a = s.path[i - 1], b = s.path[i], len = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
      for (const k of [0, 1]) for (const off of [6, 12, 18]) { const e = k ? s.curb[1] + s.walk[1] + off : s.curb[0] - s.walk[0] - off, x = a.x - dz * e, z = a.z + dx * e; if (near(x, z)) { side[k] += len; break; } }
    }
    const full = side.map((v) => v > s.length * 0.25);
    if (full[0] && full[1]) both += s.length; else if (full[0] || full[1]) one += s.length;
  }
  const share = (built / ground) * 100, limit = contour ? LIMIT[q.id] ?? 30 : OUTSIDE;
  if (q.id !== 'reseau') {
    if (share > limit) bad.push(`${q.id} : ${share.toFixed(1)} % de sol bâti, ${limit} au plus`);
    if (row > STUCK && q.id !== 'vieille') bad.push(`${q.id} : ${row} bâtiments collés, vers ${rowAt}`);
    if (open > OPEN_WITHIN) bad.push(`${q.id} : ${Math.round(open)} m de ${openAt} à un espace ouvert`);
    if (line.best > STRAIGHT && q.id !== 'affaires') bad.push(`${q.id} : ${Math.round(line.best)} m de ligne droite, ${line.where}`);
  }
  rows.push([q.id, mine.length, `${(ground / 1e4).toFixed(1)} ha`, `${share.toFixed(1)} % (${limit})`, row, `${Math.round(open)} m`, `${Math.round(line.best)} m`, both + one ? `${Math.round((one / (one + both)) * 100)} %` : '-', `${(streets.reduce((n, s) => n + s.length, 0) / 1000).toFixed(1)} km`]);
}
function near(x, z) { return (near.set ??= (() => { const s = new Set(); for (const b of map.buildings) cellsOf(b, (cx, cz) => s.add(cz * 8192 + cx)); return s; })()).has(Math.floor(z) * 8192 + Math.floor(x)); }
const head = ['quartier', 'bâtiments', 'sol', 'bâti (max)', 'collés', 'espace ouvert', 'droite', 'un seul côté', 'rues'], all = [head, ...rows], wide = head.map((_, i) => Math.max(...all.map((r) => String(r[i]).length)));
for (const r of all) console.log(r.map((c, i) => String(c).padEnd(wide[i])).join('  '));
const kinds = {};
for (const s of laid) kinds[s.kind] = (kinds[s.kind] ?? 0) + s.length;
console.log(`Longueurs : ${Object.entries(kinds).map(([k, v]) => `${k} ${(v / 1000).toFixed(2)} km`).join(', ')} ; ${laid.filter((s) => s.pont).length} ponts, ${map.laid.junctions.length} croisements dont ${map.laid.junctions.filter((j) => j.island).length} ronds-points, ${map.buildings.length} bâtiments, ${map.objects.length} objets`);
for (const b of bad) console.log(`  TROP : ${b}`);
if (o.chiffres) process.exit(o.strict && bad.length ? 1 : 0);

// ------------------------------------------------------------------ Image
const [fx0, fz0, fx1, fz1] = o.cadre ? String(o.cadre).split(',').map(Number) : [X0, Z0, X0 + W, Z0 + D], px = Number(o.largeur ?? 3400), high = Math.round((px * (fz1 - fz0)) / (fx1 - fx0));
const TINT = { parc: '#8fbf78', place: '#e3d2b0', quai: '#cfc7b8', plage: '#f0dfa8', parking: '#b9bcc2', sport: '#7fb79a', jardin: '#a9cc86', champ: '#d8cf8c', bois: '#5f9159', friche: '#c3bd96', marais: '#9db79b', colline: '#86aa6a', carriere: '#d3bfa0' };
const LOOK = { petite: '#ffffff', principale: '#fff4cf', avenue: '#ffe6a0', autoroute: '#f0a860', bretelle: '#f5c48c', chemin: '#c9ad7a' };
const f = (n) => Math.round(n * 10) / 10, path = (pts, close) => `M${pts.map((p) => `${f(p.x)} ${f(p.z)}`).join('L')}${close ? 'Z' : ''}`, out = [];
const hues = ['#d98a8a', '#8aa6d9', '#b58ad9', '#8ac9d9', '#d9b48a', '#9ad98a', '#d98ac0', '#c9c96a'];
for (const t of [...TERRAINS].sort((a, b) => areaOf(b.points) - areaOf(a.points))) out.push(`<path d="${path(t.points, true)}" fill="${TINT[t.kind] ?? '#ccc'}" stroke="#0002" stroke-width=".5"/>`);
QUARTERS.filter((q) => q.district).forEach((q, i) => out.push(`<path d="${path(q.district.contour.map(([x, z]) => ({ x, z })), true)}" fill="${hues[i % hues.length]}" fill-opacity=".17" stroke="${hues[i % hues.length]}" stroke-width="1.6" stroke-dasharray="7 5" stroke-opacity=".8"/>`));
for (const s of SHORES) out.push(`<path d="${path(s.points, true)}" fill="#6fa9cf" stroke="#4b86ad" stroke-width="1.2"/>`);
// Cours et quais de l'ancienne ville : lus case par case, seulement là où aucun terrain n'est écrit.
const paved = [[], []];
for (let z = Z0; z < Z0 + D; z++) for (let x = X0, from = null, now = -1; x <= X0 + W; x++) { const g = x < X0 + W ? GROUND_KINDS[map.ground[(z - Z0) * W + x - X0]] : null, k = g === 'cour' ? 0 : g === 'quai' ? 1 : -1; if (k !== now) { if (now >= 0) paved[now].push(`M${from} ${z}h${x - from}v1.1h${from - x}z`); from = x; now = k; } }
out.push(`<path d="${paved[0].join('')}" fill="#dcd7cc"/><path d="${paved[1].join('')}" fill="#cfc7b8"/>`);
for (const s of map.laid.streets) {
  const half = Math.max(-s.curb[0], s.curb[1]), walk = Math.max(...s.walk), base = s.pont ? [] : [s];
  for (const b of base) if (walk) out.push(`<path d="${path(b.path)}" fill="none" stroke="#a9a49a" stroke-width="${f((half + walk) * 2)}"/>`);
}
for (const j of map.laid.junctions) for (const c of j.corners) if (Math.max(...c.walk)) out.push(`<path d="${path(c.kerb)}" fill="none" stroke="#a9a49a" stroke-width="${f(Math.max(...c.walk) * 2)}"/>`);
const drawRoad = (s, edge = '#7a756c') => { const w = s.curb[1] - s.curb[0]; out.push(`<path d="${path(s.path)}" fill="none" stroke="${edge}" stroke-width="${f(w + 1.4)}"/><path d="${path(s.path)}" fill="none" stroke="${LOOK[s.kind]}" stroke-width="${f(w)}"/>`); if (s.median && s.median.kind !== 'peint') out.push(`<path d="${path(s.path)}" fill="none" stroke="${s.median.kind === 'plante' ? '#7da968' : '#8a6a45'}" stroke-width="${f(s.median.edges[1] - s.median.edges[0])}"/>`); };
for (const s of map.laid.streets) if (!s.pont) drawRoad(s);
for (const j of map.laid.junctions) { out.push(`<path d="${path(j.outline, true)}" fill="#fff4cf" stroke="#7a756c" stroke-width=".6"/>`); if (j.island) out.push(`<circle cx="${j.center.x}" cy="${j.center.z}" r="${j.island}" fill="#7da968" stroke="#7a756c"/>`); }
for (const s of map.laid.streets) if (s.pont) drawRoad(s, '#5d4326');
for (const t of map.objects) if (/^(conteneur|voiture|taxi|camion|bus)/.test(t.asset)) out.push(`<path d="${path(cornersOf(t), true)}" fill="${/rouge/.test(t.asset) ? '#b0573f' : /bleu/.test(t.asset) ? '#4f7396' : /vert/.test(t.asset) ? '#5d7f58' : '#8b8f96'}" stroke="#0004" stroke-width=".3"/>`);
for (const b of map.buildings) { const h = ASSETS[b.asset].size[1], v = Math.max(70, 150 - h * 2); out.push(`<path d="${path(cornersOf(b).map((p) => ({ x: p.x + Math.min(9, h * 0.18), z: p.z + Math.min(9, h * 0.18) })), true)}" fill="#0002"/><path d="${path(cornersOf(b), true)}" fill="rgb(${v + 22},${v + 10},${v})" stroke="#3a332b" stroke-width=".5"/>`); }
for (const t of map.objects) if (/^arbre/.test(t.asset)) out.push(`<circle cx="${f(t.rect.cx + t.rect.w / 2)}" cy="${f(t.rect.cz + t.rect.d / 2)}" r="2.6" fill="#47763f" fill-opacity=".85"/>`);
// Voies, et cases vraiment roulées : pour voir où une voiture couperait un trottoir.
if (o.voies) {
  const wet = [];
  for (let z = Math.max(Z0, Math.floor(fz0)); z < Math.min(Z0 + D, fz1); z++) for (let x = Math.max(X0, Math.floor(fx0)); x < Math.min(X0 + W, fx1); x++) if (GROUND_KINDS[map.ground[(z - Z0) * W + x - X0]] === 'route') wet.push(`M${x} ${z}h1v1h-1z`);
  out.push(`<path d="${wet.join('')}" fill="#3a6fd0" fill-opacity=".25"/>`);
  for (const l of map.roads.lanes) out.push(`<path d="${path(l.points)}" fill="none" stroke="${l.junction === null ? '#222' : '#d02020'}" stroke-width=".3"/>`);
}
if (o.noms) {
  for (const t of TERRAINS) { const c = t.points.reduce((n, p) => ({ x: n.x + p.x / t.points.length, z: n.z + p.z / t.points.length }), { x: 0, z: 0 }); out.push(`<text x="${f(c.x)}" y="${f(c.z)}" font-size="6.5" text-anchor="middle" fill="#1d3a17">${t.name}</text>`); }
  for (const q of QUARTERS) if (q.district) { const c = q.district.contour.reduce((n, p) => [n[0] + p[0] / q.district.contour.length, n[1] + p[1] / q.district.contour.length], [0, 0]); out.push(`<text x="${f(c[0])}" y="${f(c[1])}" font-size="24" font-weight="700" text-anchor="middle" fill="#2a1f14" stroke="#fff" stroke-width="5" paint-order="stroke">${q.name}</text>`); }
}
out.push(`<g transform="translate(${fx0 + 24} ${fz1 - 20})"><path d="M0 0h100" stroke="#111" stroke-width="3"/><text x="106" y="4" font-size="13">100 m</text></g>`);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${high}" viewBox="${fx0} ${fz0} ${fx1 - fx0} ${fz1 - fz0}" font-family="Helvetica" stroke-linejoin="round"><rect x="${X0 - 99}" y="${Z0 - 99}" width="${W + 198}" height="${D + 198}" fill="#c4d6a4"/>${out.join('')}</svg>`;
const png = resolve(o.sortie ?? join(ROOT, 'docs/art/grande-carte/vague3/plan.png'));
mkdirSync(dirname(png), { recursive: true });
if (o.svg) writeFileSync(png.replace(/png$/, 'svg'), svg);
const { chromium } = await import('playwright-core');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }), page = await browser.newPage({ viewport: { width: px, height: high } });
await page.setContent(`<body style="margin:0">${svg}</body>`);
await page.screenshot({ path: png });
await browser.close();
console.log(png);
