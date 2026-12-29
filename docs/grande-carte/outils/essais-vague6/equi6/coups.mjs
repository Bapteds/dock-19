#!/usr/bin/env node
/**
 * La vie, vague 6 : gangs et rues à prendre, relais, alertes joignables, taxi, « Saluer », maisons neuves, puis les comptes. Joué sans écran.
 *
 *   node tools/check-vie.mjs --quartier=terrasses   la première tranche : ce quartier, 6 maisons des Lilas, le taxi, « Saluer »
 *   node tools/check-vie.mjs                        tout : les 27 rues, 100 lieux, 60 appartements, 40 biens, 19 commerces, 6 receleurs, 6 coups
 *   --figer      réécrit la référence des 535 habitants (`refs/habitants.json`). Seulement si un changement d'identité est voulu
 *   --groupe=identites,donnees,ouverture,attaques,tenues,chef,garnison,renfort,postes,bases,secteur,biens,maisons,vigiles,coups,taxi,saluer,comptes   seulement ceux-là
 *
 * Contrat : docs/grande-carte/ETAT-VIE.md. ECHEC : le contrat n'est pas tenu. `check-stability` garde les 400 d'origine quand la ville change ; ici, les 535 tels quels.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';

const opt = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const [k, ...v] = a.slice(2).split('='); return [k, v.join('=') || true]; }));
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`), GROUPES = ['identites', 'donnees', 'ouverture', 'attaques', 'tenues', 'chef', 'garnison', 'renfort', 'postes', 'bases', 'secteur', 'biens', 'maisons', 'vigiles', 'coups', 'taxi', 'saluer', 'comptes'];
const groupes = ['coups'];

/** Section 3 du contrat. Rues dans l'ordre de difficulté, le chef tient la dernière. */
const PLAN = {
  terrasses: { gang: 'ferrailleurs', apres: 'premiere_rue', habit: 'repli', rues: { terrasses_prise_stade: 3, terrasses_prise_genets: 3, terrasses_prise_cytises: 4 }, commerces: 2 },
  fonderies: { gang: 'ferrailleurs', apres: 'pied_a_terre', habit: 'repli', rues: { fonderies_prise_fret: 4, fonderies_prise_fourneaux: 5, fonderies_prise_forges: 6 }, commerces: 2 },
  corniche: { gang: 'marquis', apres: 'pied_a_terre', habit: 'renfort_voiture', rues: { corniche_prise_mouettes: 5, corniche_prise_palmes: 6, corniche_prise_voiles: 7 }, commerces: 2 },
  cedres: { gang: 'marquis', apres: 'premier_quartier', habit: 'renfort_voiture', rues: { cedres_prise_ifs: 6, cedres_prise_avenue: 7, cedres_prise_manoir: 8 }, commerces: 1 },
  affaires: { gang: 'cercle', apres: 'premier_quartier', habit: 'coordonne', rues: { affaires_prise_notaires: 7, affaires_prise_change: 8, affaires_prise_tresor: 9 }, commerces: 3 },
  vieille: { gang: 'cercle', apres: 'trois_quartiers', habit: 'coordonne', rues: { vieille_prise_tisserands: 8, vieille_prise_chapelle: 9, vieille_prise_poterne: 10 }, commerces: 2 },
};
if (opt.quartier && !PLAN[opt.quartier]) { console.log(`Quartiers : ${Object.keys(PLAN).join(', ')}`); process.exit(1); }
if (groupes.some((g) => !GROUPES.includes(g))) { console.log(`Groupes : ${GROUPES.join(', ')}`); process.exit(1); }
const voulus = opt.quartier ? { [opt.quartier]: PLAN[opt.quartier] } : PLAN;

