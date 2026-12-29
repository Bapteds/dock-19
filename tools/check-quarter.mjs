#!/usr/bin/env node
/**
 * Un quartier de la grande ville tient-il debout ? Mode d'emploi : docs/grande-carte/QUARTIERS.md.
 *
 *   node tools/check-quarter.mjs lilas [--brouillon=<fichier.json>]   le quartier du jeu, moins de 30 s : format, identités, sol bâti, bâtiments
 *                                                                     collés ou jumeaux, portes, enclos, rues libres, emplacements réservés
 *   node tools/check-quarter.mjs lilas --parcelles=18x24 [--rue=lilas_muguet] [--recul=1.5]    où poser une parcelle, façade vers la rue. N'écrit rien
 *   node tools/check-quarter.mjs lilas --allees        ce contrôle seul, 1 s : une allée qui traverse une clôture sans passage
 *   node tools/check-quarter.mjs lilas --rues          rues ou eau changées exprès par dev-monde : ne pas le compter en faute
 *   node tools/check-quarter.mjs lilas --poser [--brouillon=<fichier.json>]    écrit les modèles fabriqués à la place des volumes gris (choix de `quartier.mjs --pose`), portes ouvertes
 *   node tools/check-quarter.mjs [fichier.json]                       un quartier d'essai se joue-t-il : gang, prise, sauvegarde, étages (`npm run check`)
 *
 * Les autres quartiers peuvent être cassés, en cours d'écriture ou incomplets : `check-ville.mjs`.
 */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), args = process.argv.slice(2), [cible] = args.filter((a) => !a.startsWith('--'));
const opt = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => { const [k, ...v] = a.slice(2).split('='); return [k, v.join('=') || true]; }));

/**
 * Part de sol bâti visée, en % : [au moins, au plus]. Demande de Baptiste : « c'est trop carré et compact, faut que ça respire ». Le vide se remplit
 * de jardins, de clôtures, de parkings et de terrains de sport, pas d'immeubles : arrivé au minimum, ne plus ajouter de bâtiment pour remplir.
 */
export const BATI = {
  vieille: [26, 34], affaires: [15, 18], fonderies: [15, 18], zone: [10, 18], terrasses: [10, 14], lilas: [10, 14], cedres: [10, 14], corniche: [10, 14],
  peripherie: [0, 5], cote_ouest: [0, 5], campagne: [0, 5], bois: [0, 5], cote_est: [0, 5],
};
/** Mètres au moins entre deux maisons, deux barres ou deux tours : docs/GDD-GRANDE-CARTE.md, partie 0. `haut` : ne compte que les bâtiments de cette hauteur. */
const ECART = { lilas: { m: 8 }, cedres: { m: 15 }, terrasses: { m: 25, haut: 20 }, affaires: { m: 20, haut: 30 } };
/** Emplacements réservés que chaque quartier garde : rues à prendre, cachettes. Partie 5. */
const PLACES = { rue: { terrasses: 3, fonderies: 3, corniche: 3, cedres: 3, affaires: 3, vieille: 3 }, fourriere: { fonderies: 1 }, cachette: { terrasses: 4, fonderies: 4, corniche: 4, cedres: 4, affaires: 4, vieille: 4, lilas: 4 } };
const COLLES = 3, OUVERT = 150, JUMEAUX = 14, COLLE = 1.2, ENCLOS = 12;

if (cible && !cible.endsWith('.json')) await quartier(cible);
else await essai(cible);

