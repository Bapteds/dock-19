// node tools/check-stability.mjs : la ville d'origine garde-t-elle ses habitants, ses maisons, ses adresses et ses numéros ?
//   sans option    compare le jeu à tools/refs/stabilite.json, puis refait la comparaison sur des villes modifiées en mémoire (ESSAIS)
//   --seul         sans les essais
//   --essai=nom    un seul essai
//   --refaire      réécrit la référence. Seulement si un changement d'identité est voulu : les sauvegardes de tout le monde en dépendent.
// ECHEC : une identité a changé (nommée). note : une chose a seulement bougé de place, ce qui est permis.
// À lancer après chaque vague qui touche à la carte, aux habitants, aux maisons ou à `src/data/ville/`.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), SELF = fileURLToPath(import.meta.url);
const REF = join(ROOT, 'tools/refs/stabilite.json');
const opt = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, ...v] = a.replace(/^--/, '').split('='); return [k, v.join('=') || true]; }));
/** Jours dont la journée complète est comparée. Le premier est gardé en clair, les autres en empreinte. */
const DAYS = [0, 1, 2, 3, 4, 5, 6];

// --- Essais : la ville est changée en mémoire, avant d'être construite --------------------------------
// `T` : les données de la ville (`src/data/ville`, `people.json`) et les listes de `plan.ts`. `grown` : ce qui a été ajouté.

/** Un bâtiment d'aujourd'hui n'est jamais premier de la liste ni dernier : un nouveau se glisse devant tous, au pire endroit. */
const addBuilding = (T, id, asset, at, more = {}) => T.buildings.list.unshift({
  id, asset, at, rot: 0, street: 'rue_moulin', district: 'banlieue', way: 'rue_moulin', ...more });