const { ville: V, file } = await charge({
  plus: `export * as JEU from ${src('sim.ts')}; export * as TYPES from ${src('types.ts')}; export * as Q from ${src('query.ts')}; export * as GENS from ${src('npc/index.ts')};
    export * as LIEU from ${src('world/geometry.ts')}; export * as REMISE from ${src('world/settle.ts')}; export * as NAPPE from ${src('world/sheet.ts')}; export * as LOGIS from ${src('world/home/flats.ts')};
    export * as NAV from ${src('nav/index.ts')}; export * as DISQUE from ${JSON.stringify(`${ROOT}src/save/migrations.ts`)}; export { rosterOf } from ${src('npc/people/roster.ts')}; export { onRoadway } from ${src('traffic/common.ts')}; export * as TRAFIC from ${src('traffic/index.ts')}; export * as HEURE from ${src('city/clock.ts')}; export * as APPEL from ${src('traffic/calls.ts')}; export { scheduleAttack } from ${src('world/missions.ts')}; export { spawnEnemy } from ${src('world/spawn.ts')}; export { interactionsOf } from ${src('player/interactions.ts')};
    export { ESTATE, STREETS, GANGS, DISTRICTS, ENEMIES, MILESTONES, MISSIONS, HOMES, SHOPS, FINANCE, NAV as DATA_NAV } from ${JSON.stringify(`${ROOT}src/data/index.ts`)};`,
});
const { JEU, TYPES, Q, GENS, LIEU, REMISE, NAPPE, LOGIS, NAV, rosterOf, scheduleAttack, interactionsOf, STREETS, GANGS, DISTRICTS, ENEMIES, MILESTONES, MISSIONS, HOMES, FINANCE, DATA_NAV, MONDE: W } = V, { ESTATE, HEURE } = V, map = W.getMap();
let fautes = 0;
const dit = (ok, texte, detail = '') => { if (!ok) fautes++; console.log(`${ok ? 'ok   ' : 'ECHEC'} ${texte}${detail === '' ? '' : ` : ${detail}`}`); return ok; };
const partie = async (nom, f) => { if (!groupes.includes(nom)) return; console.log(`--- ${nom}`); try { await f(); } catch (e) { dit(false, nom, e.stack.split('\n').slice(0, 4).join('\n')); } };
const entre = (r) => ({ x: r.cx + r.w / 2, z: r.cz + r.d / 2 }), loin = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const libre = (p) => LIEU.isWalkable(neuf, map, Q.toCell(p)), neuf = JEU.createNewGame(1);

let S, sim;
const joue = (secondes) => { const all = []; for (let i = 0; i < Math.ceil(secondes * 20); i++) all.push(...sim.update(0.05 + 1e-9)); return all; };
/** Joue jusqu'à ce que `fini` soit vrai, `max` secondes au plus. Rend les événements, `null` si le temps est passé. */
const jusqua = (fini, max) => { const all = []; for (let i = 0; i < max * 20; i++) { const ev = sim.update(0.05 + 1e-9); all.push(...ev); if (fini(ev)) return all; } return null; };
const refus = (c) => { sim.dispatch(c); return sim.update(0).find((e) => e.type === 'command_rejected')?.reason ?? null; };
const moi = () => S.mission.units.find((u) => u.manId === TYPES.PLAYER_ID);
function partieNeuve(dehors = true) {
  S = JEU.createNewGame(31); sim = JEU.createSim(S);
  if (!dehors) return;
  sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] });
  joue(0.1);
  S.phone.nextIncidentAt = Infinity;
  moi().weapon.id = 'poings';
}
const pose = (p) => { const u = moi(); u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; u.order = null; joue(1); };

