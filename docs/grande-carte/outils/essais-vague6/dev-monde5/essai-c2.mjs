#!/usr/bin/env node
/**
 * Les maisons à cambrioler des quartiers neufs, jouées sans écran : entrer par la porte ou la fenêtre, fouiller, ressortir par l'une ou l'autre, avec deux hommes.
 *
 *   node tools/check-maisons.mjs [--maison=lilas_maison_1] [--plan]
 *
 * Contrat : docs/grande-carte/ETAT-VIE.md, « Maisons ». Environ deux minutes. Police : elle ne franchit pas le seuil (docs/DECISIONS.md, « Police aux Lilas »).
 */
import { ROOT, charge, oublie } from './check-ville.mjs';

const opt = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const [k, ...v] = a.slice(2).split('='); return [k, v.join('=') || true]; }));
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`);
const { ville: V, file } = await charge({
  plus: `export * as JEU from ${src('sim.ts')}; export * as TYPES from ${src('types.ts')}; export * as Q from ${src('query.ts')}; export * as LIEU from ${src('world/geometry.ts')}; export * as GENS from ${src('npc/index.ts')};
    export * as NAPPE from ${src('world/sheet.ts')}; export * as REMISE from ${src('world/settle.ts')}; export * as TOUCHE from ${src('player/index.ts')}; export * as FAITS from ${src('world/home/facts.ts')}; export * as LOGE from ${src('world/venue/facts.ts')};`,
});
const { JEU, TYPES, Q, LIEU, GENS, NAPPE, REMISE, TOUCHE, FAITS, LOGE, MONDE: W } = V, map = W.getMap();
let fautes = 0;
const dit = (ok, texte, detail = '') => { if (!ok) fautes++; console.log(`${ok ? 'ok   ' : 'ECHEC'} ${texte}${!ok && detail ? ` : ${detail}` : ''}`); return ok; };
let S, sim;
const joue = (s) => { const all = []; for (let i = 0; i < s * 20; i++) all.push(...sim.update(0.05 + 1e-9)); return all; };
const jusqua = (fini, max) => { const all = []; for (let i = 0; i < max * 20; i++) { all.push(...sim.update(0.05 + 1e-9)); if (fini()) return all; } return null; };
const moi = () => S.mission?.units.find((u) => u.manId === TYPES.PLAYER_ID), equipe = () => S.mission.units.filter((u) => u.faction === 'equipe');
const pose = (u, p) => { u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; u.order = null; };
const refus = (ev) => ev.find((e) => e.type === 'command_rejected')?.reason ?? null, envoie = (c) => { sim.dispatch(c); return joue(0.05); };
const offres = () => W.homeInteractions(S).concat(W.floorInteractions(S, moi())).filter((o) => o.reason === null).map((o) => o.label);
const loin = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), va = (de, a, marge = 1) => { const p = LIEU.findPath(S, map, de, a); return !!p && loin(p.at(-1) ?? de, a) <= marge; };
const crochete = () => { for (let i = 0; i < 2400 && S.homes.active?.lock; i++) { const l = S.homes.active.lock; if (Math.abs(W.needleAt(l, S.time.now) - l.center) < l.width * 0.3) sim.dispatch({ type: 'lock_try' }); joue(0.05); } };
function neuve(graine = 31, { nuit = false, hommes = 2 } = {}) {
  graine += Number(opt.graine ?? 0);
  S = JEU.createNewGame(graine);
  if (nuit) S.time.now += 900;
  sim = JEU.createSim(S);
  while (S.men.length < 3) S.men.push({ ...structuredClone(S.men.find((m) => m.id !== TYPES.PLAYER_ID)), id: S.nextId++ });
  sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: S.men.filter((m) => m.id !== TYPES.PLAYER_ID).slice(0, hommes).map((m) => m.id) });
  joue(0.1);
  S.phone.nextIncidentAt = Infinity;
  for (const u of equipe()) u.weapon.id = 'poings';
  S.player.supplies.crochets = 5;
  // Les vigiles des Cèdres se battent : ils ont leur contrôle à eux (`check-vie.mjs --groupe=vigiles`). Ici, on regarde la maison et la police.
  for (const t of map.towers) if (t.house) { S.mission.memo[`vigiles_tombes_${t.id}`] = 2; S.mission.memo[`vigile_vu_${t.id}`] = true; }
}
const vaA = (p) => { equipe().forEach((u, i) => pose(u, i ? { x: p.x + 0.4 * i, z: p.z } : p)); joue(0.5); pose(moi(), p); };
const dedans = (home, u = moi()) => W.inHome(map, home, u.pos), dehors = (u) => (u.pos.level ?? 0) < Q.INSIDE;
const bien = (u) => dehors(u) && LIEU.isWalkable(S, map, Q.toCell(u.pos)) && REMISE.isReached(map, u.pos);

/** Le gang du coin tire sur les policiers et sur le joueur, comme partout en ville. Ici, on ne juge que la police. */
const sansGang = () => { for (const u of S.mission?.units ?? []) if (u.faction === 'gang' && u.life === 'actif') { u.life = 'parti'; u.visible = false; } };
const policiers = () => (S.mission?.units ?? []).filter((u) => u.faction === 'police' && u.life === 'actif');
/** En mètres. Arrivé : à pied, à moins de `LA` ; une voiture de police qui ne fait que passer n'est pas arrivée. Posté : à pied, à moins de `POSTE` de la porte ou de la fenêtre. Reparti : plus personne à moins de `PARTI`, à pied ou en voiture. */
const LA = 40, POSTE = 3, PARTI = 80;
/**
 * L'alarme vient de sonner, il ne bouge pas. Regarde à chaque pas de la simulation qui passe sur la nappe, et mesure le reste. `court` : s'arrête quinze
 * secondes après que le premier s'est posté ; sinon, quand ils sont partis. `max` secondes au plus.
 */
function attente(home, max, court) {
  const r = { arrivee: null, poste: null, partis: null, entres: [], pres: Infinity, secondes: 0, detail: '' }, places = [['devant la porte', home.doorOutside], ['sous la fenêtre', home.windowOutside]];
  for (let t = 1; t <= max; t++) {
    for (let i = 0; i < 20; i++) { sansGang(); sim.update(0.05 + 1e-9); for (const u of policiers()) if (!dehors(u)) r.entres.push(`${u.id} à ${t} s`); }
    r.secondes = t; if (process.env.SUIVI && t > 183 && t < 200) console.log(t, 'jauge', S.police.level, S.police.heat.toFixed(0), S.mission?.outcome, 'due', S.mission?.memo.police_a, 'joueur', moi()?.life, moi()?.hp, policiers().map((u) => `${u.id}${u.vehicleId === null ? 'p' : 'v'} ${loin(u.pos, home.doorOutside).toFixed(0)}m ${u.ai.mode} ${u.order?.type ?? '-'} ${u.pos.x.toFixed(0)},${u.pos.z.toFixed(0)} ${JSON.stringify(u.order?.to ?? u.order?.vehicle ?? null)?.slice(0,60)} chemin ${u.path.length} ${JSON.stringify(u.ai.memo).slice(0,150)}`).join(' | '), S.traffic.vehicles.filter((v) => v.role === 'police').map((v) => `${v.id} ${v.mode} ${v.health ?? v.hp} ${v.speed.toFixed(0)} à ${loin(v.pos, home.doorOutside).toFixed(0)}`).join(' | '));
    if (!moi() || S.mission.outcome) break;
    moi().hp = moi().stats.maxHp;
    const la = policiers().filter((u) => loin(u.pos, home.doorOutside) <= PARTI);
    r.detail = la.map((u) => `${u.vehicleId === null ? 'à pied' : 'en voiture'} à ${loin(u.pos, home.doorOutside).toFixed(0)} m`).join(', ') || `personne à moins de ${PARTI} m, ${policiers().length} en ville`;
    if (la.some((u) => u.vehicleId === null && loin(u.pos, home.doorOutside) <= LA)) r.arrivee ??= t;
    for (const u of la) if (u.vehicleId === null) for (const [ou, p] of places) { const d = loin(u.pos, p); r.pres = Math.min(r.pres, d); if (d <= POSTE) r.poste ??= { t, d, ou }; }
    if (court ? r.poste && t >= r.poste.t + 15 : r.arrivee !== null && !la.length) { if (!court) r.partis = t; break; }
  }
  return r;
}

const maisons = W.housesOf(map).filter((h) => !opt.maison || opt.maison.split(',').includes(h.towerId));
dit(maisons.length > 0, `${maisons.length} maisons`);
for (const home of maisons) {
  const id = home.id, tower = NAPPE.towerById(map, home.towerId), plan = NAPPE.sheetLayout(tower, 0), nom = home.towerId;
  if (opt.plan) { const c = NAPPE.sheetCells(plan), o = plan.rect; for (let z = 0; z < o.d; z++) console.log(`  ${Array.from({ length: o.w }, (_, x) => (home.door.cx - o.cx === x && home.door.cz - o.cz === z ? '=' : home.window.cx - o.cx === x && home.window.cz - o.cz === z ? '~' : '.obH#'[c[z * o.w + x]] ?? '#')).join('')}`); }
  console.log(`--- ${nom} : ${plan.interior.w} x ${plan.interior.d}, ${plan.rooms.length} pièces, ${plan.furniture.filter((f) => f.loot).length} fouilles`);
  // 4 bis. La même alarme, mais il reste caché : ils attendent, repartent, et il sort tranquille.
  neuve(35, { nuit: true, hommes: 0 }); vaA(home.windowOutside); envoie({ type: 'enter_home', homeId: id, way: 'fenetre' });
  if (dit(jusqua(() => S.homes.active?.enteredBy, 40) && dedans(home), 'caché : il est dedans')) {
    joue(0.2); S.homes.active.alarm = 'armee'; S.homes.active.memo.alarme_a = S.time.now + 1; joue(2);
    const a = attente(home, 600, false);
    dit(a.arrivee !== null && a.poste !== null, 'caché : la police vient et se poste', a.detail);
    dit(!a.entres.length, `caché : aucun policier sur la nappe en ${a.secondes} s`, a.entres.slice(0, 3).join(', '));
    dit(a.partis !== null, `caché : ils repartent${a.partis === null ? '' : `, ${a.partis} s après l'alarme`}`, `encore là ${a.secondes} s après l'alarme, recherche ${S.police.level} : ${a.detail}`);
    let ev; const u = moi(); if (dit(!!u && u.life === 'actif' && !dehors(u) && !S.mission.outcome, 'caché : il y est encore', S.mission?.outcome ?? '')) {
      pose(u, plan.exit.at); ev = envoie({ type: 'take_floor', towerId: nom, floor: null, by: 'porte' }); const apres = []; for (let t = 0; t < 15; t++) { sansGang(); apres.push(...joue(1)); }
      dit(!S.homes.sheet && bien(moi()) && moi().life === 'actif' && !apres.some((e) => e.type === 'player_caught'), 'caché : il sort, personne ne l\'arrête', refus(ev) ?? (apres.some((e) => e.type === 'player_caught') ? 'arrêté par la patrouille restée là' : `${moi().life} ${JSON.stringify(moi().pos)}`));
    }
  }
}
oublie?.(file);
console.log(fautes ? `${fautes} ECHEC` : 'TOUT PASSE');
process.exit(fautes ? 1 : 0);