/** Recule d'une façade de `n` mètres : le dos de la façade est à l'opposé de `rot`. */
const recede = (b, n) => { const f = [[0, 1], [1, 0], [0, -1], [-1, 0]][b.rot ?? 0]; b.at = [b.at[0] - f[0] * n, b.at[1] - f[1] * n]; };
const ESSAIS = {
  immeuble: { nom: 'un immeuble de plus', change: (T) => addBuilding(T, 'essai_immeuble', 'immeuble_a', [20, 40]) },
  commerce: { nom: 'un commerce de plus', change: (T) => { addBuilding(T, 'essai_boutique', 'boutique_a', [20, 40]); T.people.places.commerce.unshift('essai_boutique'); } },
  rue: {
    nom: 'une rue de plus, devant toutes les portes de la Banlieue',
    change: (T) => {
      // La bande recouvre les portes et passe en tête de toutes les listes : « la rue la plus proche », c'est elle.
      const band = { cx: 0, cz: 24, w: 40, d: 58 };
T.ancienne.streets.unshift({ id: 'essai_rue', name: "Rue de l'Essai", kind: 'petite', points: [[-20, 52], [36, 52]] });
      T.nav.ways.essai_rue = "Rue de l'Essai";
      T.streetIds.unshift('essai_rue');
      T.origin.streets.unshift('essai_rue');
      T.plan.STREET_PLAN.essai_rue = { ...structuredClone(T.plan.STREET_PLAN.rue_casino), band };
      T.posts.essai_rue = T.posts.rue_casino;
      T.plan.DISTRICT_PLAN.port.streets.push('essai_rue');
      addBuilding(T, 'lot_essai_rue', 'local_vide', [2, 40], { lot: 'essai_rue' });
      addBuilding(T, 'relais_essai_rue', 'relais', [16, 40]);
    },
    reste: (map, q) => q.streetAt(map, map.homes.find((h) => h.id === 'c_maison_1').doorOutside) === 'essai_rue' || 'la rue ajoutée ne capte aucune porte',
  },
  mobilier: {
    nom: 'tous les bancs et toutes les bennes déplacés',
    change: (T) => {
      const all = Object.values(T.objects.list).flat(), size = (o) => { const [w, d] = T.assets[o[1]].cells; return (o[4] ?? 0) % 2 ? [d, w] : [w, d]; };
      const taken = new Set(), put = (x, z, w, d) => { for (let i = x; i < x + w; i++) for (let k = z; k < z + d; k++) taken.add(`${i},${k}`); };
      for (const b of T.buildings.list) { const [w, d] = T.assets[b.asset].cells; put(b.at[0] - 1, b.at[1] - 1, ((b.rot ?? 0) % 2 ? d : w) + 2, ((b.rot ?? 0) % 2 ? w : d) + 2); }
      for (const o of all) put(o[2], o[3], ...size(o));
      let n = 0;
      for (const o of all) {
        if (!/^(banc|benne)$/.test(o[1])) continue;
        const [w, d] = size(o);
        for (let r = 2; r < 30; r++) {
          const spot = [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, -r], [r, -r], [-r, r]].map(([dx, dz]) => [o[2] + dx, o[3] + dz])
            .find(([x, z]) => x >= 0 && z >= 0 && x + w <= 240 && z + d <= 172 && [...Array(w * d).keys()].every((i) => !taken.has(`${x + (i % w)},${z + Math.floor(i / w)}`)));
          if (!spot) continue;
          [o[2], o[3]] = spot; put(...spot, w, d); n++;
          break;
        }
      }
      T.moved = n;
    },
    reste: (_map, _q, T) => T.moved > 60 || `${T.moved} objets déplacés seulement`,
  },
  facade: { nom: 'une façade reculée de 3 m (facade_9)', change: (T) => recede(T.buildings.list.find((b) => b.id === 'facade_9'), 3) },
  facades: { nom: 'les 40 maisons reculées de 3 m, toutes ensemble', change: (T) => { for (const b of T.buildings.list) if (b.window) recede(b, 3); } },
  retrait: {
    nom: 'dix objets et une grue retirés, un objet ajouté',
    change: (T) => {
      T.buildings.retired.push(T.buildings.list.splice(T.buildings.list.findIndex((b) => b.asset === 'grue'), 1)[0].id);
      for (const key of Object.keys(T.objects.list)) T.objects.list[key] = T.objects.list[key].filter((o) => !/^(benne_6[78]|muret_1(0[5-9]|10)|banc_v\d*[05])$/.test(o[0]) || (T.objects.retired.push(o[0]), false));
      T.objects.list['Port : dans les rues'].unshift([`benne_v${T.objects.next}`, 'benne', 60, 141]);
      T.objects.next++;
    },
    reste: (_map, _q, T) => T.objects.retired.length >= 10 || `${T.objects.retired.length} objets retirés`,
  },
  promotion: {
    nom: 'dix immeubles, un commerce et une seconde promotion de 300 habitants',
    change: (T) => {
      for (let i = 0; i < 10; i++) addBuilding(T, `essai_barre_${i}`, 'immeuble_a', [2 + (i % 3) * 13, 30 + i * 4]);
      addBuilding(T, 'essai_boutique', 'boutique_a', [20, 40]); T.people.places.commerce.unshift('essai_boutique');
      T.people.second.count = 300;
    },
    // 535 d'avant la vague 6, 82 dans ses maisons neuves (13 aux Lilas, puis 69), 300 de l'essai.
    reste: (_map, _q, T) => T.seats === 917 || `${T.seats} habitants au lieu de 917`,
  },
};

// --- Chargement -------------------------------------------------------------------------------------------