// ================================================================== Un quartier du jeu
async function quartier(id) {
  const t0 = Date.now(), { DOSSIER, charge, commit, oublie } = await import('./check-ville.mjs');
  const chemin = opt.brouillon ? resolve(String(opt.brouillon)) : join(ROOT, DOSSIER, `${id}.json`), mal = [], notes = [];
  if (!existsSync(chemin)) { console.error(`Pas de fichier ${chemin}`); process.exit(1); }
  if (opt.poser) { await pose(id, chemin); process.exit(0); }
  let ecrit, C;
  try { ecrit = JSON.parse(readFileSync(chemin, 'utf8')); } catch (e) { console.log(`ECHEC ${id} : JSON illisible, ${e.message}`); process.exit(1); }
  try { C = await charge({ quartier: id, brouillon: opt.brouillon ? chemin : null }); } catch (e) { console.log(`ECHEC ${id} : la ville ne se construit pas.\n  ${e.message}`); process.exit(1); }
  const { MONDE, ASSETS, QUARTERS, CELL_KINDS, GROUND_KINDS, MANQUANTS, cellsOf, frontPoint, placeAt } = C.ville, map = MONDE.getMap(), { x0: X0, z0: Z0, width: W, depth: D } = map;
  const lui = QUARTERS.find((q) => q.id === id), libre = CELL_KINDS.indexOf('libre'), sol = (x, z) => { const i = at(x, z); return i < 0 ? null : GROUND_KINDS[map.ground[i]]; };
  function at(x, z) { const cx = Math.floor(x), cz = Math.floor(z); return cx < X0 || cz < Z0 || cx >= X0 + W || cz >= Z0 + D ? -1 : (cz - Z0) * W + cx - X0; }
  if (C.faute) notes.push(`un voisin est en travaux (${C.faute}) : contrôle fait avec les voisins du dernier commit`);
  else if (C.anciens.length) notes.push(`voisins lus dans le dernier commit, car illisibles : ${C.anciens.join(', ')}`);

  const contour = lui.district?.contour.map(([x, z]) => ({ x, z })), terrains = MONDE.TERRAINS;
  if (opt.parcelles) { propose(); oublie(C.file); process.exit(0); }

  // ---------------------------------------------------------------- Format et identités
  const avant = JSON.parse(commit(`${DOSSIER}/${id}.json`) ?? 'null'), ids = (q) => new Set([...q.buildings ?? [], ...(q.parcelles ?? []).flatMap((p) => p.batiments ?? [])].map((b) => b.id));
  if (avant) {
    const now = ids(ecrit), gone = [...ids(avant)].filter((b) => !now.has(b) && !(ecrit.retired ?? []).includes(b));
    if (gone.length) mal.push(`${gone.length} bâtiment(s) disparu(s) : remettre leur \`id\` sur le bâtiment qui les remplace, ou l'écrire dans \`retired\`. ${gone.slice(0, 6).join(', ')}`);
    for (const k of ['id', 'streets', 'junctions', 'shores', 'ends']) if (!(opt.rues && k !== 'id') && JSON.stringify(avant[k]) !== JSON.stringify(ecrit[k])) mal.push(`\`${k}\` a changé : les rues et l'eau sont à dev-monde, à demander dans le rapport`);
    if (JSON.stringify(avant.district?.contour) !== JSON.stringify(ecrit.district?.contour)) mal.push('`district.contour` a changé : il est à dev-monde');
    for (const r of avant.reserves ?? []) if (!(ecrit.reserves ?? []).some((o) => o.id === r.id)) mal.push(`emplacement réservé perdu : ${r.id}`);
  }
  const nommes = new Map();
  for (const k of ['parcelles', 'clotures', 'pontons', 'allees', 'sols', 'reserves', 'terrains']) for (const o of ecrit[k] ?? []) {
    if (!String(o.id).startsWith(`${id}_`)) mal.push(`${k}, ${o.id} doit commencer par « ${id}_ »`);
    if (nommes.has(o.id)) mal.push(`${o.id} écrit deux fois, dans ${nommes.get(o.id)} et ${k}`);
    nommes.set(o.id, k);
  }
  const absents = new Set([...ecrit.buildings ?? [], ...ecrit.objects ?? [], ...(ecrit.parcelles ?? []).flatMap((p) => p.batiments ?? [])].map((b) => b.asset).filter((a) => !ASSETS[a]));
  for (const p of ecrit.parcelles ?? []) for (const [a] of p.objets ?? []) if (!ASSETS[a]) absents.add(a);
  if (absents.size) mal.push(`modèle(s) inconnu(s) : ${[...absents].join(', ')}`);
  const secours = [...MANQUANTS].filter(([a]) => !absents.has(a));
  if (secours.length) notes.push(`pas encore fabriqués, remplacés : ${secours.map(([a, b]) => `${a} par ${b}`).join(', ')}`);

  // ---------------------------------------------------------------- Allées en travers d'une clôture
  // Une allée s'arrête où elle veut, mais ne passe pas sous une haie : là où elle la coupe, il faut un passage.
  const coupes = traversees();
  for (const c of coupes) mal.push(`${c.allee} traverse ${c.cloture} sans passage : ajouter [${c.x},${c.z},${c.large}] à ses \`portes\`${c.parcelle ? ` (parcelle : \`passages\`)` : ''}`);
  if (opt.allees) { for (const m of mal.filter((m) => m.includes('sans passage'))) console.log(`ECHEC ${m}`); console.log(`${id} : ${coupes.length} allée(s) en travers d'une clôture`); oublie(C.file); process.exit(coupes.length ? 1 : 0); }

  // ---------------------------------------------------------------- Bâtiments
  const siens = new Set((lui.buildings ?? []).map((b) => b.id)), mine = map.buildings.filter((b) => siens.has(b.id)), choses = new Set((lui.objects ?? []).map((o) => o.id)), objets = map.objects.filter((o) => choses.has(o.id));
  const nom = (b) => `${b.id} (${Math.round(b.rect.cx + b.rect.w / 2)},${Math.round(b.rect.cz + b.rect.d / 2)})`;
  const ground = contour ? aire(contour) : couronne(), bati = (100 * mine.reduce((n, b) => n + b.rect.w * b.rect.d, 0)) / ground, vise = BATI[id];
  if (vise && bati > vise[1]) mal.push(`${bati.toFixed(1)} % de sol bâti, ${vise[1]} au plus : la ville doit respirer`);
  if (vise && bati < vise[0]) notes.push(`${bati.toFixed(1)} % de sol bâti, ${vise[0]} à ${vise[1]} visés`);
  const coins = new Map(mine.map((b) => [b, angles(b)])), ecart = (a, b) => { const p = coins.get(a), q = coins.get(b); return Math.min(...p.map((v) => versPoly(v, q)), ...q.map((v) => versPoly(v, p))); };
  const loin = (a, b) => Math.hypot(a.rect.cx + a.rect.w / 2 - b.rect.cx - b.rect.w / 2, a.rect.cz + a.rect.d / 2 - b.rect.cz - b.rect.d / 2) - Math.hypot(a.rect.w, a.rect.d) / 2 - Math.hypot(b.rect.w, b.rect.d) / 2;
  const collé = new Map(mine.map((b) => [b, []])), regle = ECART[id], haut = (b) => ASSETS[b.asset].size[1];
  for (let i = 0; i < mine.length; i++) for (let k = i + 1; k < mine.length; k++) {
    const a = mine[i], b = mine[k];
    if (loin(a, b) > 26) continue;
    const m = ecart(a, b), jumeaux = a.asset === b.asset && !a.asset.startsWith('bloc_');
    if (m < COLLE) { collé.get(a).push(b); collé.get(b).push(a); }
    if (jumeaux && m < JUMEAUX) mal.push(`jumeaux côte à côte : ${nom(a)} et ${b.id}, deux ${a.asset} à ${m.toFixed(0)} m`);
    if (regle && m < regle.m && m >= COLLE && (!regle.haut || (haut(a) >= regle.haut && haut(b) >= regle.haut))) mal.push(`serrés : ${nom(a)} et ${b.id} à ${m.toFixed(1)} m, ${regle.m} au moins ici`);
  }
  const vus = new Set();
  let rangee = 0;
  for (const b of mine) {
    if (vus.has(b)) continue;
    const g = [b]; vus.add(b);
    for (const x of g) for (const c of collé.get(x)) if (!vus.has(c)) { vus.add(c); g.push(c); }
    rangee = Math.max(rangee, g.length);
    if (g.length > COLLES && id !== 'vieille') mal.push(`${g.length} bâtiments collés, ${COLLES} au plus : ${g.slice(0, 5).map((o) => o.id).join(', ')}`);
  }
  const ouverts = terrains.filter((t) => t.name && (!['parking', 'friche'].includes(t.kind) || aire(t.points) > 900)), milieu = (b) => ({ x: b.rect.cx + b.rect.w / 2, z: b.rect.cz + b.rect.d / 2 });
  let plusLoin = 0;
  for (const b of mine) { const m = Math.min(...ouverts.map((t) => versPoly(milieu(b), t.points)), ...MONDE.SHORES.map((s) => versPoly(milieu(b), s.points))); plusLoin = Math.max(plusLoin, m); if (m > OUVERT) mal.push(`${nom(b)} à ${Math.round(m)} m du premier espace ouvert, ${OUVERT} au plus`); }
  const siennes = map.laid.streets.filter((s) => lui.streets.some((x) => x.id === s.id)), chez = (p) => siennes.some((s) => s.path.slice(1).some((b, k) => segment(p, s.path[k], b) < 40)) || terrains.some((t) => t.quarter === id && t.name && versPoly(p, t.points) < 3);
  // La mer n'est à personne : pontons et bateaux à flot dépassent du quartier.
  const enMer = new Set((lui.objects ?? []).filter((o) => o.deck || o.y < -1).map((o) => o.id));
  if (contour) for (const o of [...mine, ...objets.filter((o) => !enMer.has(o.id))]) { const m = versPoly(milieu(o), contour); if (m > 25 && !chez(milieu(o))) mal.push(`${o.id} est chez le voisin, à ${Math.round(m)} m du quartier (${Math.round(milieu(o).x)},${Math.round(milieu(o).z)})`); }

  // ---------------------------------------------------------------- À pied : portes et enclos
  const pas = new Int32Array(W * D).fill(-1), file = [];
  for (let i = 0; i < W * D; i++) if (map.cells[i] === libre && GROUND_KINDS[map.ground[i]] === 'route') { pas[i] = 0; file.push(i); }
  for (const s of map.laid.streets) if (s.kind === 'chemin') for (const p of s.path) { const i = at(p.x, p.z); if (i >= 0 && pas[i] < 0 && map.cells[i] === libre) { pas[i] = 0; file.push(i); } }
  for (let n = 0; n < file.length; n++) { const i = file[n], x = i % W; for (const j of [i - W, i + W, x ? i - 1 : -1, x < W - 1 ? i + 1 : -1]) if (j >= 0 && j < W * D && pas[j] < 0 && map.cells[j] === libre) { pas[j] = pas[i] + 1; file.push(j); } }
  let portes = 0;
  for (const b of mine) {
    const e = map.entrances.find((x) => x.id === b.id), plan = lui.buildings.find((x) => x.id === b.id);
    if (plan.blind) continue;
    portes++;
    const i = e ? at(e.pos.x, e.pos.z) : -1;
    if (i < 0 || map.cells[i] !== libre) mal.push(`${nom(b)} : porte bouchée`);
    else if (pas[i] < 0) mal.push(`${nom(b)} : porte coupée de la rue, il manque un passage dans une clôture`);
    // Le jeu dessine une allée droite de la porte à la rue : une clôture en travers se verrait posée dessus.
    else for (let m = 1; m < 16; m++) { const p = frontPoint(b, m), k = at(p.x, p.z), g = sol(p.x, p.z); if (g === 'route' || g === 'trottoir') break; if (k >= 0 && map.cells[k] !== libre) { notes.push(`${nom(b)} : quelque chose barre l'allée de sa porte, à ${m} m`); break; } }
  }
  for (const o of lui.objects ?? []) if (o.deck && pas[at(...o.at)] < 0) mal.push(`${o.id} : ponton coupé du quai (${o.at})`);
  const zone = contour ?? null, clos = new Uint8Array(W * D);
  const autour = zone ? cadre(zone, 4) : cadre([...mine, ...objets].flatMap((o) => angles(o)), 20);
  for (let z = Math.max(Z0, autour.z0); z < Math.min(Z0 + D, autour.z1); z++) for (let x = Math.max(X0, autour.x0); x < Math.min(X0 + W, autour.x1); x++) {
    const i = at(x, z);
    if (clos[i] || pas[i] >= 0 || map.cells[i] !== libre) continue;
    const pile = [i]; clos[i] = 1;
    for (const j of pile) for (const k of [j - W, j + W, j - 1, j + 1]) if (k >= 0 && k < W * D && !clos[k] && pas[k] < 0 && map.cells[k] === libre) { clos[k] = 1; pile.push(k); }
    if (pile.length >= ENCLOS && (!zone || dedans(zone, x, z))) mal.push(`enclos sans passage : ${pile.length} m² vers ${x},${z}`);
  }

  // ---------------------------------------------------------------- Emplacements réservés
  const reserves = MONDE.RESERVES.filter((r) => r.quarter === id), compte = {};
  for (const r of reserves) {
    compte[r.kind] = (compte[r.kind] ?? 0) + 1;
    const [w, d] = r.taille, a = ((r.angle ?? 0) * Math.PI) / 180, forme = { rect: { cx: r.at[0] - w / 2, cz: r.at[1] - d / 2, w, d }, angle: a || undefined };
    if (!a) { forme.rect.cx = Math.round(forme.rect.cx); forme.rect.cz = Math.round(forme.rect.cz); }
    let plein = 0, coupe = 0, tout = 0, ailleurs = 0;
    cellsOf(forme, (x, z) => { const i = at(x, z); tout++; if (i < 0) return; if (map.cells[i] !== libre) plein++; else if (pas[i] < 0) coupe++; if (r.kind !== 'rue' && ['route', 'trottoir', 'eau'].includes(GROUND_KINDS[map.ground[i]])) ailleurs++; });
    if (contour && !dedans(contour, ...r.at)) mal.push(`${r.id} (${r.at}) : hors du quartier`);
    if (r.kind === 'rue') {
      const s = map.laid.streets.find((x) => x.id === r.street);
      if (!s || !lui.streets.some((x) => x.id === r.street)) mal.push(`${r.id} : rue inconnue ici, ${r.street}`);
      else if (Math.min(...s.path.slice(1).map((p, k) => segment({ x: r.at[0], z: r.at[1] }, s.path[k], p))) > 6) mal.push(`${r.id} : sa zone n'est pas sur ${r.street}`);
      const murs = mine.filter((b) => { const c = angles(b); return c.some((p) => dedans(coinsDe(forme), p.x, p.z)); });
      if (murs.length) mal.push(`${r.id} : ${murs.map((b) => b.id).join(', ')} mord sur la zone à prendre`);
      const abris = [...map.objects, ...map.buildings].filter((o) => ASSETS[o.asset].cover !== 'aucune' && versPoly(milieu(o), coinsDe(forme)) < 6).length;
      if (abris < 6) notes.push(`${r.id} : ${abris} abris à 6 m de la zone, 6 à 12 seraient bien (murets, bancs, bennes, voitures garées)`);
    } else {
      if (plein > tout * 0.15) mal.push(`${r.id} (${r.at}) : place réservée occupée, ${Math.round((100 * plein) / tout)} %`);
      if (coupe > tout * 0.5 || plein + coupe === tout) mal.push(`${r.id} (${r.at}) : place réservée coupée de la rue`);
      if (ailleurs) mal.push(`${r.id} (${r.at}) : place réservée sur la rue ou dans l'eau`);
    }
  }
  for (const [k, par] of Object.entries(PLACES)) if ((par[id] ?? 0) > (compte[k] ?? 0)) mal.push(`emplacements réservés « ${k} » : ${compte[k] ?? 0}, il en faut ${par[id]}`);

  // ---------------------------------------------------------------- Rues : le contrôle du jeu, sur ce quartier seulement
  const rues = await new Promise((fin) => {
    const p = spawn(process.execPath, [join(ROOT, 'tools/check-streets.mjs'), '--strict', `--coeur=${C.file}`, `--quartier=${id}`], { stdio: ['ignore', 'pipe', 'pipe'] });
    let texte = '';
    p.stdout.on('data', (d) => { texte += d; }); p.stderr.on('data', (d) => { texte += d; });
    p.on('close', (code) => fin({ code, lignes: texte.trim().split('\n') }));
  });
  if (rues.code) mal.push(...rues.lignes.slice(0, -1).map((l) => `rue : ${l.trim()}`), ...(rues.lignes.length < 2 ? rues.lignes : []));
  oublie(C.file);

  const gris = mine.filter((b) => b.asset.startsWith('bloc_')).length, compteDe = (re) => objets.filter((o) => re.test(o.asset)).length, barrieres = (lui.objects ?? []).filter((o) => o.piece).length;
  console.log(`${lui.name} : ${mine.length} bâtiments (${gris} volumes gris), ${portes} portes, ${(ecrit.parcelles ?? []).length} parcelles, ${barrieres * 2} m de clôture, ${compteDe(/^(arbre|sapin|pin_|cypres|peuplier|palmier|buisson|arbuste)/)} arbres`);
  console.log(`  sol bâti ${bati.toFixed(1)} %${vise ? ` (${vise[0]} à ${vise[1]})` : ''}, ${rangee} collés au plus, espace ouvert à ${Math.round(plusLoin)} m au plus, réservés : ${Object.entries(compte).map(([k, n]) => `${n} ${k}`).join(', ') || 'aucun'}`);
  console.log(`  ${rues.lignes.at(-1)}`);
  for (const n of notes) console.log(`note  ${n}`);
  const max = opt.tout ? Infinity : 40, liste = [...new Set(mal)];
  for (const m of liste.slice(0, max)) console.log(`ECHEC ${m}`);
  if (liste.length > max) console.log(`... et ${liste.length - max} de plus (--tout)`);
  console.log(`${liste.length ? `${liste.length} ECHECS` : 'LE QUARTIER TIENT'}, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  process.exit(liste.length ? 1 : 0);

  // ---------------------------------------------------------------- Aides
  /** Milieu de chaque allée contre chaque morceau de clôture. Un portail est un passage. Une allée de parcelle va de `v` à la rue. */
  function traversees() {
    const grille = (o) => /portail|_grille$/.test(o.asset);
    const bouts = (lui.objects ?? []).filter((o) => o.piece && !o.deck && !grille(o)).map((o) => { const a = ((o.angle ?? 0) * Math.PI) / 180, m = o.piece[0] / 2, x = Math.cos(a) * m, z = -Math.sin(a) * m; return { id: o.id, a: { x: o.at[0] - x, z: o.at[1] - z }, b: { x: o.at[0] + x, z: o.at[1] + z } }; });
    const portails = (lui.objects ?? []).filter((o) => o.piece && grille(o));
    const allees = [...(ecrit.allees ?? []).map((a) => ({ id: a.id, large: a.largeur, points: a.points })), ...(ecrit.parcelles ?? []).filter((p) => p.allee).map((p) => {
      const a = (p.angle * Math.PI) / 180, put = (u, v) => [p.at[0] + u * Math.cos(a) + v * Math.sin(a), p.at[1] - u * Math.sin(a) + v * Math.cos(a)];
      return { id: `${p.id}_allee`, large: p.allee.largeur ?? 3, points: [put(p.allee.u, p.allee.v), put(p.allee.u, p.taille[1] / 2 + 1)] };
    })];
    const out = [];
    for (const { id: allee, large, points } of allees) for (let i = 1; i < points.length; i++) {
      const [ax, az] = points[i - 1], dx = points[i][0] - ax, dz = points[i][1] - az;
      for (const b of bouts) {
        const ex = b.b.x - b.a.x, ez = b.b.z - b.a.z, den = dx * ez - dz * ex;
        if (Math.abs(den) < 1e-9) continue;
        const t = ((b.a.x - ax) * ez - (b.a.z - az) * ex) / den, u = ((b.a.x - ax) * dz - (b.a.z - az) * dx) / den;
        if (t < 0 || t > 1 || u < 0 || u > 1) continue;
        const x = Math.round((ax + dx * t) * 10) / 10, z = Math.round((az + dz * t) * 10) / 10, cloture = b.id.replace(/_\d+_\d+b*$/, '');
        if (portails.some((o) => Math.hypot(o.at[0] - x, o.at[1] - z) < o.piece[0] / 2) || out.some((o) => o.allee === allee && o.cloture === cloture && Math.hypot(o.x - x, o.z - z) < 2)) continue;
        // De biais, l'allée ouvre plus large qu'elle.
        const biais = Math.max(0.5, Math.abs(den) / (Math.hypot(dx, dz) * Math.hypot(ex, ez)));
        out.push({ allee, cloture, x, z, large: Math.min(6, Math.round((large / biais + 0.4) * 10) / 10), parcelle: !(ecrit.clotures ?? []).some((c) => c.id === cloture) });
      }
    }
    return out;
  }
  function dedans(poly, x, z) { let odd = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) odd = !odd; } return odd; }
  function aire(poly) { return Math.abs(poly.reduce((n, a, i) => { const b = poly[(i + 1) % poly.length]; return n + a.x * b.z - b.x * a.z; }, 0)) / 2; }
  function segment(p, a, b) { const dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t); }
  function versPoly(p, poly) { return dedans(poly, p.x, p.z) ? 0 : poly.reduce((n, a, i) => Math.min(n, segment(p, a, poly[(i + 1) % poly.length])), Infinity); }
  function coinsDe(o) { const { cx, cz, w, d } = o.rect, a = o.angle ?? 0, s = Math.sin(a), c = Math.cos(a), i = w / 2, j = d / 2; return [[-i, -j], [i, -j], [i, j], [-i, j]].map(([x, z]) => ({ x: cx + i + x * c + z * s, z: cz + j - x * s + z * c })); }
  function angles(b) { return coinsDe(b); }
  function cadre(pts, by) { const xs = pts.map((p) => p.x), zs = pts.map((p) => p.z); return { x0: Math.floor(Math.min(...xs) - by), z0: Math.floor(Math.min(...zs) - by), x1: Math.ceil(Math.max(...xs) + by), z1: Math.ceil(Math.max(...zs) + by) }; }
  /** Sol d'un quartier sans contour : ses terrains, et 40 m de part et d'autre de ses rues. Même calcul que `plan.mjs`. */
  function couronne() {
    const seen = new Set(), mark = (x, z) => seen.add(Math.floor(x / 10) * 4096 + Math.floor(z / 10)), sien = new Set(lui.streets.map((s) => s.id));
    for (const t of terrains.filter((t) => t.quarter === id)) { const c = cadre(t.points, 0); for (let x = c.x0; x < c.x1; x += 10) for (let z = c.z0; z < c.z1; z += 10) if (dedans(t.points, x, z)) mark(x, z); }
    for (const s of map.laid.streets) if (sien.has(s.id)) for (const p of s.path) for (let i = -40; i <= 40; i += 10) for (let k = -40; k <= 40; k += 10) mark(p.x + i, p.z + k);
    return seen.size * 100;
  }

  /**
   * Où poser une parcelle de cette taille : le long des rues, là où elle ne touche à rien. Les volumes gris et les arbres du quartier comptent
   * pour rien : leurs noms sont donnés, un volume gris rend son `id` à la maison de la parcelle, un arbre se déplace.
   */
  function propose() {
    const [large, profond] = String(opt.parcelles).split('x').map(Number), recul = Number(opt.recul ?? 1.5), pris = new Set(), mou = new Map(), siens = new Set([...lui.buildings ?? [], ...lui.objects ?? []].map((b) => b.id));
    const deja = new Set((ecrit.parcelles ?? []).flatMap((p) => p.batiments ?? []).map((b) => b.id)), gris = map.buildings.filter((b) => siens.has(b.id) && b.asset.startsWith('bloc_') && !deja.has(b.id));
    for (const o of [...map.objects.filter((o) => siens.has(o.id) && /^arbre/.test(o.asset)), ...gris]) cellsOf(o, (x, z) => mou.set(`${x},${z}`, o.id));
    for (const p of ecrit.parcelles ?? []) { const [w, d] = p.taille; cellsOf({ rect: { cx: p.at[0] - w / 2, cz: p.at[1] - d / 2, w, d }, angle: (p.angle * Math.PI) / 180 || 1e-9 }, (x, z) => pris.add(`${x},${z}`)); }
    // Un terrain nommé garde sa place.
    const garde = terrains.filter((t) => t.name), usés = new Set((ecrit.parcelles ?? []).map((p) => p.id)), pose = new Set();
    let n = 0, rang = 0;
    for (const s of map.laid.streets.filter((s) => lui.streets.some((x) => x.id === s.id) && (!opt.rue || s.id === opt.rue))) for (const k of [0, 1]) for (let m = s.mouth[0] + large / 2; m <= s.mouth[1] - large / 2; m += 1) {
      let reste = m, i = 1;
      for (; i < s.path.length - 1; i++) { const len = Math.hypot(s.path[i].x - s.path[i - 1].x, s.path[i].z - s.path[i - 1].z); if (reste <= len) break; reste -= len; }
      const a = s.path[i - 1], b = s.path[i], len = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / len, dz = (b.z - a.z) / len, sens = k ? 1 : -1, nx = -dz * sens, nz = dx * sens, angle = (Math.round((Math.atan2(-nx, -nz) * 180) / Math.PI) + 360) % 360;
      // Dans une courbe, les coins mordraient sur le trottoir : reculer un peu.
      for (let plus = 0; plus <= 5; plus++) {
        const bord = Math.abs(s.curb[k]) + s.walk[k] + s.verge[k] + recul + plus + profond / 2, x = a.x + dx * reste + nx * bord, z = a.z + dz * reste + nz * bord, forme = { rect: { cx: x - large / 2, cz: z - profond / 2, w: large, d: profond }, angle: (angle * Math.PI) / 180 || 1e-9 }, coins = coinsDe(forme), large_ = { rect: { cx: x - large / 2 - 0.8, cz: z - profond / 2 - 0.8, w: large + 1.6, d: profond + 1.6 }, angle: forme.angle }, dessous = new Set();
        let ok = !contour || coins.every((p) => dedans(contour, p.x, p.z));
        if (ok && garde.some((t) => coins.some((p) => dedans(t.points, p.x, p.z)) || t.points.some((p) => dedans(coins, p.x, p.z)))) ok = false;
        // Sa clôture dépasse un peu.
        if (ok) cellsOf(large_, (cx, cz) => { const c = at(cx, cz), g = c < 0 ? null : GROUND_KINDS[map.ground[c]], key = `${cx},${cz}`; if (c < 0 || pris.has(key) || g === 'route' || g === 'trottoir' || g === 'eau') ok = false; else if (map.cells[c] !== libre) { if (mou.has(key)) dessous.add(mou.get(key)); else ok = false; } });
        if (!ok) continue;
        cellsOf(forme, (cx, cz) => pris.add(`${cx},${cz}`));
        let nomme; do nomme = `${id}_p${++rang}`; while (usés.has(nomme));
        for (const o of dessous) pose.add(o);
        n++;
        console.log(`{"id": "${nomme}", "street": "${s.id}", "at": [${x.toFixed(1)}, ${z.toFixed(1)}], "angle": ${angle}, "taille": [${large}, ${profond}]}${dessous.size ? `   dessous : ${[...dessous].join(', ')}` : ''}`);
        m += large - 1;
        break;
      }
    }
    console.error(`${n} places de ${large} x ${profond} m, ${gris.filter((b) => !pose.has(b.id)).length} volumes gris restent hors d'elles. Ce n'est pas un ordre de tout remplir : en sauter, varier la taille et tourner de quelques degrés.`);
  }
}

/** Un modèle par volume gris, au même endroit, sous le même `id`. `blind` part : un vrai modèle a une porte. Le reste du fichier n'est pas touché. */
async function pose(id, chemin) {
  const choix = (await import('./blender/quartier.mjs')).pose(id);
  let texte = readFileSync(chemin, 'utf8'), n = 0;
  for (const [b, modele] of Object.entries(choix)) texte = texte.replace(new RegExp(`("id":\\s*"${b}",\\s*"asset":\\s*)"bloc_[a-z]+"([^\\n]*)`), (_, tete, reste) => { n++; return `${tete}"${modele}"${reste.replace(/,\s*"blind":\s*true/, '')}`; });
  JSON.parse(texte);
  writeFileSync(`${chemin}.tmp`, texte); renameSync(`${chemin}.tmp`, chemin);
  console.log(`${n} modèles posés dans ${chemin}, ${Object.keys(choix).length - n} déjà remplacés ou écrits autrement`);
}

// ================================================================== Un quartier d'essai se joue-t-il ?
/** Construit la petite ville d'essai (l'ancienne ville et un quartier au nord, `tools/quartiers/essai.json`) avec `docs/grande-carte/exemple-quartier.json` en plus, ou le fichier donné. */
async function essai(fichier) {
  const { createServer } = await import('vite'), quarter = JSON.parse(readFileSync(resolve(fichier ?? join(ROOT, 'docs/grande-carte/exemple-quartier.json')), 'utf8'));
  globalThis.CLAN_QUARTIERS = JSON.parse(readFileSync(join(ROOT, 'tools/quartiers/essai.json'), 'utf8'));
  const mem = new Map();
  globalThis.localStorage = new Proxy({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => { mem.set(k, v); }, removeItem: (k) => { mem.delete(k); } }, { ownKeys: () => [...mem.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) });
  const vite = await createServer({ root: ROOT, configFile: false, cacheDir: join(tmpdir(), 'clan-quartier'), appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  await vite.watcher.close(); // un fichier de src écrit par un autre pendant l'essai ferait recharger la ville à moitié
  const L = (p) => vite.ssrLoadModule(p);
  let bad = 0;
  const ok = (good, text, more = '') => { if (!good) bad++; console.log(`${good ? 'ok   ' : 'ECHEC'} ${text}${more ? ` : ${more}` : ''}`); };
  try {
    (await L('/src/data/quartiers/index.ts')).QUARTERS.push((await L('/src/data/quartiers/parcelles.ts')).developper(quarter));
    // La ville d'essai n'a pas les vrais quartiers : leurs maisons à cambrioler (`homes.json`) sont contrôlées par `check-maisons.mjs`, dans la vraie ville.
    const homes = await L('/src/data/homes.json'), dansEssai = new Set((quarter.buildings ?? []).map((b) => b.id)), { houses } = homes.default;
    houses.splice(0, houses.length, ...houses.filter((h) => dansEssai.has(h.id)));
    const { createNewGame, createSim } = await L('/src/core/sim.ts'), q = await L('/src/core/query.ts'), { createSaveStore } = await L('/src/save/index.ts');
    const s = createNewGame(7), sim = createSim(s), { map } = sim, id = quarter.id, fronts = Object.entries(quarter.fronts ?? {});
    ok(!quarter.district || map.districts.some((d) => d.id === id), 'le quartier est sur la carte');
    ok(q.streetAt(map, { x: -650, z: -950 }) === null && q.districtAt(map, { x: -650, z: -950 }) === null, 'loin de tout : ni rue ni quartier');
    for (const b of quarter.buildings ?? []) {
      const door = map.entrances.find((e) => e.buildingId === b.id);
      ok(b.blind ? !door : door && q.cellAt(map, door.pos.x, door.pos.z) === 'libre', `${b.id} : ${b.blind ? 'sans porte' : 'porte libre'}`);
    }
    for (const [front, f] of fronts) {
      const c = f.capture, mid = { x: c.cx + c.w / 2, z: c.cz + c.d / 2 };
      ok(q.streetAt(map, mid) === front && q.districtAt(map, mid) === id, `${front} : on y est quand on est au milieu de sa zone`);
      const gone = createNewGame(7), g = createSim(gone); g.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] });
      for (let i = 0; i < 10; i++) g.update(0.05);
      const me = gone.mission.units.find((u) => u.manId === -1), foes = new Set(), taken = [];
      const free = (p) => { for (let r = 0; r < 12; r++) for (let a = 0; a < 6.3; a += 0.5) { const n = { x: Math.floor(p.x + Math.cos(a) * r) + 0.5, z: Math.floor(p.z + Math.sin(a) * r) + 0.5 }; if (q.cellAt(map, n.x, n.z) === 'libre') return n; } return p; };
      // Il arrive par où l'on arrive : les guetteurs ne se postent que hors de sa vue.
      const from = { x: f.spawn.cx + f.spawn.w / 2, z: f.spawn.cz + f.spawn.d / 2 }, far = Math.hypot(from.x - mid.x, from.z - mid.z), t = Math.min(1, (Math.max(c.w, c.d) / 2 + 48) / far), start = { x: mid.x + (from.x - mid.x) * t, z: mid.z + (from.z - mid.z) * t };
      me.pos = free(start); me.prevPos = { ...me.pos };
      for (let i = 0; i < 400; i++) { me.hp = me.stats.maxHp; g.update(0.05); }
      ok(gone.mission.units.some((u) => u.ai?.streetId === front && u.faction === 'gang'), `${front} : ses guetteurs sont en place quand on arrive`);
      me.pos = free(mid); me.prevPos = { ...me.pos };
      let seconds = 0;
      for (; seconds < 240 && gone.streets[front].owner !== 'joueur'; seconds += 0.05) {
        me.hp = me.stats.maxHp; me.bleeding = 0; gone.police.heat = 0; gone.police.level = 0;
        if (me.life !== 'actif') me.life = 'actif';
        // Ses ennemis tombent l'un après l'autre : c'est la rue qu'on essaie, pas le tireur.
        if (Math.round(seconds * 20) % 20 === 0) { const foe = gone.mission.units.find((u) => u.faction === 'gang' && u.life === 'actif' && Math.hypot(u.pos.x - mid.x, u.pos.z - mid.z) < 70); if (foe) { foes.add(foe.gang); if (seconds > 5) { foe.hp = 0; foe.life = 'mort'; } } }
        if (Math.hypot(me.pos.x - mid.x, me.pos.z - mid.z) > 5) { me.pos = free(mid); me.prevPos = { ...me.pos }; }
        g.update(0.05);
      }
      ok(foes.has(quarter.district.gang), `${front} : son gang la garde`, [...foes].join(', '));
      ok(gone.streets[front].owner === 'joueur', `${front} : prise`, `${Math.round(seconds)} s`);
      const store = createSaveStore(); await store.save('auto', gone); const back = await store.load('auto');
      ok(back.status === 'ok' && back.file.state.streets[front].owner === 'joueur', `${front} : toujours à lui après une sauvegarde`);
    }
    for (const shop of Object.keys(quarter.shops ?? {})) ok(s.shops[shop]?.status === 'libre' && q.cellAt(map, ...Object.values(map.shops.find((x) => x.id === shop).door)) === 'libre', `${shop} : commerce à racketter, porte libre`);
    // Immeubles à étages : chaque étage se parcourt, puis on y monte pour de vrai, on y sauvegarde et on en ressort.
    const w = await L('/src/core/world/index.ts');
    for (const t of map.towers.filter((o) => !o.venue && !o.house)) {
      const st = createNewGame(7), g = createSim(st); g.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: st.men.slice(0, 1).map((m) => m.id) }); g.update(0.05);
      const team = st.mission.units.filter((u) => u.faction === 'equipe'), me = team.find((u) => u.manId === -1), flaws = [];
      const at = (u, p) => { u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; }, take = (floor, by) => { g.dispatch({ type: 'take_floor', towerId: t.id, floor, by }); g.update(0.05); };
      // La partie commence à 21 h, porte de la rue fermée : on entre de jour.
      st.time.now = (await L('/src/core/city/clock.ts')).nextHour(st.time.now, 11);
      team.forEach((u) => at(u, t.door)); take(0, 'porte');
      if (st.homes.sheet?.floor !== 0 || team.some((u) => u.pos.level !== q.INSIDE)) flaws.push('la porte de la rue ne mène pas au hall');
      for (let f = 0; f <= t.floors && !flaws.length; f++) {
        const { plan } = w.sheetOf(st, map), reach = (p) => w.findPath(st, map, me.pos, p) !== null;
        if (!reach(plan.lift.at) || !reach(plan.stairs.at)) flaws.push(`étage ${f} : ascenseur ou escalier hors d'atteinte`);
        if (plan.exit && !reach(plan.exit.at)) flaws.push('sortie hors d\'atteinte');
        for (const { module, rect: r } of plan.rooms) if (!reach({ ...w.ontoMap(t, { x: r.cx + r.w / 2, z: r.cz + r.d / 2 }), level: me.pos.level })) flaws.push(`étage ${f} : ${module} fermée`);
        if (plan.exit && Math.hypot(plan.exit.at.x - t.door.x, plan.exit.at.z - t.door.z) > 3.2) flaws.push('la porte du hall n\'est pas du côté de la rue');
        const body = map.buildings.find((b) => b.id === t.id), off = q.untilt(body, me.pos);
        if (off.x < body.rect.cx || off.z < body.rect.cz || off.x > body.rect.cx + body.rect.w || off.z > body.rect.cz + body.rect.d) flaws.push(`étage ${f} : il est hors des murs de l'immeuble`);
        if (w.lineOfSight(st, map, me.pos, t.door)) flaws.push(`étage ${f} : on voit la rue`);
        if (f < t.floors) { at(me, plan.stairs.at); take(f + 1, 'escalier'); if (st.homes.sheet?.floor !== f + 1) flaws.push(`escalier bloqué à l'étage ${f}`); }
      }
      const store = createSaveStore(); await store.save('auto', st); const back = await store.load('auto'), b = back.file?.state;
      if (b) { const again = createSim(b); for (let i = 0; i < 20; i++) again.update(0.05); if (b.homes.sheet?.floor !== t.floors || b.mission.units.find((u) => u.manId === -1).pos.level !== me.pos.level) flaws.push('rechargée, la partie n\'est plus au même étage'); }
      else flaws.push(`sauvegarde illisible (${back.status})`);
      if (!flaws.length) { at(me, w.sheetOf(st, map).plan.lift.at); take(0, 'ascenseur'); at(me, w.sheetOf(st, map).plan.exit.at); take(null, 'porte'); }
      if (st.homes.sheet || team.some((u) => u.pos.level || q.cellAt(map, u.pos.x, u.pos.z) !== 'libre')) flaws.push('la sortie ne rend pas la rue');
      ok(!flaws.length, `${t.id} : ${t.floors} étages, montés et redescendus`, flaws.join(' ; '));
    }
    // Une partie écrite avant ce quartier.
    mem.clear(); mem.set('clan.sauvegarde.auto', readFileSync(join(ROOT, 'tools/saves/v6-reelle-avant-grande-carte.json'), 'utf8'));
    const old = await createSaveStore().load('auto');
    ok(old.status === 'ok' && (!quarter.district || old.file.state.districts[id]?.controlled === false) && fronts.every(([f]) => old.file.state.streets[f]?.gang === quarter.district.gang), 'une partie d\'avant reçoit le quartier');
    if (old.status === 'ok') { const g = createSim(old.file.state); for (let i = 0; i < 200; i++) g.update(0.05); ok(true, 'et continue'); }
  } catch (e) { bad++; console.error(e); }
  await vite.close();
  console.log(bad ? `${bad} ECHECS` : 'LE QUARTIER SE JOUE');
  process.exit(bad ? 1 : 0);
}
