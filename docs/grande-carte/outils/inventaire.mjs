// Inventaire : bâtiments au bord de chaque rue et tout ce qui leur est lié ; mobilier à moins d'un mètre de la chaussée ; objets posés en jeu.
// node inventaire.mjs [--projet <dossier>]
import { createRequire } from 'node:module';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const i0 = process.argv.indexOf('--projet'), P = resolve(i0 < 0 ? '/Users/baptiste/Desktop/game-solo' : process.argv[i0 + 1]), ICI = dirname(fileURLToPath(import.meta.url));
const { rolldown } = await import(pathToFileURL(createRequire(join(P, 'package.json')).resolve('rolldown')).href);
const s = (p) => JSON.stringify(join(P, 'src', p));
const code = `export { getMap } from ${s('core/world/index.ts')}; export { ROADS } from ${s('core/world/plan.ts')}; export { ASSETS, PEOPLE } from ${s('data/index.ts')};
export { residentsOf } from ${s('core/npc/index.ts')};`;
const b = await rolldown({ input: 'v:i', platform: 'node', cwd: P, logLevel: 'silent', plugins: [{ name: 'v', resolveId: (x) => (x === 'v:i' ? x : null), load: (x) => (x === 'v:i' ? { code, moduleType: 'ts' } : null) }] });
mkdirSync(join(ICI, '.tmp'), { recursive: true });
const file = join(ICI, '.tmp', `inv-${process.pid}.mjs`); await b.write({ file, format: 'esm', codeSplitting: false });
const { getMap, ROADS, ASSETS } = await import(pathToFileURL(file).href); rmSync(file);
const m = getMap(), W = m.width, D = m.depth, cell = (x, z) => (x < 0 || z < 0 || x >= W || z >= D ? 'bord' : m.cells[z * W + x]);
const liens = (id, bat) => {
  const l = [];
  const e = m.entrances.filter((o) => o.buildingId === id); if (e.length) l.push(`${e.length} porte${e.length > 1 ? 's' : ''}`);
  if (m.hideout.buildingId === id) l.push('PLANQUE');
  if (m.heist.buildingId === id) l.push('épicerie braquable');
  const h = m.homes.find((o) => o.id === id); if (h) l.push(`intérieur ${h.kind} ${h.level}`);
  for (const p of m.properties) if (p.buildingId === id) l.push(`bien ${p.id}${p.garageSlots.length ? ` + ${p.garageSlots.length} garage` : ''}`);
  const shop = m.shops.find((o) => o.buildingId === id); if (shop) l.push(`commerce ${shop.id}`);
  const site = m.sites.find((o) => o.buildingId === id); if (site) l.push(`gros coup ${site.id}`);
  const r = m.relays.find((o) => o.buildingId === id); if (r) l.push(`relais ${r.streetId}`);
  if (bat.businessLot) l.push(`terrain ${bat.businessLot}`);
  for (const c of m.civics) if (c.buildingId === id) l.push(c.id);
  for (const v of m.services) if (Math.hypot(Math.max(bat.rect.cx - v.pos.x, 0, v.pos.x - bat.rect.cx - bat.rect.w), Math.max(bat.rect.cz - v.pos.z, 0, v.pos.z - bat.rect.cz - bat.rect.d)) <= 1.5) l.push(`service ${v.id}`);
  return l.join(', ') || 'rien';
};
console.log('## Bâtiments au bord');
for (const r of ROADS) {
  const x = r.axis === 'x', { cx, cz, w, d } = r.band;
  for (const cote of [-1, 1]) {
    const bord = x ? (cote < 0 ? cz : cz + d) : (cote < 0 ? cx : cx + w), rows = [];
    for (const o of m.buildings) {
      const q = o.rect, along = x ? q.cx < cx + w && q.cx + q.w > cx : q.cz < cz + d && q.cz + q.d > cz;
      if (!along) continue;
      const gap = cote < 0 ? bord - (x ? q.cz + q.d : q.cx + q.w) : (x ? q.cz : q.cx) - bord;
      if (gap < 0 || gap > 4) continue;
      // Place libre derrière : jusqu'à la première case prise ou au bord d'une autre bande.
      let back = 0;
      scan: for (; back < 20; back++) for (let k = 0; k < (x ? q.w : q.d); k++) {
        const px = x ? q.cx + k : cote < 0 ? q.cx - 1 - back : q.cx + q.w + back, pz = x ? (cote < 0 ? q.cz - 1 - back : q.cz + q.d + back) : q.cz + k;
        const c = cell(px, pz); if (c === 'bord') { back = `${back} puis bord de carte`; break scan; }
        const g = m.ground[pz * W + px]; if (c === 'mur' || c === 'eau' || g === 'route' || g === 'trottoir' || g === 'place') break scan;
      }
      rows.push([x ? q.cx : q.cz, `${o.id} (${o.asset}) ${q.cx},${q.cz} ${q.w}x${q.d} rot${o.rot} | retrait ${gap} | derrière ${back} | ${liens(o.id, o)}`]);
    }
    console.log(`\n${r.id} ${x ? (cote < 0 ? 'nord' : 'sud') : cote < 0 ? 'ouest' : 'est'} (bord ${bord})`); rows.sort((a, c) => a[0] - c[0]).forEach((v) => console.log('  ' + v[1]));
  }
}
console.log('\n## Mobilier avec ou sans collision, à moins de 1 m de la chaussée, par rue');
const near = {};
for (const o of m.objects) {
  const q = o.rect; let on = false, touch = false;
  for (let z = q.cz; z < q.cz + q.d; z++) for (let px = q.cx; px < q.cx + q.w; px++) {
    if (m.ground[z * W + px] === 'route') on = true;
    for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (cell(px + a, z + c) !== 'bord' && m.ground[(z + c) * W + px + a] === 'route') touch = true;
  }
  if (on || !touch) continue;
  const way = m.ways.find((v) => v.kind !== 'place' && q.cx < v.band.cx + v.band.w && q.cx + q.w > v.band.cx && q.cz < v.band.cz + v.band.d && q.cz + q.d > v.band.cz);
  ((near[way?.id] ??= {})[o.asset] ??= []).push(`${q.cx},${q.cz}`);
}
for (const [k, v] of Object.entries(near)) console.log(k, Object.entries(v).map(([a, l]) => `${a} (${ASSETS[a].cover}) x${l.length}: ${l.join(' ')}`).join(' ; '));
console.log('\n## Posés en cours de partie, sur la chaussée');
const g = (x, z) => m.ground[Math.floor(z) * W + Math.floor(x)];
for (const [id, st] of Object.entries(m.streets)) {
  const r = (q) => { const l = new Set(); for (let z = q.cz; z < q.cz + q.d; z++) for (let x = q.cx; x < q.cx + q.w; x++) l.add(g(x, z)); return [...l].join('/'); };
  console.log(id, 'caisses:', st.containerSpots.map((c) => `${c.cx},${c.cz}=${g(c.cx, c.cz)}`).join(' '), '| police:', st.policeCarSlots.map((c) => `${c.rect.cx},${c.rect.cz} ${c.rect.w}x${c.rect.d}=${r(c.rect)}`).join(' '), '| barrages:', st.roadblockSlots.map((c) => `${c.rect.cx},${c.rect.cz}=${r(c.rect)}`).join(' '));
}
console.log('\n## Garages');
for (const p of [...m.properties, { id: 'planque', garageSlots: m.hideout.garageSlots }]) for (const t of p.garageSlots) console.log(p.id, p.buildingId ?? '', t.pos.x, t.pos.z, g(t.pos.x, t.pos.z));
console.log('\n## Bouts de voies sans croisement'); for (const l of m.roads.lanes) if (l.junction === null && (l.stopAt === null || l.entry)) console.log(l.id, JSON.stringify(l.points), l.entry ? 'entrée' : '', l.stopAt === null ? 'sortie' : '');
console.log('\n## Où remettre ce qui est sur la chaussée (emplacement libre le plus proche, à 1 m au moins de la chaussée élargie = trottoirs à 2 m)');
{
  const route2 = (x, z) => m.ways.some((y) => { const b = y.band, o = y.axis === 'x' ? z - b.cz : x - b.cx, L = y.axis === 'x' ? b.d : b.w; return x >= b.cx && x < b.cx + b.w && z >= b.cz && z < b.cz + b.d && o >= 2 && o < L - 2; });
  const pris = new Set(), occupe = (x, z) => cell(x, z) !== 'libre' || pris.has(`${x},${z}`);
  const gap = (a, b) => Math.hypot(Math.max(a.cx - b.cx - b.w, 0, b.cx - a.cx - a.w), Math.max(a.cz - b.cz - b.d, 0, b.cz - a.cz - a.d));
  const places = [...m.hideout.garageSlots, ...m.properties.flatMap((p) => p.garageSlots)].map((t) => ({ cx: t.pos.x - 2.5, cz: t.pos.z - 2.5, w: 5, d: 5 }));
  const libre = (q) => { for (let z = q.cz; z < q.cz + q.d; z++) for (let x = q.cx; x < q.cx + q.w; x++) { const s = m.ground[z * W + x]; if (occupe(x, z) || (s !== 'trottoir' && s !== 'cour' && s !== 'quai')) return false; } return true; };
  // Un mètre libre au moins tout le long d'un des grands côtés, et jamais collé à la chaussée : le passage à pied reste ouvert.
  const bon = (q) => {
    if (!libre(q)) return false;
    for (let z = q.cz - 1; z <= q.cz + q.d; z++) for (let x = q.cx - 1; x <= q.cx + q.w; x++) if (x >= 0 && z >= 0 && x < W && z < D && route2(x, z)) return false;
    const tour = [[0, -1, q.w, 1], [0, q.d, q.w, 1], [-1, 0, 1, q.d], [q.w, 0, 1, q.d]].map(([a, c, w, d]) => { const r = { cx: q.cx + a, cz: q.cz + c, w, d }; let n = 0; for (let z = r.cz; z < r.cz + d; z++) for (let x = r.cx; x < r.cx + w; x++) if (!occupe(x, z)) n++; return n === w * d; });
    return (tour[0] || tour[1]) && (tour[2] || tour[3]) && !m.entrances.some((e) => gap(q, { cx: e.pos.x, cz: e.pos.z, w: 0, d: 0 }) < 1.5) && !places.some((p) => gap(q, p) <= 0);
  };
  const zone = (q) => Object.entries(m.streets).map(([id, s]) => [id, gap(q, s.captureZone)]).sort((a, c) => a[1] - c[1])[0];
  const sur = m.objects.filter((o) => ASSETS[o.asset].cover !== 'aucune' && ASSETS[o.asset].category !== 'vehicule' && !/^(voiture|taxi|camion|bus)/.test(o.asset) && (() => { for (let z = o.rect.cz; z < o.rect.cz + o.rect.d; z++) for (let x = o.rect.cx; x < o.rect.cx + o.rect.w; x++) if (m.ground[z * W + x] === 'route') return true; return false; })());
  sur.sort((a, c) => zone(a.rect)[1] - zone(c.rect)[1]);
  for (const o of sur) {
    const [a, b] = [o.rect.w, o.rect.d], z0 = zone(o.rect), s = m.streets[z0[0]].captureZone; let best = null, least = Infinity;
    for (const [w, d] of [[a, b], [b, a]]) for (let z = Math.max(0, o.rect.cz - 24); z < Math.min(D, o.rect.cz + 24); z++) for (let x = Math.max(0, o.rect.cx - 24); x < Math.min(W, o.rect.cx + 24); x++) {
      const q = { cx: x, cz: z, w, d }, c = gap(q, o.rect) + 0.8 * Math.abs(gap(q, s) - z0[1]);
      if (c < least && bon(q)) { least = c; best = q; }
    }
    if (best) for (let z = best.cz; z < best.cz + best.d; z++) for (let x = best.cx; x < best.cx + best.w; x++) pris.add(`${x},${z}`);
    console.log(o.id, `${o.rect.cx},${o.rect.cz} ${o.rect.w}x${o.rect.d}`, `zone ${z0[0]} à ${z0[1].toFixed(0)} m`, '->', best ? `${best.cx},${best.cz} ${best.w}x${best.d} (${g(best.cx, best.cz)}), zone à ${gap(best, s).toFixed(0)} m, déplacé de ${gap(best, o.rect).toFixed(0)} m` : 'aucune place à moins de 24 m');
  }
  console.log('\n## Objets avec collision qui seraient sur la chaussée élargie sans élargir la bande (trottoirs à 2 m), par rue');
  for (const y of m.ways) {
    const b = y.band, n = { fixe_deja: 0, fixe_nouveau: [], garee: 0, sansCollision: 0 };
    for (const o of m.objects) {
      let r2 = false, r1 = false;
      for (let z = o.rect.cz; z < o.rect.cz + o.rect.d; z++) for (let x = o.rect.cx; x < o.rect.cx + o.rect.w; x++) {
        if (x < b.cx || z < b.cz || x >= b.cx + b.w || z >= b.cz + b.d) continue;
        if (route2(x, z)) r2 = true; if (m.ground[z * W + x] === 'route') r1 = true;
      }
      if (!r2) continue;
      if (ASSETS[o.asset].cover === 'aucune') n.sansCollision++;
      else if (/^(voiture|taxi|camion|bus)/.test(o.asset)) n.garee++;
      else if (r1) n.fixe_deja++; else n.fixe_nouveau.push(o.asset);
    }
    const c = {}; for (const a of n.fixe_nouveau) c[a.replace(/_(bleu|rouge|vert)$/, '')] = (c[a.replace(/_(bleu|rouge|vert)$/, '')] ?? 0) + 1;
    console.log(y.id, `déjà sur la chaussée ${n.fixe_deja}, en plus ${n.fixe_nouveau.length} (${Object.entries(c).map(([k, v]) => k + ' ' + v).join(', ')}), voitures garées ${n.garee}, lampadaires et feux ${n.sansCollision}`);
  }
}
