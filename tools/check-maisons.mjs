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
    r.secondes = t;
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
  // 1. De la rue : tout se propose, et rien d'un immeuble.
  neuve(); vaA(home.doorOutside);
  const vus = offres();
  dit(['Crocheter la serrure', 'Forcer la porte', 'Observer la maison'].every((l) => vus.includes(l)) && !vus.some((l) => /immeuble/i.test(l)), 'la porte se crochète, se force, la maison s\'observe', vus.join(', '));
  dit(!refus(envoie({ type: 'scout_home', homeId: id })), 'observation commencée'); joue(5);
  dit(W.homeState(S, id).scouted > 0, 'elle avance'); envoie({ type: 'scout_home', homeId: null });
  dit(refus(envoie({ type: 'take_floor', towerId: nom, floor: 0, by: 'porte' })) !== null && refus(envoie({ type: 'enter_home', homeId: nom, way: 'force' })) !== null, 'sa porte n\'est pas celle d\'un immeuble');
  // 2. Forcer, fouiller, ressortir par la porte.
  let ev = envoie({ type: 'enter_home', homeId: id, way: 'force' });
  let suite = jusqua(() => S.homes.active?.enteredBy, 40); joue(0.3);
  if (!dit(!refus(ev) && suite && dedans(home), 'porte forcée, il est dedans', `${refus(ev)} ${JSON.stringify(moi().pos)}`)) continue;
  dit(equipe().every((u) => dedans(home, u)), 'ses deux hommes aussi', equipe().filter((u) => !dedans(home, u)).length);
  const habitants = S.mission.units.filter((u) => u.faction === 'civil' && S.npc.minds[u.id]?.residentId?.startsWith(`${id}:`)), la = GENS.presentAt(S, id).length;
  dit(habitants.length === la && habitants.every((u) => dedans(home, u)), `${la} habitants présents, à leur place`, habitants.length);
  for (const u of habitants) { u.life = 'parti'; delete S.npc.minds[u.id]; }
  S.homes.active.alarm = 'absente';
  const cible = plan.furniture.filter((f) => f.loot && f.loot !== 'coffre'); let fouilles = 0;
  for (const f of cible) {
    const c = { x: f.rect.cx + f.rect.w / 2, z: f.rect.cz + f.rect.d / 2 }, tour = [];
    for (let x = f.rect.cx - 1; x <= f.rect.cx + f.rect.w; x++) for (let z = f.rect.cz - 1; z <= f.rect.cz + f.rect.d; z++) tour.push({ x: x + 0.5, z: z + 0.5 });
    const p = tour.map((q) => W.fromHome(map, home, q)).filter((q) => LIEU.isWalkable(S, map, { ...Q.toCell(q), level: q.level }) && va(plan.exit.at, q, 0.8)).sort((a, b) => loin(a, W.fromHome(map, home, c)) - loin(b, W.fromHome(map, home, c)))[0];
    if (!p) { dit(false, `${f.asset} n° ${f.index} hors d'atteinte`); continue; }
    pose(moi(), p); const non = refus(envoie({ type: 'search_furniture', index: f.index }));
    if (non) { dit(false, `fouiller ${f.asset}`, non); continue; }
    jusqua(() => S.homes.active.searches.find((s) => s.index === f.index)?.opened, 40); fouilles++;
    for (const g of [...S.homes.active.searches.find((s) => s.index === f.index).goods]) sim.dispatch({ type: 'take_good', index: f.index, goodId: g.id });
    joue(0.1);
  }
  dit(fouilles === cible.length, `${fouilles} meubles fouillés`);
  dit(va(moi().pos, plan.exit.at), 'il rejoint la porte'); pose(moi(), plan.exit.at); equipe().slice(1).forEach((u) => pose(u, plan.exit.at));
  dit(offres().includes('Sortir') && !offres().some((l) => /immeuble|Ascenseur|pied/i.test(l)), '« Sortir » se propose', offres().join(', '));
  ev = [...envoie({ type: 'take_floor', towerId: nom, floor: null, by: 'porte' }), ...joue(1)];
  dit(bien(moi()) && equipe().every(bien) && !S.homes.sheet && !S.homes.active, 'dehors avec ses hommes, la maison s\'est refermée', JSON.stringify(equipe().map((u) => u.pos)));
  dit(ev.filter((e) => e.type === 'home_left' && e.homeId === id).length === 1 && W.homeState(S, id).restUntil > S.time.now, 'le vol est compté, une seule fois');
  dit(!offres().some((l) => /Crocheter|Forcer|ouverte/.test(l)), 'elle ne se vole pas deux fois de suite', offres().join(', '));

  // 3. Crocheter, ressortir par la fenêtre.
  neuve(32); vaA(home.doorOutside);
  ev = envoie({ type: 'enter_home', homeId: id, way: 'crochetage' }); crochete(); joue(0.2);
  if (dit(!refus(ev) && dedans(home) && S.homes.active?.enteredBy === 'crochetage', 'serrure crochetée, il est dedans', refus(ev))) {
    for (const u of S.mission.units) if (u.faction === 'civil' && !dehors(u)) { u.life = 'parti'; delete S.npc.minds[u.id]; }
    const appui = W.passageOf(tower, plan, 'cour'); dit(va(moi().pos, appui), 'il rejoint la fenêtre'); equipe().forEach((u) => pose(u, appui));
    dit(offres().includes('Sortir par la fenêtre'), '« Sortir par la fenêtre » se propose', offres().join(', '));
    ev = envoie({ type: 'enter_home', homeId: id, way: 'fenetre' }); suite = jusqua(() => !S.homes.sheet, 10); joue(1.5);
    dit(!refus(ev) && suite && equipe().every(bien) && loin(moi().pos, home.windowOutside) < 3, 'dehors sous la fenêtre avec ses hommes', `${refus(ev)} ${JSON.stringify(equipe().map((u) => u.pos))}`);
    dit(va(home.windowOutside, home.doorOutside, 2), 'de la fenêtre, on revient à la porte à pied');
    pose(moi(), home.doorOutside); joue(0.1);
    dit(offres().includes('Entrer, la porte est ouverte'), 'la porte crochetée est restée ouverte', offres().join(', '));
    ev = envoie({ type: 'enter_home', homeId: id, way: 'crochetage' }); joue(0.2);
    dit(!refus(ev) && dedans(home), 'il y rentre sans épreuve', refus(ev));
  }
  // 4. La nuit, par la fenêtre, seul ; rechargement dedans ; fuite par la fenêtre, puis alarme et police.
  neuve(33, { nuit: true, hommes: 0 }); vaA(home.windowOutside);
  dit(offres().includes('Passer par la fenêtre'), '« Passer par la fenêtre » se propose', offres().join(', '));
  ev = envoie({ type: 'enter_home', homeId: id, way: 'fenetre' }); suite = jusqua(() => S.homes.active?.enteredBy, 40); joue(0.2);
  if (dit(!refus(ev) && suite && dedans(home) && loin(moi().pos, W.passageOf(tower, plan, 'cour')) < 2, 'entré par la fenêtre, il est derrière elle', `${refus(ev)}`)) {
    S = JSON.parse(JSON.stringify(S)); sim = JEU.createSim(S); joue(0.5);
    dit(dedans(home) && S.homes.active?.homeId === id, 'rechargé dedans, il y est encore');
    S.homes.active.alarm = 'armee'; S.homes.active.memo.alarme_a = S.time.now + 1;
    const sonne = joue(2).find((e) => e.type === 'home_alarm'); dit(!!sonne, 'l\'alarme sonne');
    const a = attente(home, 200, true);
    dit(a.arrivee !== null, 'la police arrive après l\'alarme', a.detail);
    dit(!a.entres.length, `aucun policier sur la nappe en ${a.secondes} s d'attente`, a.entres.slice(0, 3).join(', '));
    dit(a.poste !== null, `un policier se poste ${a.poste?.ou} : à ${a.poste?.d.toFixed(1)} m, ${a.poste?.t} s après l'alarme`, `au plus près : ${a.pres.toFixed(1)} m`);
    const u = moi(); if (dit(!!u && !dehors(u) && !S.mission.outcome, 'il est encore dedans', S.mission?.outcome ?? '')) {
      u.life = 'actif'; pose(u, plan.exit.at); ev = envoie({ type: 'take_floor', towerId: nom, floor: null, by: 'porte' }); joue(0.2);
      dit(!S.homes.sheet && bien(moi()), 'il ressort sous leur nez', refus(ev));
      // Arrêté, ou un policier l'a vu depuis sa sortie et vient sur lui.
      const sorti = S.time.now, apres = []; for (let t = 0; t < 25; t++) { sansGang(); apres.push(...joue(1)); } const pris = apres.some((e) => e.type === 'player_caught'), chasse = policiers().filter((o) => o.ai.lastSeen?.unitId === moi()?.id && o.ai.lastSeen.at > sorti && o.ai.mode !== 'calme');
      dit(pris || chasse.length > 0, `il est ${pris ? 'arrêté' : 'poursuivi'}`, policiers().map((o) => `${o.ai.mode} à ${loin(o.pos, moi().pos).toFixed(0)} m`).join(', '));
      dit(!S.mission || S.mission.units.every((o) => dehors(o) || o.life === 'parti' || o.life === 'mort'), 'plus personne sur la nappe fermée');
    }
  }
  // 4 bis. La même alarme, mais il reste caché : ils attendent, repartent, et il sort tranquille.
  neuve(35, { nuit: true, hommes: 0 }); vaA(home.windowOutside); envoie({ type: 'enter_home', homeId: id, way: 'fenetre' });
  if (dit(jusqua(() => S.homes.active?.enteredBy, 40) && dedans(home), 'caché : il est dedans')) {
    joue(0.2); S.homes.active.alarm = 'armee'; S.homes.active.memo.alarme_a = S.time.now + 1; joue(2);
    const a = attente(home, 600, false);
    dit(a.arrivee !== null && a.poste !== null, 'caché : la police vient et se poste', a.detail);
    dit(!a.entres.length, `caché : aucun policier sur la nappe en ${a.secondes} s`, a.entres.slice(0, 3).join(', '));
    dit(a.partis !== null, `caché : ils repartent${a.partis === null ? '' : `, ${a.partis} s après l'alarme`}`, `encore là ${a.secondes} s après l'alarme, recherche ${S.police.level} : ${a.detail}`);
    const u = moi(); if (dit(!!u && u.life === 'actif' && !dehors(u) && !S.mission.outcome, 'caché : il y est encore', S.mission?.outcome ?? '')) {
      pose(u, plan.exit.at); ev = envoie({ type: 'take_floor', towerId: nom, floor: null, by: 'porte' }); const apres = []; for (let t = 0; t < 15; t++) { sansGang(); apres.push(...joue(1)); }
      dit(!S.homes.sheet && bien(moi()) && moi().life === 'actif' && !apres.some((e) => e.type === 'player_caught'), 'caché : il sort, personne ne l\'arrête', refus(ev) ?? (apres.some((e) => e.type === 'player_caught') ? 'arrêté par la patrouille restée là' : `${moi().life} ${JSON.stringify(moi().pos)}`));
    }
  }
  // 5. Mis à terre dedans : la sortie finit, personne ne reste enfermé.
  neuve(34, { hommes: 1 }); vaA(home.doorOutside); envoie({ type: 'enter_home', homeId: id, way: 'force' }); jusqua(() => S.homes.active?.enteredBy, 40);
  sim.dispatch({ type: 'surrender' }); S.mission.outcome ??= null; moi().hp = 0; moi().life = 'mort'; joue(8);
  dit(!S.homes.active && !S.homes.sheet, 'tombé dedans : la maison se referme', JSON.stringify({ a: S.homes.active?.homeId, s: S.homes.sheet, phase: S.phase }));
}
oublie?.(file);
console.log(fautes ? `${fautes} ECHEC` : 'TOUT PASSE');
process.exit(fautes ? 1 : 0);