async function survey(essai) {
  const vite = await createServer({
    root: ROOT, configFile: false, cacheDir: join(tmpdir(), 'clan-stabilite'), appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  await vite.watcher.close(); // un fichier de src écrit par un autre pendant l'essai ferait recharger la ville à moitié
  const L = (p) => vite.ssrLoadModule(p);
  const T = {};
  if (essai) {
    const [buildings, objects, people, nav, assets, plan, streets, lists, ancienne] = await Promise.all(['data/ville/batiments.json', 'data/ville/objets.json',
      'data/people.json', 'data/nav.json', 'data/assets.json', 'core/world/plan.ts', 'core/world/streets.ts', 'core/lists.ts', 'data/quartiers/ancienne.json'].map((p) => L(`/src/${p}`)));
    Object.assign(T, { ancienne: ancienne.default, buildings: buildings.default, objects: objects.default, people: people.default, nav: nav.default, assets: assets.default, plan, posts: streets.POSTS, streetIds: lists.STREET_IDS, origin: lists.ORIGIN });
    ESSAIS[essai].change(T);
  }
  await L('/src/core/sim.ts');
  const q = await L('/src/core/query.ts'), { getMap } = await L('/src/core/world/index.ts'), map = getMap();
  const nav = await L('/src/core/nav/index.ts'), { layoutOf } = await L('/src/core/world/home/interior.ts');
  const R = await L('/src/core/npc/people/roster.ts'), D = await L('/src/core/npc/people/day.ts'), V3 = await L('/src/core/npc/residents.ts');
  const { VEHICLES } = await L('/src/data/index.ts');

  const n2 = (n) => Math.round(n * 100) / 100, xz = (p, o = { cx: 0, cz: 0 }) => `${n2(p.x - o.cx)},${n2(p.z - o.cz)}`;
  const cell = (c, o) => `${c.cx - o.cx},${c.cz - o.cz}`, box = (r, o = { cx: 0, cz: 0 }) => `${r.cx - o.cx},${r.cz - o.cz} ${r.w}x${r.d}`;
  const hash = (text) => { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };
  const rectOf = new Map(map.buildings.map((b) => [b.id, b.rect]));

  // Habitants
  const roster = R.rosterOf(), habitants = {};
  T.seats = roster.seats.length;
  const window = (w) => (w ? `${n2(w.from)}-${n2(w.to)}` : 'non');
  /** Un lieu de promenade se reconnaît à sa place d'origine, un bâtiment à son nom. */
  const placeName = (p) => {
    if (!p?.startsWith('@')) return p;
    return `@${xz(D.basePos ? D.basePos(p) : D.placePos(p))}`;
  };
  for (const seat of roster.seats) {
    const p = R.personAt(seat, 0), days = DAYS.map((day) => D.planOf(seat, p, day).map((l) => `${n2(Math.max(0, l.from))} ${l.activity} ${placeName(l.place)}${l.next ? ` > ${placeName(l.next)}` : ''}`).join(' | '));
    habitants[seat.key] = {
      nom: p.name, modele: p.model, caractere: p.temper, logement: seat.dwelling, batiment: seat.buildingId, foyer: seat.homeId, rue: seat.streetId, quartier: seat.districtId,
      metier: seat.job, travail: seat.workplaceId, habitude: seat.hauntId, repos: seat.restDay, commercant: seat.keeper,
      proches: seat.links.map((l) => `${roster.seats[l.to].key} ${l.kind}`), absences: DAYS.map((d) => window(V3.awayWindow(p, d))).join(' '), sommeil: DAYS.map((d) => window(V3.sleepWindow(p, d))).join(' '),
      journee: days[0], semaine: days.map(hash).join(' '),
      remplacant: R.personAt(seat, 1).name,
    };
  }
  const patrons = Object.fromEntries([...roster.staff].map(([id, list]) => [id, list[0].key]));

  // Maisons, biens, bâtiments
  const maisons = {}, biens = {}, batiments = {}, entrees = {}, objets = {}, lieux = {}, places = {}, bloque = [];
  for (const h of map.homes) {
    const o = rectOf.get(h.id), l = layoutOf(h);
    maisons[h.id] = {
      genre: h.kind, niveau: h.level, rue: h.streetId, taille: `${o.w}x${o.d}`, porte: cell(h.door, o), devant: xz(h.doorOutside, o), fenetre: cell(h.window, o), dessous: xz(h.windowOutside, o),
      pieces: l.rooms.map((r) => `${r.module} ${box(r.rect, o)}`), portes: l.doors.map((d) => `${cell(d.cell, o)} ${d.axis}`), murs: hash(l.walls.map((c) => cell(c, o)).join(' ')),
      meubles: l.furniture.map((f) => `${f.index} ${f.asset} ${box(f.rect, o)} ${f.rot} ${f.cover}`), cachettes: l.furniture.filter((f) => f.loot).map((f) => `${f.index} ${f.asset} ${f.loot}`),
      gens: l.spots.map((s) => `${s.use} ${xz(s.pos, o)} ${n2(s.heading)}`),
    };
    for (const [what, p] of [['porte', h.doorOutside], ['fenêtre', h.windowOutside]]) if (q.cellAt(map, p.x, p.z) !== 'libre') bloque.push(`${what} de ${h.id}`);
  }
  for (const b of map.properties) {
    const o = rectOf.get(b.buildingId);
    biens[b.id] = { nom: b.name, genre: b.kind, batiment: b.buildingId, rue: b.streetId, porte: xz(b.door, o), panneau: xz(b.sign.pos, o), places: b.garageSlots.length };
    places[b.id] = `${b.garageSlots.map((s) => xz(s.pos)).join(' ')} voiture ${xz(b.vehicleSpawn.pos)}`;
  }
  for (const b of map.buildings) {
    const door = map.entrances.find((e) => e.buildingId === b.id), at = door?.pos ?? q.rectCenter(b.rect);
    const rue = b.streetId ?? q.streetAt(map, at);
    batiments[b.id] = { modele: b.asset, sens: b.rot, taille: `${b.rect.w}x${b.rect.d}`, rue, quartier: b.districtId ?? map.streets[rue]?.districtId ?? null, voie: door ? nav.wayAt(map, at).id : null, terrain: b.businessLot };
    places[b.id] = `${b.rect.cx},${b.rect.cz}`;
  }
  for (const e of map.entrances) { entrees[e.id] = { batiment: e.buildingId, genre: e.kind, voie: e.wayId }; places[`porte ${e.id}`] = xz(e.pos); }
  for (const [genre, list] of Object.entries({ service: map.services, commerce: map.shops, coup: map.sites, relais: map.relays.map((r) => ({ ...r, id: r.streetId })), public: map.civics })) {
    for (const x of list) { lieux[`${genre} ${x.id}`] = { batiment: x.buildingId ?? nav.buildingAt(map, x.pos ?? x.doorOutside, 3), rue: x.streetId }; places[`${genre} ${x.id}`] = xz(x.pos ?? x.door ?? x.doorOutside ?? q.rectCenter(x.entrance ?? x.interior)); }
  }
  for (const x of map.objects) {
    if (objets[x.id]) bloque.push(`numéro d'objet en double : ${x.id}`);
    objets[x.id] = { modele: x.asset, ...(x.asset in VEHICLES && { teinte: q.parkedTint(x.id, 8) }) };
    places[x.id] = `${x.rect.cx},${x.rect.cz} ${x.rot}`;
  }
  const reste = essai ? ESSAIS[essai].reste?.(map, q, T) ?? true : true;
  // Absents du code d'avant ces fichiers, dont vient la référence.
  const read = async (f) => (existsSync(join(ROOT, `src/data/ville/${f}.json`)) ? (await L(`/src/data/ville/${f}.json`)).default : { retired: [], next: 0 });
  const gone = (await read('batiments')).retired, { retired, next } = await read('objets');
  await vite.close();
  return { habitants, patrons, maisons, biens, batiments, entrees, lieux, objets, places, bloque, reste, retires: { objets: retired, batiments: gone, entrees: gone, suivant: next } };
}

// --- Comparaison ------------------------------------------------------------------------------------------

const KEPT = ['habitants', 'patrons', 'maisons', 'biens', 'batiments', 'entrees', 'lieux', 'objets', 'places'];
/** Une ligne par habitant, maison ou objet : les différences se lisent aussi dans git. */
const write = (now) => `{\n${KEPT.map((k) => `"${k}": {\n${Object.entries(now[k]).map(([id, v]) => `${JSON.stringify(id)}: ${JSON.stringify(v)}`).join(',\n')}\n}`).join(',\n')}\n}\n`;
const show = (v) => { const t = typeof v === 'string' ? v : JSON.stringify(v) ?? 'rien'; return t.length > 90 ? `${t.slice(0, 87)}...` : t; };

function compare(ref, now, name, essai) {
  const wrong = [], moved = [], blocked = [];
  /** Une liste ne dit que ce qui manque et ce qui est en trop. */
  const list = (a, b) => { const lost = a.filter((x) => !b.includes(x)), more = b.filter((x) => !a.includes(x)); return `${lost.length ? `perd ${show(lost.join(', '))}` : ''}${lost.length && more.length ? ', ' : ''}${more.length ? `gagne ${show(more.join(', '))}` : ''}` || 'autre ordre'; };
  for (const kind of KEPT) {
    if (kind === 'places') continue;
    for (const [id, was] of Object.entries(ref[kind])) {
      const is = now[kind][id], label = `${kind.replace(/s$/, '')} ${id}`;
      // Un bâtiment d'essai peut boucher une porte de derrière : dit, sans échec. Son numéro reste inutilisé. Dans le vrai jeu, c'est un échec.
      if (is === undefined && essai && kind === 'entrees' && was.genre === 'arriere') { blocked.push(id); continue; }
      if (is === undefined) { if (!now.retires[kind]?.includes(kind === 'entrees' ? was.batiment : id)) wrong.push(`${label} a disparu${now.retires[kind] ? ' (retiré ? l\'écrire dans `retired`)' : ''}`); continue; }
      if (typeof was !== 'object') { if (was !== is) wrong.push(`${label} : ${show(was)} devient ${show(is)}`); continue; }
      for (const key of Object.keys(was)) {
        if (JSON.stringify(was[key]) === JSON.stringify(is[key])) continue;
        // Un ancien habitant peut gagner un proche, jamais en perdre, et les siens restent en tête, dans l'ordre.
        if (kind === 'habitants' && key === 'proches' && JSON.stringify(is[key].slice(0, was[key].length)) === JSON.stringify(was[key])) continue;
        // Moins de places de garage : la rue a bougé, pas le bien.
        if (kind === 'biens' && key === 'places') { moved.push(`${id} : ${was[key]} places de garage, ${is[key]} maintenant`); continue; }
        wrong.push(`${label}${was.nom && key !== 'nom' ? ` (${was.nom})` : ''}, ${key} : ${Array.isArray(was[key]) ? list(was[key], is[key]) : `${show(was[key])} devient ${show(is[key])}`}`);
      }
    }
  }
  for (const id of now.retires.objets) if (now.objets[id]) wrong.push(`objet ${id} : numéro retiré, puis réutilisé`);
  for (const id of Object.keys(now.objets)) {
    const n = Number(/\d+$/.exec(id)?.[0]);
    if (!ref.objets[id] && n >= now.retires.suivant) wrong.push(`objet ${id} : numéro au-delà de \`next\` (${now.retires.suivant})`);
  }
  for (const b of now.bloque) if (/double/.test(b) || !essai) wrong.push(`bouchée ou en double : ${b}`); else blocked.push(b);
  if (now.reste !== true) wrong.push(`essai sans effet : ${now.reste}`);
  for (const [id, was] of Object.entries(ref.places)) if (now.places[id] !== undefined && now.places[id] !== was) moved.push(`${id} : ${was} devient ${now.places[id]}`);
  const count = `${Object.keys(ref.habitants).length} habitants, ${Object.keys(ref.maisons).length} maisons, ${Object.keys(ref.biens).length} biens, ${Object.keys(ref.batiments).length} bâtiments, ${Object.keys(ref.objets).length} objets`;
  console.log(`${wrong.length ? 'ECHEC' : 'ok   '} ${name} : ${wrong.length ? `${wrong.length} différence${wrong.length > 1 ? 's' : ''}` : `aucune différence (${count})`}`);
  const MAX = opt.tout ? Infinity : 40;
  for (const w of wrong.slice(0, MAX)) console.log(`      ${w}`);
  if (wrong.length > MAX) console.log(`      ... et ${wrong.length - MAX} autres (--tout)`);
  if (moved.length) console.log(`note  ${moved.length} déplacés, ce qui est permis${essai && !opt.tout ? '' : ` : ${moved.slice(0, opt.tout ? Infinity : 12).join(' ; ')}`}`);
  if (blocked.length) console.log(`note  portes bouchées par l'essai, numéros gardés : ${blocked.join(', ')}`);
  return wrong.length === 0;
}

if (opt.refaire) {
  const now = await survey(null);
  writeFileSync(REF, write(now));
  console.log(`Référence écrite : ${REF}`);
  process.exit(0);
}
const ref = JSON.parse(readFileSync(REF, 'utf8'));
if (typeof opt.essai === 'string') process.exit(compare(ref, await survey(opt.essai), ESSAIS[opt.essai].nom, true) ? 0 : 1);
let good = compare(ref, await survey(null), 'la ville du jeu', false);
if (!opt.seul) {
  // Un processus par essai : chacun change les données avant que la carte soit construite.
  for (const id of Object.keys(ESSAIS)) good = spawnSync(process.execPath, [SELF, `--essai=${id}`, ...(opt.tout ? ['--tout'] : [])], { stdio: 'inherit' }).status === 0 && good;
}
console.log(good ? 'TOUT EST STABLE' : 'LA VILLE D\'ORIGINE A CHANGÉ');
process.exit(good ? 0 : 1);