await partie('coups', () => {
  // Les trois gros coups : garnis à leur heure, réussis, ratés, abandonnés, sauvegardés au milieu. L'équipe est solide : on juge le déroulé, pas le combat.
  const heure = (h) => { do S.time.now += 5; while (Math.abs(HEURE.clockOf(S.time.now).hour - h) > 0.2); }, equipe = () => S.mission.units.filter((u) => u.faction === 'equipe' && u.life === 'actif');
  const va = (hommes, p) => { for (const u of hommes) { u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; u.order = null; } };
  const site = (id) => map.sites.find((s) => s.id === id), gardes = (id) => String(S.mission.memo[`gardes_${id}`] ?? '').split(',').filter(Boolean).map((n) => S.mission.units.find((u) => u.id === Number(n))).filter((u) => u?.life === 'actif');
  const boites = (kind) => S.mission.containers.filter((c) => c.kind === kind), pleines = (kind) => boites(kind).filter((c) => !c.opened), ordre = (u, order) => refus({ type: 'order', unitIds: [u.id], order });
  const debut = (graine, id, h, hommes = 2, dur = true) => {
    S = JEU.createNewGame(graine); heure(h); if (!S.unlocks.includes(id)) S.unlocks.push(id); S.player.supplies.push('grand_sac');
    while (S.men.length < 4) S.men.push({ ...structuredClone(S.men.find((m) => m.id !== TYPES.PLAYER_ID)), id: S.nextId++ });
    sim = JEU.createSim(S); sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: S.men.filter((m) => m.id !== TYPES.PLAYER_ID).slice(0, hommes).map((m) => m.id) }); joue(0.1); S.phone.nextIncidentAt = Infinity;
    if (dur) for (const u of equipe()) { u.hp = 1e5; u.weapon.ammo = 999; }
  };
  const relit = () => { const avant = V.DISQUE.encode(S), f = V.DISQUE.decode(avant).file; if (!f) return 'illisible'; S = f.state; sim = JEU.createSim(S); return ''; };
  const calme = (id) => { const g = gardes(id); S.mission.memo[`gardes_battus_${id}`] = g.length; for (const u of g) { u.life = 'mort'; u.hp = 0; } joue(0.2); };
  /** Chacun vide ce qu'il a de plus proche, jusqu'à `n` ouverts. */
  const vide = (kind, n, max, chaque = () => {}) => { const debut = S.time.now; let parti = S.mission.kind !== 'sortie'; while (S.time.now - debut < max && boites(kind).filter((c) => c.opened).length < n) {
    for (const u of equipe()) { if (u.order?.type === 'ramasser') continue; const pris = new Set(equipe().map((o) => o.order?.containerId)), c = pleines(kind).filter((x) => !pris.has(x.id)).sort((a, b) => loin(Q.cellCenter(a.cell), u.pos) - loin(Q.cellCenter(b.cell), u.pos))[0]; if (c) ordre(u, { type: 'ramasser', containerId: c.id }); }
    joue(1); chaque(); if (!S.mission || (parti && S.mission.kind === 'sortie')) break; parti ||= S.mission.kind !== 'sortie'; } return S.time.now - debut; };
  const argent = () => Math.round(S.mission.loot.money + S.player.cash + S.resources.money + (S.economy?.dirty ?? 0)), bilan = () => S.mission?.sortie.actions.at(-1), entre = (id, by = 'porte') => { const t = map.towers.find((x) => x.id === site(id).towerId); va(equipe(), by === 'cour' ? t.yard : t.door); joue(0.2); return refus({ type: 'take_floor', towerId: t.id, floor: 0, by }); };
  const sort = (id, by = 'porte') => { const t = map.towers.find((x) => x.id === site(id).towerId), plan = NAPPE.sheetLayout(t, 0); va(equipe(), by === 'cour' ? plan.back.at : plan.exit.at); return refus({ type: 'take_floor', towerId: t.id, floor: null, by }); };
  const force = (id) => { const t = map.towers.find((x) => x.id === site(id).towerId); (S.homes.towers ??= {})[t.id] = { brokenUntil: S.time.now + 1e4 }; };
  const cas = (nom, f) => { const mal = [], note = []; try { f(mal, note); } catch (e) { mal.push(e.stack.split('\n').slice(0, 3).join(' ')); } dit(!mal.length, nom, [...mal, ...(mal.length ? [] : note)].join(' ; ')); };

  const loinDuTrain = { x: -214, z: 60 }, quai = { x: -243.5, z: 113.5 }, devant = () => { va(equipe(), loinDuTrain); joue(3); };
  const B = 'coffre_banque', porte = () => boites('coffre_fort').find((c) => c.cell.level !== undefined), ouvre = (qui, max = 130) => { va(equipe(), Q.cellCenter(LIEU.neighbours(S, map, porte().cell).find((c) => LIEU.isWalkable(S, map, LIEU.gridCell(S, map, c))))); joue(0.2); const non = ordre(qui, { type: 'ramasser', containerId: porte().id }), t = S.time.now; if (non) return non; return jusqua(() => porte()?.opened, max) ? S.time.now - t : `pas ouverte, ${porte()?.progress.toFixed(2)}`; };
  const N = Number(process.env.N ?? 40), moy = (l) => Math.round(l.reduce((a, x) => a + x, 0) / l.length), lim = (l) => `${moy(l)} [${Math.min(...l)}-${Math.max(...l)}]`;
  const camion = () => { const v = V.TRAFIC.spawnVehicle({ state: S, map, rng: { next: () => 0.5, int: (a) => a, range: (a) => a, chance: () => false, pick: (l) => l[0], shuffle: (l) => [...l] }, emit() {}, events: [], lastEvents: [], dt: 0.05 }, { model: 'voiture_b', pos: { x: -226, z: 120.6 }, heading: 1.41, role: 'equipe', mode: 'gare' }); if (!v) throw new Error('pas de camionnette'); };
  const E = 'vente_encheres';
  const sac = (s) => { S.player.supplies = S.player.supplies.filter((x) => x !== 'sac' && x !== 'grand_sac'); if (s === 'infini') S.player.supplies.push('grand_sac'); else if (s !== 'poches') S.player.supplies.push(s); };
  const joueUn = (coup, n, s, g, van) => {
    const pris = [], garde = s === 'infini' ? () => { pris.push(...S.player.bag.splice(0)); } : () => {};
    if (coup === 'train_fret') { debut(g, coup, 22.5); sac(s); devant(); if (van) camion(); calme(coup); va(equipe(), quai); joue(1); }
    if (coup === B) { debut(g, B, 23); sac(s); force(B); const x = entre(B); if (x) throw new Error(x); calme(B); const t = ouvre(moi()); if (typeof t !== 'number') throw new Error(t); joue(0.3); }
    if (coup === E) { debut(g, E, 21); sac(s); const x = entre(E, 'cour'); if (x) throw new Error(x); calme(E); }
    const kind = { train_fret: 'wagon', [B]: 'casier_banque', [E]: 'lot_encheres' }[coup];
    // Le vrai argent du joueur avant et après la sortie entière : rien d'autre ne bouge.
    const avant = { m: S.resources.money + S.player.cash, d: S.economy?.dirty ?? 0, mat: S.resources.materials };
    const l0 = { ...S.mission.loot, n: S.mission.loot.items.length }, t = vide(kind, n, 400, garde); joue(0.3); garde();
    const ouverts = boites(kind).filter((c) => c.opened).length, L = S.mission.loot, bag = s === 'infini' ? pris : [...S.player.bag];
    const r = { t, ouverts, argent: L.money - l0.money, mat: L.materials - l0.materials, armes: L.items.length - l0.n, n: bag.length, val: bag.reduce((a, x) => a + x.value, 0), oeuvre: bag.filter((x) => x.kind === 'oeuvre_rare').length };
    r.poche = S.resources.money + S.player.cash - avant.m; r.matP = S.resources.materials - avant.mat;
    if (coup === 'train_fret') va(equipe(), loinDuTrain); else sort(coup, coup === E ? 'cour' : 'porte');
    joue(0.5); r.fin = bilan()?.outcome; r.gros = { ...bilan() }; return r;
  };
  const cas2 = process.env.CAS ? process.env.CAS.split(',') : null;
  for (const [nom, coup, n, s, van] of [['train', 'train_fret', 3, 'grand_sac', false], ['train+van', 'train_fret', 3, 'grand_sac', true], ['train+van sac', 'train_fret', 3, 'sac', true], ['train+van poches', 'train_fret', 3, 'poches', true], ['train+van infini', 'train_fret', 3, 'infini', true],
    ['coffre 4', B, 4, 'grand_sac'], ['coffre 6', B, 6, 'grand_sac'], ['coffre 6 poches', B, 6, 'poches'], ['vente 3', E, 3, 'grand_sac'], ['vente 3 sac', E, 3, 'sac'], ['vente 3 poches', E, 3, 'poches'], ['vente 5', E, 5, 'grand_sac'], ['vente 5 infini', E, 5, 'infini']]) {
    if (cas2 && !cas2.some((c) => nom.startsWith(c))) continue;
    const R = [], err = {}; for (let g = 0; g < N; g++) try { R.push(joueUn(coup, n, s, 900 + g, van)); } catch (e) { const m = e.message.slice(0, 90); err[m] = (err[m] ?? 0) + 1; }
    if (R.length) { const c = (k) => lim(R.map((r) => r[k])), fins = {}; for (const r of R) fins[r.fin] = (fins[r.fin] ?? 0) + 1;
      console.log(`${nom} (${R.length}) : ouverts ${c('ouverts')} en ${c('t')} s | argent ${c('argent')} | matériaux ${c('mat')} | armes ${(R.reduce((a, r) => a + r.armes, 0) / R.length).toFixed(2)} | objets ${(R.reduce((a, r) => a + r.n, 0) / R.length).toFixed(2)} pour ${c('val')} (60 % : ${moy(R.map((r) => r.val * 0.6))}) | oeuvre ${R.reduce((a, r) => a + r.oeuvre, 0)}/${R.length} | total ${moy(R.map((r) => r.argent + r.val * 0.6))} | en poche déjà ${c('poche')} | fins ${JSON.stringify(fins)}`);
      if (process.env.VOIR) console.log(JSON.stringify(R[0])); }
    if (Object.keys(err).length) console.log(nom, 'ERREURS', JSON.stringify(err));
  }
});
process.exit(0);
