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
import { ROOT, charge, oublie } from './check-ville.mjs';

const opt = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const [k, ...v] = a.slice(2).split('='); return [k, v.join('=') || true]; }));
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`), GROUPES = ['identites', 'donnees', 'ouverture', 'attaques', 'tenues', 'chef', 'garnison', 'renfort', 'postes', 'bases', 'secteur', 'biens', 'maisons', 'vigiles', 'coups', 'taxi', 'saluer', 'comptes'];
const groupes = opt.groupe ? opt.groupe.split(',') : GROUPES.filter((g) => g !== 'comptes' || !opt.quartier);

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
    export * as NAV from ${src('nav/index.ts')}; export * as DISQUE from ${JSON.stringify(`${ROOT}src/save/migrations.ts`)}; export { rosterOf } from ${src('npc/people/roster.ts')}; export { onRoadway } from ${src('traffic/common.ts')}; export * as TRAFIC from ${src('traffic/index.ts')}; export * as HEURE from ${src('city/clock.ts')}; export * as APPEL from ${src('traffic/calls.ts')}; export { scheduleAttack } from ${src('world/missions.ts')}; export { spawnEnemy } from ${src('world/spawn.ts')}; export { interactionsOf } from ${src('player/interactions.ts')}; export * as SOUTE from ${src('world/prizes.ts')};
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

await partie('identites', () => {
  // Nom, allure, caractère, logement, métier, lieu de travail, habitudes : une empreinte. Les proches à part : un ancien peut en gagner, jamais en perdre.
  const ref = `${ROOT}tools/refs/habitants.json`, { seats } = rosterOf(), ligne = (s) => {
    const p = GENS.personOf(neuf, s.key);
    return [p.name, createHash('sha1').update(JSON.stringify([p, s.workplaceId, s.hauntId, s.restDay, s.keeper])).digest('hex').slice(0, 12), s.links.map((l) => `${seats[l.to].key}/${l.kind}`).sort()];
  };
  const tous = Object.fromEntries(seats.map((s) => [s.key, ligne(s)]));
  if (opt.figer || !existsSync(ref)) { writeFileSync(ref, `{\n${Object.entries(tous).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n}\n`); console.log(`note  référence écrite : ${seats.length} habitants`); }
  const avant = JSON.parse(readFileSync(ref, 'utf8')), cles = Object.keys(avant);
  const partis = cles.filter((k) => !tous[k]), changes = cles.filter((k) => tous[k] && tous[k][1] !== avant[k][1]), seuls = cles.filter((k) => tous[k] && avant[k][2].some((l) => !tous[k][2].includes(l)));
  const cite = (l) => l.slice(0, 5).map((k) => `${avant[k][0]} (${k})`).join(', ');
  dit(!partis.length && !changes.length, `les ${cles.length} habitants d'avant la vague 6 n'ont pas changé`, partis.length ? `${partis.length} partis : ${cite(partis)}` : changes.length ? `${changes.length} changés : ${cite(changes)}` : '');
  dit(!seuls.length, 'ils ont gardé tous leurs proches', seuls.length ? `${seuls.length} : ${cite(seuls)}` : '');
});

await partie('donnees', () => {
  for (const [id, { gang, apres, habit, rues, commerces }] of Object.entries(voulus)) {
    const d = map.districts.find((x) => x.id === id), data = DISTRICTS[id], g = GANGS[gang], ids = Object.keys(rues), chef = ids.at(-1), mal = [];
    if (d.gang !== gang) { dit(false, `${data.name} : tenu par ${gang}`, `aujourd'hui ${d.gang ?? 'personne'}`); continue; }
    if (!g?.color || !g.rivals?.length || g.habit !== habit) mal.push(`${gang} : couleur, rivaux ou habitude`);
    if (d.bossStreet !== chef || !ENEMIES[d.boss]?.boss) mal.push(`le chef doit tenir ${chef}`);
    if (!g?.bossNames?.[id]) mal.push('le chef n\'a pas de nom');
    if (!data.neighbors?.length) mal.push('pas de voisins');
    for (const v of data.neighbors ?? []) if (!DISTRICTS[v]?.neighbors?.includes(id)) mal.push(`voisin à sens unique : ${v}`);
    if (d.streetIds.join() !== ids.join()) mal.push(`rues : ${d.streetIds.join(', ') || 'aucune'}`);
    if (data.controlledIncomeMult === 1 && data.controlledAttackMult === 1) mal.push('le tenir ne change rien (controlled*Mult)');
    dit(!mal.length, `${data.name} : ${g.name}, ${ids.length} rues`, mal.join(' ; '));
    const shops = map.shops.filter((s) => ids.includes(s.streetId));
    dit(shops.length === commerces && shops.every((s) => libre(s.door) && REMISE.isReached(map, s.door)), `${data.name} : ${commerces} commerces, porte libre`, shops.map((s) => s.id).join(', '));
    for (const [rue, difficulte] of Object.entries(rues)) {
      const def = map.streets[rue], relais = map.relays.find((r) => r.streetId === rue), non = [];
      if (!def || !map.streetIds.includes(rue)) { dit(false, rue, 'absente'); continue; }
      const c = def.captureZone, milieu = entre(c);
      if (STREETS[rue].difficulty !== difficulte) non.push(`difficulté ${STREETS[rue].difficulty} au lieu de ${difficulte}`);
      if (!MILESTONES[apres].unlocks.includes(rue)) non.push(`ne s'ouvre pas avec ${apres}`);
      for (const [nom, z] of [['spawn', def.playerSpawn], ['exit', def.exitZone]]) if (loin(entre(z), milieu) <= 55) non.push(`${nom} à ${loin(entre(z), milieu).toFixed(0)} m, plus de 55 voulus`);
      let abris = 0;
      for (let z = c.cz - 6; z < c.cz + c.d + 6; z++) for (let x = c.cx - 6; x < c.cx + c.w + 6; x++) if (['basse', 'haute'].includes(Q.cellAt(map, x + 0.5, z + 0.5))) abris++;
      if (abris < 6) non.push(`${abris} cases d'abri, 6 voulues`);
      for (const [nom, liste] of [['ennemis', def.enemySpawns], ['renforts', def.reinforcementSpawns], ['police', def.policeSpawns], ['ronde', def.patrol]]) {
        const pris = liste.filter((p) => !libre(p) || !REMISE.isReached(map, p));
        if (!liste.length || pris.length) non.push(`${nom} : ${pris.length || 'aucun'} poste ${liste.length ? 'bouché' : ''}`);
      }
      if (!relais) non.push('pas de relais');
      else if (!libre(entre(relais.entrance)) || !REMISE.isReached(map, entre(relais.entrance))) non.push('relais : porte bouchée');
      else if (Q.groundAt(map, relais.vehicleSpawn.pos.x, relais.vehicleSpawn.pos.z) !== 'route') non.push('relais : sa voiture n\'est pas sur la chaussée');
      dit(!non.length, `${STREETS[rue].name}, difficulté ${difficulte}, ${STREETS[rue].incomePerMinute} $ par minute`, non.join(' ; '));
    }
  }
});

await partie('ouverture', () => {
  for (const [id, { apres, rues }] of Object.entries(voulus)) {
    const ids = Object.keys(rues);
    if (!ids.every((r) => map.streetIds.includes(r))) { dit(false, `${id} : pas encore de rues à prendre`); continue; }
    partieNeuve(false);
    const avant = ids.filter((r) => S.unlocks.includes(r));
    S.milestones[apres].status = 'atteint';
    const non = refus({ type: 'claim_milestone', milestoneId: apres });
    dit(!avant.length && !non && ids.every((r) => S.unlocks.includes(r)), `${id} : fermé au départ, ouvert par « ${MILESTONES[apres].name} »`, [avant.length ? `déjà ouvertes : ${avant}` : '', non ?? ''].filter(Boolean).join(' ; '));
    dit(!MILESTONES[apres].soon, `${id} : son jalon peut se gagner`);
  }
});

await partie('attaques', () => {
  const rues = Object.values(voulus).flatMap((p) => Object.keys(p.rues)).filter((r) => map.streetIds.includes(r));
  if (!rues.length) return void dit(false, 'aucune rue à attaquer');
  // À la planque, donc le plus souvent à l'autre bout de la ville.
  let pire = { rue: '', reste: Infinity }; const non = [];
  for (const rue of opt.quartier ? rues : map.streetIds) {
    partieNeuve(false);
    Object.assign(S.streets[rue], { owner: 'joueur', heldSince: 0, attack: { at: S.time.now + 305, warned: false } });
    S.city.nextClashAt = Infinity;
    const ev = jusqua((e) => e.some((x) => x.type === 'street_attack_warning' && x.streetId === rue), 310), alerte = ev?.find((e) => e.type === 'street_attack_warning');
    if (!alerte) { non.push(`${rue} : jamais annoncée`); continue; }
    const delai = alerte.at - S.time.now, route = NAV.findRoute(map, NAV.traveller(S, map).pos, entre(map.streets[rue].captureZone), 'voiture'), trajet = route ? NAV.timeLeft(route, 0) : Infinity, reste = delai - trajet;
    if (reste < pire.reste) pire = { rue, reste };
    if (delai < 119 || delai > 301) non.push(`${rue} : alerte de ${delai.toFixed(0)} s`);
    if (delai < Math.min(300, 120 + trajet) - 6) non.push(`${rue} : ${delai.toFixed(0)} s, le trajet de ${trajet.toFixed(0)} s n'est pas compté`);
    if (reste < 30) non.push(`${rue} : ${trajet.toFixed(0)} s de route pour ${delai.toFixed(0)} s d'alerte`);
    joue(3);
    if (S.streets[rue].attack?.at !== alerte.at) non.push(`${rue} : l'heure annoncée a bougé`);
  }
  dit(!non.length, `alertes joignables en voiture depuis la planque, la plus serrée garde ${pire.reste.toFixed(0)} s (${pire.rue})`, non.join(' ; '));
  // Trois rues tenues dans un quartier : 30 minutes entre deux attaques de ce quartier, 6 minutes dans toute la ville.
  const trois = Object.values(voulus).map((p) => Object.keys(p.rues)).find((r) => r.every((x) => map.streetIds.includes(x)));
  partieNeuve(false);
  for (const rue of [...trois, 'rue_acacias', 'rue_moulin']) Object.assign(S.streets[rue], { owner: 'joueur', heldSince: 0, attack: null });
  const heures = [];
  for (const rue of [...trois, 'rue_acacias', 'rue_moulin']) scheduleAttack(JEU.createContext(S, 0.05), rue, 60);
  for (const rue of [...trois, 'rue_acacias', 'rue_moulin']) heures.push({ rue, at: S.streets[rue].attack.at });
  heures.sort((a, b) => a.at - b.at);
  const ecart = (l) => Math.min(...l.slice(1).map((h, i) => h.at - l[i].at));
  dit(ecart(heures) >= MISSIONS.defense.minGap - 1, `6 minutes entre deux attaques, partout`, `${ecart(heures).toFixed(0)} s`);
  dit(ecart(heures.filter((h) => trois.includes(h.rue))) >= 1799, '30 minutes entre deux attaques d\'un quartier dont les trois rues sont tenues', `${ecart(heures.filter((h) => trois.includes(h.rue))).toFixed(0)} s`);
});

await partie('tenues', () => {
  // Toutes les rues du quartier sont au joueur : lieux, relais, business, une défense, puis dix minutes sans rien casser.
  for (const [id, { rues: plan }] of Object.entries(voulus)) {
    const rues = Object.keys(plan).filter((r) => map.streetIds.includes(r)), non = [];
    if (!rues.length) { dit(false, `${DISTRICTS[id].name} : aucune rue à tenir`); continue; }
    partieNeuve();
    S.city.nextClashAt = Infinity;
    for (const rue of rues) Object.assign(S.streets[rue], { owner: 'joueur', heldSince: S.time.now, attack: null });
    joue(1);
    const lieux = () => W.placesOf(S), de = (kind, rue) => lieux().filter((p) => p.kind === kind && p.streetId === rue).length;
    for (const rue of rues) {
      if (de('local', rue) || de('rue', rue)) non.push(`${rue} : un local ou une rue à prendre`);
      if (!lieux().some((p) => p.kind === 'relais' && p.streetId === rue)) non.push(`${rue} : pas de relais`);
      if (W.checkOnSite(S, rue) !== 'introuvable') non.push(`${rue} : business, ${W.checkOnSite(S, rue)}`);
      for (const b of Object.keys(S.businesses)) { if (!S.unlocks.includes(b)) S.unlocks.push(b); if (refus({ type: 'build_business', businessId: b, streetId: rue }) === null) non.push(`${rue} : ${b} ouvert en ville`); }
    }
    dit(!non.length, `${DISTRICTS[id].name} : trois rues tenues, trois relais, aucun local de business`, non.join(' ; '));
    // Une attaque annoncée, puis lancée devant lui, et repoussée.
    const rue = rues[0], zone = entre(map.streets[rue].captureZone);
    pose(zone);
    scheduleAttack(JEU.createContext(S, 0.05), rue, 60);
    const alerte = jusqua((e) => e.some((x) => x.type === 'street_attack_warning' && x.streetId === rue), 320);
    if (!dit(!!alerte && de('rue', rue) === 1, `attaque annoncée : ${rue} se défend`, alerte ? '' : 'jamais annoncée')) continue;
    S.streets[rue].attack.at = S.time.now + 1;
    const moiFort = () => { const u = moi(); if (u) u.hp = u.stats.maxHp; };
    let lancee = false, repoussee = false;
    for (let i = 0; i < 240 && !repoussee; i++) {
      const ev = joue(1); moiFort();
      lancee ||= S.mission?.kind === 'defense'; repoussee ||= ev.some((e) => e.type === 'street_defended' && e.streetId === rue);
      if (lancee) for (const u of S.mission.units) if (u.faction === 'gang' && u.life === 'actif') u.life = 'mort';
    }
    dit(lancee && repoussee, 'elle est lancée, puis repoussée', `${lancee ? '' : 'pas lancée '}${repoussee ? '' : 'pas repoussée'}`.trim());
    dit(S.streets[rue].owner === 'joueur' && S.streets[rue].attack?.at - S.time.now >= 1790, 'la suivante dans 30 minutes au moins', `${Math.round((S.streets[rue].attack?.at ?? NaN) - S.time.now)} s`);
    const argent = S.resources.money; let minutes = 0;
    for (; minutes < 10; minutes++) { joue(60); moiFort(); lieux(); for (const r of rues) W.checkOnSite(S, r); }
    dit(rues.every((r) => S.streets[r].owner === 'joueur'), 'dix minutes en ville sans erreur', `${Math.round(S.resources.money - argent)} $`);
    // De la planque non plus, aucun business ne s'y ouvre.
    partieNeuve(false);
    for (const r of rues) Object.assign(S.streets[r], { owner: 'joueur', heldSince: S.time.now, attack: null });
    Object.assign(S.resources, { money: 1e6, materials: 1e6, influence: 1e6, parts: 1e6 }); S.player.cash = 1e6;
    const ouverts = rues.filter((r) => Object.keys(S.businesses).some((b) => { if (!S.unlocks.includes(b)) S.unlocks.push(b); return refus({ type: 'build_business', businessId: b, streetId: r }) === null; }));
    dit(!ouverts.length, 'aucun business ne s\'ouvre de la planque dans une rue sans local', ouverts.join(', '));
  }
});

await partie('chef', () => {
  // Une prise de la rue du chef, jouée deux fois : avec son nom, puis sans. Seul le nom doit changer.
  const prise = (rue, secondes, relit) => {
    partieNeuve();
    S.unlocks.push('prise_rue', rue);
    // Il arrive de loin : les guetteurs ne se postent que hors de sa vue.
    const but = entre(map.streets[rue].captureZone), vus = [], de = entre(map.streets[rue].playerSpawn), t = Math.min(1, 60 / loin(de, but)), bord = { x: but.x + (de.x - but.x) * t, z: but.z + (de.z - but.z) * t };
    const pres = (p) => { for (let n = 0; n < 12; n++) for (let a = 0; a < 12; a++) { const q = { x: Math.floor(p.x + Math.cos(a / 2) * n) + 0.5, z: Math.floor(p.z + Math.sin(a / 2) * n) + 0.5 }; if (LIEU.isWalkable(S, map, Q.toCell(q))) return q; } return p; };
    pose(pres(bord)); for (let i = 0; i < 20; i++) { moi().hp = moi().stats.maxHp; joue(1); }
    const la = pres(but); pose(la);
    for (let i = 0; i < secondes * 20; i++) {
      const u = moi(); u.hp = u.stats.maxHp; u.bleeding = 0; u.life = 'actif'; Object.assign(S.police, { heat: 0, level: 0 });
      if (loin(u.pos, but) > 5) Object.assign(u, { pos: { ...la }, prevPos: { ...la } });
      // Ses hommes tombent d'abord : il vient avec les derniers.
      if (i % 20 === 19) { const o = S.mission.units.find((x) => x.faction === 'gang' && x.life === 'actif' && !V.ENEMIES[x.enemy].boss && loin(x.pos, but) < 70); if (o) Object.assign(o, { hp: 0, life: 'mort' }); }
      for (const e of sim.update(0.05 + 1e-9)) if (e.type === 'boss_engaged') vus.push(S.mission.units.find((x) => x.id === e.unitId)?.name);
      if (relit && vus.length && !relit.fait) { relit.fait = true; relit.nom = V.DISQUE.decode(V.DISQUE.encode(S)).file.state.mission.units.find((x) => V.ENEMIES[x.enemy]?.boss)?.name; }
    }
    return { vus, noms: S.mission.units.filter((x) => V.ENEMIES[x.enemy]?.boss).map((x) => x.name), chef: S.mission.units.find((x) => V.ENEMIES[x.enemy]?.boss) };
  };
  for (const d of map.districts.filter((x) => x.boss && x.bossStreet && (!opt.quartier || x.id === opt.quartier || x.id === 'banlieue'))) {
    const vrai = V.GANGS[d.gang].bossNames?.[d.id], metier = V.ENEMIES[d.boss].name, nom = vrai ?? metier, relit = {}, a = prise(d.bossStreet, 90, relit);
    if (!dit(a.noms.length === 1 && a.noms[0] === nom, `${DISTRICTS[d.id].name} : son chef s'appelle ${nom}`, a.noms.join() === nom ? '' : a.noms.join() || 'jamais venu')) continue;
    dit(a.vus.length > 0 && a.vus.every((n) => n === nom), 'le bandeau dit son nom', a.vus.join());
    dit(relit.nom === nom, 'la partie relue en plein combat le garde', relit.nom ?? '');
    const image = () => JSON.stringify(S).replaceAll(nom, metier);
    if (vrai) {
      const avec = image(), noms = V.GANGS[d.gang].bossNames; delete V.GANGS[d.gang].bossNames;
      prise(d.bossStreet, 90); dit(avec === JSON.stringify(S), 'le même combat, au nom près'); V.GANGS[d.gang].bossNames = noms;
      prise(d.bossStreet, 90);
    }
    // Il meurt : son corps, le dossier et les messages parlent de lui.
    const chef = S.mission.units.find((x) => V.ENEMIES[x.enemy]?.boss); chef.hp = 0; chef.life = 'mort'; joue(2);
    const restes = [...S.npc.bodies.filter((b) => b.unitId === chef.id).map((b) => b.name), chef.name]; dit(restes.every((n) => n === nom), 'son corps aussi', restes.join());
    // Le même homme envoyé dans une autre rue n'est qu'un chef de plus.
    const autre = map.streetIds.find((r) => map.streets[r].districtId === d.id && r !== d.bossStreet), u = V.spawnEnemy(JEU.createContext(S, 0.05), S.mission, d.boss, 'assaut', entre(map.streets[autre].captureZone), null, entre(map.streets[autre].captureZone), autre);
    dit(u.name === metier, `appelé ailleurs, il reste « ${metier} »`, u.name === metier ? '' : u.name);
  }
});

await partie('garnison', () => {
  // La rue du chef quand la ville est pleine : 9 policiers et des passants. Il entre le premier avec deux gardes, personne n'est perdu, et la rue attend qu'il soit à terre.
  // `plein` : plus une seule place. `mur` : il est là où l'on ne va pas. `loin` : il reste chez lui, au calme. `fuite` : il s'est enfui.
  const chefDe = (rue) => S.mission.units.find((x) => V.ENEMIES[x.enemy]?.boss && x.ai?.streetId === rue && x.life === 'actif');
  const prise = (rue, cas) => {
    partieNeuve(); S.unlocks.push('prise_rue', rue);
    const but = entre(map.streets[rue].captureZone), de = entre(map.streets[rue].playerSpawn), t = Math.min(1, 60 / loin(de, but)), quartier = S.districts[map.streets[rue].districtId];
    const pres = (p) => { for (let n = 0; n < 12; n++) for (let a = 0; a < 12; a++) { const q = { x: Math.floor(p.x + Math.cos(a / 2) * n) + 0.5, z: Math.floor(p.z + Math.sin(a / 2) * n) + 0.5 }; if (LIEU.isWalkable(S, map, Q.toCell(q))) return q; } return p; };
    const actifs = () => S.mission.units.filter((x) => x.life === 'actif' && x.faction !== 'equipe'), figes = new Set(), hommes = new Set(), r = { entre: null, gardes: 0, pris: null, tot: false, partis: [], max: 0, retour: null, approche: null };
    // Loin de lui, à pied, et ils n'en bougent pas : la foule d'une descente.
    const foule = (policiers, passants) => {
      const ctx = JEU.createContext(S, 0.05), lieux = map.streetIds.flatMap((id) => map.streets[id].civilianSpawns.map((p) => ({ id, p }))).filter((l) => loin(l.p, but) > 30).sort((a, b) => loin(a.p, but) - loin(b.p, but));
      for (let i = 0; i < policiers + passants; i++) { const l = lieux[i % lieux.length], x = V.spawnEnemy(ctx, S.mission, i < policiers ? 'agent' : 'passant', i < policiers ? 'police' : 'civil', l.p, null, l.p, l.id); figes.add(x.id); }
    };
    const total = Object.values(V.STREETS[rue].gang).reduce((a, b) => a + b, 0) + Object.values(V.STREETS[rue].reinforcement).reduce((a, b) => a + b, 0) * V.STREETS[rue].reinforcementWaves;
    // Un guetteur de plus que de postes ne sort pas : la Poterne en a 11 pour 10.
    const sansPoste = Math.max(0, Object.values(V.STREETS[rue].watch).reduce((a, b) => a + b, 0) - map.streets[rue].enemySpawns.length);
    let la = pres({ x: but.x + (de.x - but.x) * t, z: but.z + (de.z - but.z) * t }), debut = null, mur = null, chute = null, repart = null, pv = 0, jamais = 0, envoi = null;
    const postes = () => map.streets[rue].enemySpawns.map((p) => ({ ...p })).sort((a, b) => loin(a, but) - loin(b, but));
    for (let i = 0; i < 6000 && r.pris === null; i++) {
      if (i === 400) { la = pres(but); if (cas === 'plein') foule(24 - actifs().length, 0); else foule(9, 4); }
      const u = moi(); Object.assign(u, { hp: u.stats.maxHp, bleeding: 0, life: 'actif' }); Object.assign(S.police, { heat: 0, level: 0 });
      if (loin(u.pos, la) > 5) Object.assign(u, { pos: { ...la }, prevPos: { ...la } });
      for (const x of S.mission.units) if (figes.has(x.id)) { x.ai.nextThinkTick = Infinity; x.ai.mode = 'calme'; x.order = null; x.path = []; }
      const avant = new Map(actifs().filter((x) => figes.has(x.id)).map((x) => [x.id, loin(x.pos, u.pos)])), chef = chefDe(rue);
      const autres = S.mission.units.filter((x) => x.faction === 'gang' && x.ai?.streetId === rue && x.life === 'actif' && x !== chef && x.vehicleId === null);
      // La garde tombe une fois le chef entré, un homme par seconde. Sans place, il n'y a que le temps qui passe.
      if (r.entre !== null && i % 20 === 19 && autres.length) Object.assign(autres[0], { hp: 0, life: 'mort' });
      if (chef && r.entre !== null && !autres.length) {
        if (cas === 'mur' && !mur) mur = { pos: murPres(but), a: i };
        if (cas === 'loin' && !mur) mur = { pos: pres(postes().find((p) => loin(p, but) > 24) ?? postes().pop()), a: i };
        if (cas === 'fuite' && repart === null) { chef.hp = pv = 60; chef.life = 'parti'; repart = i; }
      }
      if (cas === 'mur' && mur && chef && r.approche === null) { if (loin(chef.pos, mur.pos) > 4 && i > mur.a + 1) r.approche = (i - mur.a) / 20; else Object.assign(chef, { pos: { ...mur.pos }, prevPos: { ...mur.pos }, path: [], order: null, hp: chef.stats.maxHp }); }
      // Il ne voit rien et ne bouge pas, jusqu'à ce que `world` ou `ai/chief.ts` l'envoie.
      if (cas === 'loin' && mur && chef && r.approche === null) {
        if (chef.ai.memo.contact === true && chef.ai.mode === 'combat' && i > mur.a + 1) envoi ??= i;
        if (chef.ai.memo.butX !== undefined && chef.ai.memo.butX !== null && loin({ x: chef.ai.memo.butX, z: chef.ai.memo.butZ }, u.pos) < 1 && i > mur.a + 1) envoi ??= i;
        if (envoi === null) { Object.assign(chef, { pos: { ...mur.pos }, prevPos: { ...mur.pos }, path: [], order: null, hp: chef.stats.maxHp }); Object.assign(chef.ai, { mode: 'calme', nextThinkTick: Infinity }); Object.assign(chef.ai.memo, { contact: false, butX: null, butZ: null }); }
        else { if (envoi === i) chef.ai.nextThinkTick = 0; if (loin(chef.pos, u.pos) < 14) { r.approche = (envoi - mur.a) / 20; r.marche = (i - envoi) / 20; } }
      }
      const reste = S.mission.sortie.fronts[rue].reinforcements.left, ev = sim.update(0.05 + 1e-9), venu = chefDe(rue);
      // Un gang qui craque, ou une rue tombée, n'appelle plus personne : ces renforts-là ne sont pas des hommes perdus.
      if (ev.some((e) => e.type === 'gang_broken' && e.streetId === rue) || (r.pris === null && ev.some((e) => e.type === 'street_captured'))) jamais += reste;
      for (const e of ev) if (e.type === 'action_started' && e.kind === 'prise') debut = i; else if (e.type === 'street_captured' && e.streetId === rue) r.pris = i;
      for (const x of S.mission.units) if (x.faction === 'gang' && x.ai?.streetId === rue) hommes.add(x.id);
      for (const [id, d] of avant) if (!S.mission.units.some((x) => x.id === id)) r.partis.push(d);
      r.max = Math.max(r.max, S.mission.units.filter((x) => x.life === 'actif').length);
      if (venu && r.entre === null) { r.entre = (i - debut) / 20; r.gardes = S.mission.units.filter((x) => x.id < venu.id + 40 && x.id > venu.id && x.faction === 'gang' && x.ai?.streetId === rue).length || S.mission.units.filter((x) => x.faction === 'gang' && x.ai?.streetId === rue && x.life === 'actif' && x !== venu).length; }
      if (repart !== null && venu && r.retour === null) { r.retour = (i - repart) / 20; r.pv = venu.hp; }
      if (r.pris === null && quartier.controlled) r.tot = true;
      // Il ne tombe qu'une fois sa garde à terre et l'essai du cas vu, après 25 s de zone tenue.
      const vu = cas === 'mur' || cas === 'loin' ? r.approche !== null : cas === 'fuite' ? r.retour !== null : true;
      if (r.pris !== null && chute === null) r.tot = true;
      if (venu && chute === null && vu && (S.mission.memo.tenue >= MISSIONS.prise.holdTime - 1 ? ++attente > 60 : seul > 900)) { Object.assign(venu, { hp: 0, life: 'mort' }); chute = i; }
      if (!venu) attente = 0;
      // Il se bat dans la zone même : elle ne se tient jamais, il tombe là.
      seul = venu && vu && !autres.length ? seul + 1 : 0;
    }
    return { ...r, hommes: hommes.size - (cas === 'fuite' ? 1 : 0), total: total - sansPoste - jamais * Object.values(V.STREETS[rue].reinforcement).reduce((a, b) => a + b, 0), chute, controle: quartier.controlled, texte: S.mission.memo.texte_tenir_zone };
  };
  let attente = 0, seul = 0;
  const murPres = (p) => { for (let n = 6; n < 70; n++) for (let a = 0; a < 24; a++) { const q = { x: p.x + Math.cos(a / 4) * n, z: p.z + Math.sin(a / 4) * n }; let plein = true; for (let x = -2; x <= 2 && plein; x++) for (let z = -2; z <= 2 && plein; z++) plein = !LIEU.isWalkable(S, map, Q.toCell({ x: q.x + x, z: q.z + z })); if (plein) return q; } throw new Error('aucun mur'); };
  for (const d of map.districts.filter((x) => x.boss && x.bossStreet && (!opt.quartier || x.id === opt.quartier || x.id === 'vieille'))) {
    console.log(`      ${DISTRICTS[d.id].name}`);
    for (const cas of ['', 'plein', 'mur', 'loin', 'fuite']) {
      attente = seul = 0;
      const r = prise(d.bossStreet, cas), dit2 = (ok, texte, detail) => dit(ok, `  ${cas || '9 policiers'} : ${texte}`, detail);
      if (!dit2(r.entre !== null && r.entre < (cas === 'plein' ? 30 : 12) && r.gardes >= 2, 'le chef entre avec deux gardes', r.entre === null ? 'jamais venu' : `${r.entre} s, ${r.gardes} gardes`)) continue;
      dit2(!r.tot && r.chute !== null && r.pris !== null && r.pris > r.chute && r.controle, 'la rue attend sa chute, puis elle est prise', r.pris === null ? `jamais prise, « ${r.texte} »` : `${((r.pris - r.chute) / 20).toFixed(1)} s après`);

      if (!cas) dit2(r.hommes >= r.total, 'aucun homme perdu', `${r.hommes} sur ${r.total}, ${r.max} debout au plus`);
      if (cas === 'plein') dit2(r.entre < 12 || (r.partis.length > 0 && Math.min(...r.partis) >= 11), 'des policiers lui laissent la place, loin du joueur', r.partis.length ? `${r.partis.length}, le plus près à ${Math.min(...r.partis).toFixed(0)} m` : 'inutile, des hommes au calme d\'autres rues ont laissé la leur');
      if (cas === 'mur') dit2(r.approche !== null && r.approche >= 59 && r.approche <= 125, 'hors de portée, il vient', `${r.approche} s`);
      if (cas === 'loin') dit2(r.approche !== null && r.approche <= 90 && r.marche < 40, 'au calme loin de là, il vient', r.approche === null ? 'jamais' : `parti à ${r.approche} s, sur le joueur ${r.marche} s après`);
      if (cas === 'fuite') dit2(r.retour !== null && r.retour < 30 && r.pv <= 60, 'enfui, il revient blessé', `${r.retour} s, ${r.pv} PV`);
    }
  }
  // En défense aussi : ceux qu'une ville pleine laisse dehors entrent dès qu'une place se libère. `bouche` : aucune ne se libère plus, la défense finit quand même.
  const defense = (rue, cas) => {
    partieNeuve(); S.city.nextClashAt = Infinity; S.districts[map.streets[rue].districtId].bossBeaten = true;
    Object.assign(S.streets[rue], { owner: 'joueur', heldSince: S.time.now, attack: null }); pose(entre(map.streets[rue].captureZone));
    const la = { ...moi().pos }, figes = new Set(), vus = new Set(), r = { dure: null, dehors: 0, vide: 0, fin: '' };
    const actifs = () => S.mission.units.filter((x) => x.life === 'actif' && x.faction !== 'equipe'), eux = () => actifs().filter((x) => x.faction === 'gang' && x.ai?.streetId === rue);
    const police = (n) => { const lieux = map.streetIds.flatMap((id) => map.streets[id].civilianSpawns.map((p) => ({ id, p }))).filter((l) => loin(l.p, la) > 60); for (let i = 0; i < n; i++) { const l = lieux[i % lieux.length]; figes.add(V.spawnEnemy(JEU.createContext(S, 0.05), S.mission, 'agent', 'police', l.p, null, l.p, l.id).id); } };
    scheduleAttack(JEU.createContext(S, 0.05), rue, 60); S.streets[rue].attack.at = S.time.now + 1; S.streets[rue].attack.warned = true;
    let debut = null;
    for (let i = 0; i < 8000 && r.dure === null; i++) {
      const u = moi(); Object.assign(u, { hp: u.stats.maxHp, bleeding: 0, life: 'actif' }); Object.assign(S.police, { heat: 0, level: 0 }); if (loin(u.pos, la) > 5) Object.assign(u, { pos: { ...la }, prevPos: { ...la } });
      for (const x of S.mission.units) if (figes.has(x.id)) { x.ai.nextThinkTick = Infinity; x.ai.mode = 'calme'; x.order = null; x.path = []; }
      if (i % 20 === 19) { const o = eux().find((x) => loin(x.pos, la) < 70); if (o) Object.assign(o, { hp: 0, life: 'mort' }); }
      if (debut !== null && cas) police((cas === 'bouche' && S.mission.memo.vague === 2 && S.mission.sortie.fronts[rue].reinforcements.left === 0 ? 24 - actifs().length : i === debut + 1 ? 24 - 4 - actifs().length : 0));
      const ev = sim.update(0.05 + 1e-9), dehors = String(S.mission.memo[`rentres_${rue}`] ?? '').split(',').filter(Boolean).length;
      if (debut === null && S.mission.kind === 'defense') debut = i;
      for (const x of eux()) vus.add(x.id);
      r.dehors = Math.max(r.dehors, dehors); if (dehors && !eux().length) r.vide += 0.05;
      for (const e of ev) if ((e.type === 'street_defended' || e.type === 'street_lost') && e.streetId === rue) { r.dure = (i - debut) / 20; r.fin = e.type; }
    }
    return { ...r, vus: vus.size, reste: S.mission.memo[`rentres_${rue}`] };
  };
  for (const d of map.districts.filter((x) => x.boss && x.bossStreet && (!opt.quartier || x.id === opt.quartier || x.id === 'vieille'))) {
    const [seule, foule, bouche] = ['', 'foule', 'bouche'].map((cas) => defense(d.bossStreet, cas));
    console.log(`      ${DISTRICTS[d.id].name}, défense`);
    dit(foule.vus === seule.vus && foule.fin === 'street_defended' && foule.dure <= seule.dure + 20, '  ville pleine : toute la vague vient, sans traîner', `${foule.vus} sur ${seule.vus}, ${foule.dehors} ont attendu, ${foule.dure} s contre ${seule.dure} s`);
    dit(bouche.fin === 'street_defended' && bouche.dure <= seule.dure + 21 && !bouche.reste, '  plus jamais de place : elle finit quand même', `${bouche.vus} sur ${seule.vus}, ${bouche.dure} s, dont ${bouche.vide.toFixed(0)} s à attendre`);
  }
});

await partie('renfort', () => {
  // Les Marquis : leur voiture part dès l'alerte et se gare 15 à 30 s après. Un renfort à pied, si aucune voiture ne peut venir, n'est pas une faute.
  // `relit` : la partie est enregistrée puis reprise à cet instant, en route ou une fois descendus.
  for (const d of map.districts.filter((x) => V.GANGS[x.gang]?.habit === 'renfort_voiture' && (!opt.quartier || x.id === opt.quartier))) for (const rue of d.streetIds) for (const relit of [null, 'en route', 'descendus']) {
    partieNeuve(); S.unlocks.push('prise_rue', rue);
    const zone = map.streets[rue].captureZone, but = entre(zone), de = entre(map.streets[rue].playerSpawn), t = Math.min(1, 60 / loin(de, but)), data = V.STREETS[rue];
    const pres = (p) => { for (let n = 0; n < 12; n++) for (let a = 0; a < 12; a++) { const q = { x: Math.floor(p.x + Math.cos(a / 2) * n) + 0.5, z: Math.floor(p.z + Math.sin(a / 2) * n) + 0.5 }; if (LIEU.isWalkable(S, map, Q.toCell(q))) return q; } return p; };
    let la = pres({ x: but.x + (de.x - but.x) * t, z: but.z + (de.z - but.z) * t }), avant = null, prise = false;
    const front = () => S.mission.sortie.fronts[rue].reinforcements, autos = new Map(), renforts = new Set(); let connus = new Set(), appels = 0, dernier = 0;
    let relu = null; const perdus = [];
    for (let i = 0; i < 3600 && !prise; i++) {
      if (i === 400) la = pres(but);
      const u = moi(); Object.assign(u, { hp: u.stats.maxHp, bleeding: 0, life: 'actif' }); Object.assign(S.police, { heat: 0, level: 0 });
      if (loin(u.pos, la) > 5) Object.assign(u, { pos: { ...la }, prevPos: { ...la } });
      // Ceux du renfort restent debout tant que la rue n'a pas envoyé tout le sien.
      if (i > 400 && i % 20 === 19) { const o = S.mission.units.find((x) => x.faction === 'gang' && x.life === 'actif' && !renforts.has(x.id) && loin(x.pos, but) < 70) ?? (front().left === 0 && i > dernier + 700 && [...autos.values()].every((a) => a.gare !== null && i > a.gare + 200) ? S.mission.units.find((x) => renforts.has(x.id) && x.life === 'actif') : null); if (o) Object.assign(o, { hp: 0, life: 'mort' }); }
      const ev = sim.update(0.05 + 1e-9), n = front(); prise = ev.some((e) => e.type === 'street_captured' && e.streetId === rue);
      if (n.nextAt !== null && n.nextAt !== avant?.nextAt) { appels++; dernier = i; }
      // La garnison annonce aussi son arrivée : seul le pas où un renfort est servi compte.
      const servi = avant && n.left < avant.left; avant = { ...n };
      for (const x of S.mission.units) if (x.ai?.memo.renfort === 'roule' && !renforts.has(x.id)) { renforts.add(x.id); if (!autos.has(x.vehicleId)) autos.set(x.vehicleId, { part: i, gare: null, hommes: 0, d: Infinity }); autos.get(x.vehicleId).hommes++; }
      for (const e of ev) if (servi && e.type === 'reinforcements_arrived' && e.faction === 'gang') for (const x of S.mission.units.slice(-e.count)) renforts.add(x.id);
      // La garde tombe d'un coup ici : sans cela, la rue serait prise en 20 s, avant ses renforts.
      if (!prise && S.mission.kind === 'prise' && (n.left > 0 || [...autos.values()].some((x) => x.gare === null)) && S.mission.memo.tenue > 10) S.mission.memo.tenue = 10;
      for (const [id, a] of autos) { const v = S.traffic.vehicles.find((x) => x.id === id); if (v && a.gare === null && V.TRAFIC.callStatus(S, id) !== 'route') { a.gare = i; a.d = loin(v.pos, moi().pos); } }
      const [premiere] = autos.values(), eux = () => S.mission.units.filter((x) => renforts.has(x.id));
      if (relit && relu === null && premiere && (relit === 'en route' ? i >= premiere.part + 160 && premiere.gare === null : premiere.gare !== null && eux().every((x) => x.vehicleId === null))) {
        const image = () => eux().map((x) => [x.id, x.enemy, x.life, x.vehicleId, x.ai.memo.renfort ?? ''].join(' ')).join(' ; '), avantLui = image(), places = () => JSON.stringify(S.traffic.vehicles.filter((v) => autos.has(v.id)).map((v) => [v.id, v.seats])), assis = places();
        relu = ((i - premiere.part) / 20).toFixed(0); S = V.DISQUE.decode(V.DISQUE.encode(S)).file.state; sim = JEU.createSim(S);
        if (image() !== avantLui) perdus.push(`hommes : ${avantLui} devient ${image()}`); if (places() !== assis) perdus.push(`voiture : ${assis} devient ${places()}`);
      }
    }
    if (relit) {
      const n = Object.values(data.reinforcement).reduce((a, b) => a + b, 0) * data.reinforcementWaves;
      dit(relu !== null && !perdus.length && appels === data.reinforcementWaves && renforts.size === n && [...autos.values()].every((a) => a.gare !== null) && prise, `  reprise ${relit}${relu === null ? '' : `, ${relu} s après l'alerte`} : ${n} hommes, ni perdus ni doublés`, relu === null ? 'jamais atteint' : [...perdus, `${appels} appels`, `${renforts.size} hommes`, ...(prise ? [] : ['rue pas prise'])].join(', '));
      continue;
    }
    const voulus = Object.values(data.reinforcement).reduce((a, b) => a + b, 0) * data.reinforcementWaves, venus = renforts.size;
    const dis = [...autos.values()].map((a) => `${a.hommes} hommes, ${a.gare === null ? 'jamais garée' : `garée ${((a.gare - a.part) / 20).toFixed(0)} s après, à ${a.d.toFixed(0)} m`}`).join(' ; ');
    dit(appels === data.reinforcementWaves && venus === voulus, `${V.STREETS[rue].name} : ${data.reinforcementWaves} renfort${data.reinforcementWaves > 1 ? 's' : ''}, ${voulus} hommes en tout`, appels === data.reinforcementWaves && venus === voulus ? '' : `${appels} appels, ${venus} hommes`);
    dit(autos.size > 0, `  au moins une voiture part à l'alerte`, dis);
    dit([...autos.values()].every((a) => a.gare !== null && (a.gare - a.part) / 20 >= 15 && (a.gare - a.part) / 20 <= 31 && a.d >= 14), '  garée 15 à 30 s après, à 14 m au moins du joueur', dis);
    dit(prise, '  la rue se prend quand même');
  }
});

await partie('postes', () => {
  // Toutes les rues à prendre, quel que soit le quartier demandé. Renforts, passants et police ne font que passer : leurs points d'arrivée ne comptent pas.
  const non = []; let n = 0;
  for (const id of map.streetIds) for (const [nom, liste] of [['poste', map.streets[id].enemySpawns], ['ronde', map.streets[id].patrol]]) liste.forEach((p, i) => {
    n++; if (V.onRoadway(map, p)) non.push(`${id}, ${nom} ${i + 1} sur la chaussée (${p.x}, ${p.z})`); else if (!libre(p) || !REMISE.isReached(map, p)) non.push(`${id}, ${nom} ${i + 1} hors d'atteinte (${p.x}, ${p.z})`);
  });
  dit(!non.length, `${n} postes et points de ronde de ${map.streetIds.length} rues, aucun sur la chaussée`, non.join(' ; '));
});

await partie('bases', () => {
  // Police et secours : un véhicule de chaque sorte sort de chaque base et vient à une centaine de mètres, puis à l'autre bout de la moitié.
  const VEHICULES = { commissariat: ['voiture_police', 'fourgon_intervention'], hopital: ['ambulance'], caserne: ['camion_pompiers'], garage: ['depanneuse'] }, bases = W.basesOf(map.roads);
  for (const k of Object.keys(VEHICULES)) dit(['sud', 'nord'].every((h) => bases.filter((b) => b.gate.kind === k && b.half === h).length === 1) && map.roads.gates.filter((g) => g.kind === k).length === 2, `${k} : une base par moitié`);
  const portes = map.entrances.filter((e) => e.kind === 'principale' && libre(e.pos));
  for (const b of bases) for (const model of VEHICULES[b.gate.kind]) for (const [court, long] of [[90, 160], [300, 420]]) {
    const but = portes.map((e) => ({ p: e.pos, d: loin(e.pos, b.pos) })).filter((x) => x.d > court && x.d < long).sort((x, y) => W.timeFrom(map, b, x.p) - W.timeFrom(map, b, y.p))[0].p;
    partieNeuve(); pose(but); S.city.nextEventAt = Infinity;
    const ctx = JEU.createContext(S, 0.05), appel = { model, role: 'secours', to: but, from: null, siren: true, unitIds: [] }, lane = map.roads.lanes[b.gate.lane];
    const trajet = V.APPEL.tripTo(ctx, model, lane.id, b.gate.at, V.APPEL.stopsNear(ctx, model, but, null));
    if (!trajet) { dit(false, `${b.gate.id}, ${model}`, 'aucune route'); continue; }
    const id = V.APPEL.launch(ctx, S.mission, appel, { lane, at: b.gate.at }, trajet, {}), debut = S.time.now, prevu = W.timeFrom(map, b, but);
    const ok = jusqua(() => V.TRAFIC.callStatus(S, id) !== 'route', Math.max(60, prevu * 3)), v = S.traffic.vehicles.find((o) => o.id === id);
    dit(!!ok && !!v && loin(v.pos, but) < 45, `${b.gate.id}, ${model} : à ${loin(but, b.pos).toFixed(0)} m en ${(S.time.now - debut).toFixed(0)} s, ${prevu.toFixed(0)} s annoncées`, v ? `${V.TRAFIC.callStatus(S, id)} à ${loin(v.pos, but).toFixed(0)} m` : 'disparu');
  }
  let rien = 0; for (const e of portes) for (const k of Object.keys(VEHICULES)) if (!W.nearestBase(map, k, e.pos)) rien++;
  dit(!rien, `chaque sorte de base mène à ${portes.length} portes`, rien || '');
});

await partie('secteur', () => {
  // Un niveau de recherche, sans rien d'autre : quand la première voiture naît, et où.
  const campagne = map.entrances.filter((e) => e.kind === 'principale' && libre(e.pos) && W.isCountry(map, e.pos) && REMISE.isReached(map, e.pos)), tous = map.entrances.filter((e) => e.kind === 'principale' && libre(e.pos));
  const lieux = [...map.districts.map((d) => [d.id, tous.find((e) => Q.districtAt(map, e.pos) === d.id).pos, 34]), ...['ancienne_bloc_ville_8', 'peripherie_bloc_maison_2'].map((id) => [id, tous.find((e) => e.buildingId === id).pos, 34]), ...[0, 0.15, 0.3, 0.45, 0.6, 0.7, 0.85, 0.99].map((k) => { const e = campagne[Math.floor(k * campagne.length)]; return [e.buildingId, e.pos, 68]; })];
  for (const [nom, p, voulu] of lieux) {
    partieNeuve(); pose(p); S.city.nextEventAt = Infinity;
    const ctx = JEU.createContext(S, 0.05), debut = S.time.now; W.addHeat(ctx, 25, 'temoin');
    let ne = null; const u = () => moi();
    const ok = jusqua((ev) => { S.police.heat = Math.max(S.police.heat, 25); ne = ev.find((e) => e.type === 'reinforcements_arrived' && e.faction === 'police'); return !!ne; }, voulu + 30), t = S.time.now - debut, d = ne ? loin(ne.pos, u().pos) : 0, car = S.traffic.vehicles.some((v) => v.role === 'police');
    dit(!!ok && Math.abs(t - voulu) <= 2 && d >= 60 && car && !LIEU.lineOfSight(S, map, u().pos, ne.pos) | d > 60, `${nom} : voiture de police au bout de ${t.toFixed(0)} s, ${voulu} voulues, à ${d.toFixed(0)} m${car ? '' : ', à pied'}`);
    const la = ok && jusqua(() => S.mission?.units.some((o) => o.faction === 'police' && o.life === 'actif' && loin(o.pos, u().pos) < 45), 90);
    dit(!!la, `${nom} : elle arrive`, ok && S.mission ? S.mission.units.filter((o) => o.faction === 'police').map((o) => loin(o.pos, u().pos).toFixed(0)).join() : '');
  }
});

await partie('biens', () => {
  // Les 5 biens et les 3 receleurs des quartiers neufs : ce que propose la touche E devant eux, puis partir et rentrer par le bien devenu planque.
  const offres = () => interactionsOf(S, map).map((o) => `${o.label}${o.reason ? ` (${o.reason})` : ''}`);
  for (const p of map.properties.filter((x) => ESTATE.buildings.some((b) => b.id === x.id))) {
    const mal = [], { cars } = ESTATE.kinds[p.kind];
    if (!libre(p.door) || !REMISE.isReached(map, p.door)) mal.push('porte bouchée');
    if (p.garageSlots.length < Math.min(2, cars)) mal.push(`${p.garageSlots.length} places de voiture sur ${cars}`);
    if (Q.groundAt(map, p.vehicleSpawn.pos.x, p.vehicleSpawn.pos.z) !== 'route') mal.push('sa voiture n\'est pas sur la chaussée');
    partieNeuve(); S.unlocks.push(...['immobilier', 'villas'].filter((u) => !S.unlocks.includes(u))); S.dirtyMoney = 1e6; S.cleanMoney = 1e6; pose(p.door);
    const vus = offres(); if (!vus.some((l) => /acheter|louer|visiter/i.test(l))) mal.push(`devant la porte : ${vus.join(', ') || 'rien'}`);
    partieNeuve(false); Object.assign(S.estate.list[p.id], { tenure: 'achete', use: 'planque' }); S.garage.push({ id: S.nextId++, model: 'voiture_a', hp: 200, tint: 0, disguised: false, origin: 'achetee', place: p.id }); const auto = S.garage.at(-1).id;
    const non = refus({ type: 'enter_city', streetId: map.hideout.streetId, propertyId: p.id, vehicleId: auto, followerIds: [] }); joue(1);
    const u = S.mission && moi(), v = S.traffic.vehicles.find((o) => o.id === auto);
    if (non || !u || loin(u.pos, p.door) > 25 && !v) mal.push(`partir de là : ${non ?? (u ? `à ${loin(u.pos, p.door).toFixed(0)} m` : 'personne')}`);
    dit(!mal.length, `${p.id}, ${p.name}, ${p.garageSlots.length} place(s) : ${vus.slice(0, 3).join(', ')}`, mal.join(' ; '));
  }
  for (const s of map.services.filter((x) => x.kind === 'receleur')) {
    partieNeuve(); S.unlocks.push(...TYPES.FENCE_IDS.map((f) => FINANCE.fences[f].unlock).filter((x) => x && !S.unlocks.includes(x))); S.time.now = HEURE.nextHour(S.time.now, 15); pose(s.pos);
    // En plein après-midi : certains ferment le soir.
    const vus = offres(); dit(libre(s.pos) && REMISE.isReached(map, s.pos) && vus.some((l) => /^Acheter/.test(l) && !/pas_encore|verrouille/.test(l)), `${s.id} (${FINANCE.fences[s.fenceId].name}) : ${vus.join(', ') || 'rien'}`);
  }
});

await partie('maisons', () => {
  const total = HOMES.houses.length, voulu = opt.quartier ? 6 : 43;
  dit(total >= voulu, `${voulu} maisons neuves`, String(total));
  for (const { id } of HOMES.houses) {
    const tower = map.towers.find((t) => t.id === id), homeId = `${id}/0/maison`, home = LOGIS.homeById(map, homeId), mal = [];
    if (!tower?.house || tower.floors !== 0 || !home) { dit(false, homeId, 'pas de nappe'); continue; }
    const plan = NAPPE.sheetLayout(tower, 0), cells = NAPPE.sheetCells(plan), { rect: o } = plan, at = (p) => { const q = NAPPE.ontoPlan(tower, p); return (Math.floor(q.z) - o.cz) * o.w + Math.floor(q.x) - o.cx; }, vus = new Set([at(plan.exit.at)]);
    for (const c of vus) for (const n of [c + 1, c - 1, c + o.w, c - o.w]) if (cells[n] === 0) vus.add(n);
    if (vus.size !== cells.filter((c) => c === 0).length) mal.push('une pièce est coupée de la porte');
    if (!plan.furniture.some((f) => f.loot)) mal.push('rien à fouiller');
    if (!libre(tower.door) || !REMISE.isReached(map, tower.door)) mal.push('porte de la rue bouchée');
    if (!GENS.residentsOf(homeId).length) mal.push('personne n\'y habite');
    dit(!mal.length, homeId, mal.join(' ; '));
  }
});

await partie('vigiles', () => {
  // La ronde des Cèdres : là de 20 h à 6 h, elle marche, laisse passer, et ne se bat que si l'on force la maison sous ses yeux.
  const eux = () => (S.mission?.units ?? []).filter((u) => u.memo.visite === 'vigile' && u.life === 'actif'), rue = () => eux().filter((u) => (u.pos.level ?? 0) < Q.INSIDE), heure = (h) => { do S.time.now += 5; while (Math.abs(HEURE.clockOf(S.time.now).hour - h) > 0.2); };
  const nuit = (graine, h, hommes) => { S = JEU.createNewGame(graine); heure(h); sim = JEU.createSim(S); while (S.men.length < 3) S.men.push({ ...structuredClone(S.men.find((m) => m.id !== TYPES.PLAYER_ID)), id: S.nextId++ }); sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: S.men.filter((m) => m.id !== TYPES.PLAYER_ID).slice(0, hommes).map((m) => m.id) }); joue(0.1); S.phone.nextIncidentAt = S.city.nextEventAt = Infinity; };
  const vaLa = (p) => { for (const u of S.mission.units.filter((o) => o.faction === 'equipe')) { u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; u.order = null; } };
  for (const { id } of HOMES.houses.filter((h) => h.guarded)) {
    const mal = [], home = LOGIS.homeById(map, `${id}/0/maison`), porte = home.doorOutside;
    nuit(41, 13, 0); vaLa(porte); joue(5); if (eux().length) mal.push('une ronde en plein jour');
    nuit(41, 22, 2); vaLa(porte); joue(4);
    if (rue().length !== 2) { dit(false, id, `${rue().length} vigiles à 22 h`); continue; }
    const ids = rue().map((u) => u.id), depart = rue().map((u) => ({ ...u.pos })), chemin = [0, 0]; let ecart = 0, dernier = depart, fache = false;
    for (let t = 0; t < 90; t++) { joue(1); const la = ids.map((i) => S.mission.units.find((u) => u.id === i)); if (la.some((u) => !u)) { mal.push(`disparu au bout de ${t} s`); break; } la.forEach((u, i) => { chemin[i] += loin(u.pos, dernier[i]); }); dernier = la.map((u) => ({ ...u.pos })); ecart = Math.max(ecart, loin(la[0].pos, la[1].pos)); fache ||= la.some((u) => u.ai.mode === 'combat'); }
    if (ecart > 12) mal.push(`à ${ecart.toFixed(0)} m l'un de l'autre`); if (Math.min(...chemin) < 40) mal.push(`${chemin.map((c) => c.toFixed(0)).join(' et ')} m en 90 s`); if (fache || S.mission.units.some((u) => u.faction === 'equipe' && u.hp < u.stats.maxHp)) mal.push('ils s\'en prennent à un passant');
    // Au petit matin, hors de vue, plus personne.
    vaLa({ x: porte.x, z: porte.z }); heure(6.2); const loinDeLa = map.entrances.filter((e) => loin(e.pos, porte) > 200 && loin(e.pos, porte) < 300 && libre(e.pos))[0].pos; vaLa(loinDeLa); joue(3); if (eux().length) mal.push(`${eux().length} encore là à 6 h`);
    // Forcer sous leurs yeux.
    nuit(42, 23, 0); vaLa(porte); joue(4); const paire = rue(); paire.forEach((u, i) => { u.pos = { x: porte.x + (i ? 1.5 : -1.5), z: porte.z }; u.path = []; u.order = null; });
    const libres = paire.length && refus({ type: 'enter_home', homeId: home.id, way: 'force' }); if (libres) mal.push(`forcer : ${libres}`);
    const vu = jusqua(() => rue().some((u) => u.ai.mode === 'combat'), 12); if (!vu) mal.push('ils laissent forcer la porte');
    // Dedans, un seul, et il réagit.
    nuit(43, 13, 0); vaLa(porte); const non = refus({ type: 'enter_home', homeId: home.id, way: 'force' }), ouvert = !non && jusqua(() => S.homes.active?.enteredBy, 40); joue(0.3);
    const dedans = eux().filter((u) => LOGIS.inHome(map, home, u.pos)); if (!ouvert || dedans.length !== 1) mal.push(`${dedans.length} vigile dedans ${non ?? ''}`);
    else { const g = dedans[0], place = { ...g.pos, level: g.pos.level }; vaLa(NAPPE.sheetLayout(map.towers.find((t) => t.id === id), 0).exit.at); moi().hp = 1e4; pose(place); if (!jusqua(() => g.ai.mode === 'combat', 5)) mal.push('le vigile du dedans laisse voler'); }
    dit(!mal.length, `${id} : ronde de deux, ${chemin.map((c) => c.toFixed(0)).join(' et ')} m en 90 s, écart ${ecart.toFixed(0)} m, un vigile dedans`, mal.join(' ; '));
  }
});

await partie('coups', () => {
  // Les trois gros coups : garnis à leur heure, réussis, ratés, abandonnés, sauvegardés au milieu. L'équipe est solide : on juge le déroulé, pas le combat.
  const heure = (h) => { do S.time.now += 5; while (Math.abs(HEURE.clockOf(S.time.now).hour - h) > 0.2); }, equipe = () => S.mission.units.filter((u) => u.faction === 'equipe' && u.life === 'actif');
  const va = (hommes, p) => { for (const u of hommes) { u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; u.order = null; } };
  const site = (id) => map.sites.find((s) => s.id === id), gardes = (id) => String(S.mission.memo[`gardes_${id}`] ?? '').split(',').filter(Boolean).map((n) => S.mission.units.find((u) => u.id === Number(n))).filter((u) => u?.life === 'actif');
  const boites = (kind) => S.mission.containers.filter((c) => c.kind === kind), reste = (c) => JSON.parse(S.mission.memo[`reste_${c.id}`] ?? '[]'), pleines = (kind) => boites(kind).filter((c) => !c.opened && !reste(c).length), ouvertes = (kind) => boites(kind).filter((c) => c.opened || reste(c).length), ordre = (u, order) => refus({ type: 'order', unitIds: [u.id], order });
  const debut = (graine, id, h, hommes = 2, dur = true) => {
    S = JEU.createNewGame(graine); heure(h); if (!S.unlocks.includes(id)) S.unlocks.push(id); S.player.supplies.push('grand_sac');
    while (S.men.length < 4) S.men.push({ ...structuredClone(S.men.find((m) => m.id !== TYPES.PLAYER_ID)), id: S.nextId++ });
    sim = JEU.createSim(S); sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: S.men.filter((m) => m.id !== TYPES.PLAYER_ID).slice(0, hommes).map((m) => m.id) }); joue(0.1); S.phone.nextIncidentAt = Infinity;
    if (dur) for (const u of equipe()) { u.hp = 1e5; u.weapon.ammo = 999; }
  };
  const relit = () => { const avant = V.DISQUE.encode(S), f = V.DISQUE.decode(avant).file; if (!f) return 'illisible'; S = f.state; sim = JEU.createSim(S); return ''; };
  const calme = (id) => { const g = gardes(id); S.mission.memo[`gardes_battus_${id}`] = g.length; for (const u of g) { u.life = 'mort'; u.hp = 0; } joue(0.2); };
  /** Chacun vide ce qu'il a de plus proche, jusqu'à `n` ouverts. */
  const vide = (kind, n, max, chaque = () => {}) => { const debut = S.time.now; let parti = S.mission.kind !== 'sortie'; while (S.time.now - debut < max && ouvertes(kind).length < n) {
    for (const u of equipe()) { if (u.order?.type === 'ramasser') continue; const pris = new Set(equipe().map((o) => o.order?.containerId)), c = pleines(kind).filter((x) => !pris.has(x.id)).sort((a, b) => loin(Q.cellCenter(a.cell), u.pos) - loin(Q.cellCenter(b.cell), u.pos))[0]; if (c) ordre(u, { type: 'ramasser', containerId: c.id }); }
    joue(1); chaque(); if (!S.mission || (parti && S.mission.kind === 'sortie')) break; parti ||= S.mission.kind !== 'sortie'; } return S.time.now - debut; };
  const argent = () => Math.round(S.mission.loot.money + S.player.cash + S.resources.money + (S.economy?.dirty ?? 0)), bilan = () => S.mission?.sortie.actions.at(-1), entre = (id, by = 'porte') => { const t = map.towers.find((x) => x.id === site(id).towerId); va(equipe(), by === 'cour' ? t.yard : t.door); joue(0.2); return refus({ type: 'take_floor', towerId: t.id, floor: 0, by }); };
  const sort = (id, by = 'porte') => { const t = map.towers.find((x) => x.id === site(id).towerId), plan = NAPPE.sheetLayout(t, 0); va(equipe(), by === 'cour' ? plan.back.at : plan.exit.at); return refus({ type: 'take_floor', towerId: t.id, floor: null, by }); };
  const force = (id) => { const t = map.towers.find((x) => x.id === site(id).towerId); (S.homes.towers ??= {})[t.id] = { brokenUntil: S.time.now + 1e4 }; };
  const cas = (nom, f) => { const mal = [], note = []; try { f(mal, note); } catch (e) { mal.push(e.stack.split('\n').slice(0, 3).join(' ')); } dit(!mal.length, nom, [...mal, ...(mal.length ? [] : note)].join(' ; ')); };

  // --- Le train
  const loinDuTrain = { x: -214, z: 60 }, quai = { x: -243.5, z: 113.5 }, devant = () => { va(equipe(), loinDuTrain); joue(3); };
  cas('train : rien en plein jour, rien sans le jalon', (mal) => { debut(51, 'train_fret', 13); devant(); if (boites('wagon').length || gardes('train_fret').length) mal.push('garni à 13 h'); debut(51, 'train_fret', 23); S.unlocks = S.unlocks.filter((x) => x !== 'train_fret'); devant(); if (boites('wagon').length) mal.push('garni sans le jalon'); });
  for (const camion of [false, true]) cas(`train ${camion ? 'avec' : 'sans'} camionnette : réussi`, (mal, note) => {
    debut(52, 'train_fret', 22.5); devant(); if (boites('wagon').length !== 3 || gardes('train_fret').length !== 5) mal.push(`${boites('wagon').length} wagons, ${gardes('train_fret').length} gardes`);
    if (camion) { const v = V.TRAFIC.spawnVehicle({ state: S, map, rng: { next: () => 0.5, int: (a) => a, range: (a) => a, chance: () => false, pick: (l) => l[0], shuffle: (l) => [...l] }, emit() {}, events: [], lastEvents: [], dt: 0.05 }, { model: 'voiture_b', pos: { x: -226, z: 120.6 }, heading: 1.41, role: 'equipe', mode: 'gare' }); if (!v) mal.push('pas de camionnette'); }
    calme('train_fret'); va(equipe(), quai); joue(1); const t = vide('wagon', 3, 200); if (S.mission.kind !== 'train_fret') mal.push(`action : ${S.mission.kind}, ${JSON.stringify(bilan())}`);
    note.push(`${t.toFixed(0)} s à 3`, `${argent()} $`, `${S.mission.loot.materials} matériaux`, `${S.mission.loot.items.length} armes`, `sac ${S.player.bag.map((g) => g.kind)}`);
    va(equipe(), loinDuTrain); joue(0.5); if (bilan()?.outcome !== 'victoire') mal.push(`fin : ${bilan()?.outcome}`); if (S.sites.train_fret.done !== 1 || S.sites.train_fret.availableAt < S.time.now + 2800) mal.push('ni compté ni fermé'); if (S.mission.memo.alarme_train !== undefined) mal.push('police prévenue sans témoin');
  });
  cas('train : un garde les voit, la police vient 120 s plus tard', (mal, note) => { debut(53, 'train_fret', 23); devant(); va(equipe(), quai); const ev = jusqua((l) => l.some((e) => e.type === 'alarm_started'), 40); if (!ev) return void mal.push('pas d\'alerte'); if (S.mission.kind !== 'train_fret') mal.push(S.mission.kind); for (let t = 0; t < 118; t++) { joue(1); S.police.heat = 0; S.police.level = 0; } const avant = S.police.level; joue(4); if (avant || S.police.level < 1) mal.push(`recherche ${avant} puis ${S.police.level}`); note.push(`${gardes('train_fret').length} gardes debout`); });
  cas('train : abandonné', (mal) => { debut(54, 'train_fret', 23); devant(); calme('train_fret'); va(equipe(), quai); joue(0.5); ordre(moi(), { type: 'ramasser', containerId: boites('wagon')[0].id }); joue(12); if (S.mission.kind !== 'train_fret') mal.push(S.mission.kind); va(equipe(), { x: -214, z: 20 }); joue(1); if (bilan()?.outcome !== 'repli' || S.sites.train_fret.done) mal.push(JSON.stringify(bilan())); });
  cas('train : raté, le personnage tombe', (mal) => { debut(55, 'train_fret', 23, 0); devant(); va(equipe(), quai); jusqua(() => S.mission?.kind === 'train_fret', 40); const u = moi(); u.hp = 1; u.life = 'a_terre'; u.hp = 0; joue(30); const a = S.mission?.sortie?.actions.at(-1); if (S.sites.train_fret.done || (S.mission && a?.outcome === 'victoire')) mal.push(JSON.stringify(a)); });
  cas('train : sauvegardé au milieu', (mal) => { debut(56, 'train_fret', 23); devant(); calme('train_fret'); va(equipe(), quai); joue(1); vide('wagon', 1, 90); const n = ouvertes('wagon').length, p = relit(); if (p) return void mal.push(p); if (S.mission.kind !== 'train_fret' || ouvertes('wagon').length !== n) mal.push('perdu en route'); vide('wagon', 3, 200); va(equipe(), loinDuTrain); joue(0.5); if (bilan()?.outcome !== 'victoire') mal.push(JSON.stringify(bilan())); });
  cas('train : l\'heure passe, tout se range', (mal) => { debut(57, 'train_fret', 3.5); devant(); if (boites('wagon').length !== 3) mal.push('pas garni'); heure(5); va(equipe(), { x: -214, z: 60 }); joue(3); if (boites('wagon').length || gardes('train_fret').length) mal.push(`${boites('wagon').length} wagons, ${gardes('train_fret').length} gardes à 5 h`); });

  // --- La banque
  const B = 'coffre_banque', porte = () => boites('coffre_fort').find((c) => c.cell.level !== undefined), ouvre = (qui, max = 130) => { va(equipe(), Q.cellCenter(LIEU.neighbours(S, map, porte().cell).find((c) => LIEU.isWalkable(S, map, LIEU.gridCell(S, map, c))))); joue(0.2); const non = ordre(qui, { type: 'ramasser', containerId: porte().id }), t = S.time.now; if (non) return non; return jusqua(() => porte()?.opened, max) ? S.time.now - t : `pas ouverte, ${porte()?.progress.toFixed(2)}`; };
  cas('banque : rien le jour', (mal) => { debut(61, B, 13); const non = entre(B); joue(1); if (non) mal.push(non); if (porte() || gardes(B).length) mal.push('garnie à 13 h'); });
  const reussit = (mal, note, milieu) => {
    debut(62, B, 23); force(B); const non = entre(B); if (non) return void mal.push(non); if (!porte() || gardes(B).length !== 4) mal.push(`porte ${!!porte()}, ${gardes(B).length} gardes`); if (S.homes.active) mal.push('cambriolage ordinaire en plus');
    calme(B); if (boites('casier_banque').length) mal.push('casiers avant la porte');
    const t = ouvre(moi(), milieu ? 40 : 130); if (milieu) { const p = relit(); if (p) return void mal.push(p); note.push(`porte à ${(porte().progress * 90).toFixed(0)} s`); const u = ouvre(moi()); if (typeof u !== 'number') mal.push(u); } else if (typeof t !== 'number') return void mal.push(String(t)); else note.push(`porte ${t.toFixed(0)} s`);
    const son = joue(0.3); if (S.mission.memo.alarme_banque === undefined) mal.push('pas de sonnerie'); if (boites('casier_banque').length !== 6) mal.push(`${boites('casier_banque').length} casiers`);
    const v = vide('casier_banque', 4, 80); note.push(`4 casiers en ${v.toFixed(0)} s`, `${argent()} $`, `sac ${S.player.bag.map((g) => g.kind)}`, `${S.mission.objectives.map((o) => `${o.id} ${o.progress}/${o.target}`)}`);
    if (sort(B)) mal.push('ne sort pas'); joue(0.5); if (bilan()?.outcome !== 'victoire') mal.push(`fin : ${JSON.stringify(bilan())}`); if (S.sites[B].done !== 1) mal.push('pas comptée'); joue(45); if (S.police.level < 3) mal.push(`police ${S.police.level}`); if (S.mission?.containers.some((c) => c.cell.level !== undefined && c.unitId === null)) mal.push('contenants oubliés');
  };
  cas('banque : réussie, la porte à deux, l\'alarme, la police niveau 3', (mal, note) => reussit(mal, note, false));
  cas('banque : sauvegardée au milieu de la porte', (mal, note) => reussit(mal, note, true));
  cas('banque : seul, la porte ne cède pas', (mal, note) => { debut(63, B, 23, 0); force(B); entre(B); calme(B); const r = ouvre(moi(), 100); if (typeof r === 'number') mal.push('ouverte seul'); note.push(String(r)); });
  cas('banque : les gardes les voient et se battent', (mal, note) => { debut(64, B, 23); force(B); entre(B); const t = map.towers.find((x) => x.id === site(B).towerId); va(equipe(), LIEU.freeSpot(S, map, gardes(B)[0].pos, gardes(B)[0].pos)); const vu = jusqua(() => gardes(B).some((g) => g.ai.mode === 'combat'), 10); if (!vu || S.mission.kind !== B) mal.push(`rien vu, ${S.mission.kind}`); joue(20); note.push(`${gardes(B).length} debout au bout de 20 s`, `blessés ${equipe().filter((u) => u.hp < 1e5).length}`); });
  cas('banque : ils sortent sans avoir fini, c\'est une fuite', (mal) => { debut(65, B, 23); force(B); entre(B); calme(B); const r = ouvre(moi(), 10); if (S.mission.kind !== B) mal.push(S.mission.kind); sort(B); joue(1); if (bilan()?.outcome !== 'repli' || S.sites[B].done) mal.push(JSON.stringify(bilan())); if (S.sites[B].availableAt < S.time.now + 8000) mal.push('pas fermée'); joue(1); entre(B); joue(0.5); if (porte() || gardes(B).length) mal.push('regarnie aussitôt'); });
  cas('banque : entrer puis ressortir ne coûte rien', (mal) => { debut(66, B, 23); force(B); entre(B); joue(0.5); if (S.mission.kind !== 'sortie') return void mal.push(`déjà ${S.mission.kind}`); sort(B); joue(1); if (gardes(B).length || S.mission.containers.some((c) => c.cell.level !== undefined)) mal.push('restes'); entre(B); if (gardes(B).length !== 4 || !porte()) mal.push('pas regarnie'); });
  cas('banque : raté, le personnage tombe', (mal) => { debut(67, B, 23, 0); force(B); entre(B); calme(B); ouvre(moi(), 5); const u = moi(); u.hp = 0; u.life = 'a_terre'; joue(30); if (S.sites[B].done) mal.push('comptée'); });

  // --- La vente
  const E = 'vente_encheres', invites = () => S.mission.units.filter((u) => u.faction === 'civil' && u.life === 'actif' && (u.pos.level ?? 0) >= Q.INSIDE).length;
  cas('vente : un visiteur passe, personne ne bouge', (mal, note) => { debut(71, E, 20.5, 0); moi().weapon.id = 'poings'; const non = entre(E); if (non) return void mal.push(non); joue(12); note.push(`${invites()} invités`, `${gardes(E).length} gardes`, `${boites('lot_encheres').length} lots`); if (gardes(E).length !== 6 || boites('lot_encheres').length !== 5) mal.push('pas garnie'); if (invites() < 10) mal.push('salle vide'); const lieu = map.towers.find((x) => x.id === site(E).towerId), places = NAPPE.sheetLayout(lieu, 0), sieges = (places.venue?.spots ?? []).filter((q) => q.use === 'client' || q.use === 'assis').length; if (sieges < 12 || !places.exit || !places.back) mal.push(`${sieges} places`); note.push(`${sieges} places`); if (S.mission.kind !== 'sortie' || gardes(E).some((g) => g.ai.mode === 'combat')) mal.push('attaqué sans raison'); });
  cas('vente : masqué et vite', (mal, note) => { debut(72, E, 20.5); S.player.masked = true; entre(E); const ev = jusqua((l) => l.some((e) => e.type === 'alarm_started'), 15); if (!ev) mal.push('cagoule ignorée'); const v = vide('lot_encheres', 3, 60); note.push(`3 lots en ${v.toFixed(0)} s`, `sac ${S.player.bag.map((g) => g.kind)}`, `${gardes(E).length} gardes debout`); if (S.player.bag.filter((g) => g.kind === 'oeuvre_rare').length !== 1) mal.push('pas une pièce rare exactement'); sort(E); joue(0.5); if (bilan()?.outcome !== 'victoire') mal.push(JSON.stringify(bilan())); joue(32); if (S.police.level < 2) mal.push(`police ${S.police.level}`); });
  // --- Le butin : rien ne se perd, rien ne se paie deux fois
  const dollars = () => S.player.cash + S.resources.money + S.finance.dirty, ramasse = (c) => { ordre(moi(), { type: 'ramasser', containerId: c.id }); return joue(16); };
  cas('butin : sac plein, le reste attend dans son lot, même après une sauvegarde', (mal, note) => {
    debut(91, E, 21, 0); S.player.supplies = S.player.supplies.filter((x) => x !== 'grand_sac' && x !== 'sac'); moi().weapon.id = 'poings'; entre(E, 'cour'); calme(E); vide('lot_encheres', 3, 90);
    if (S.player.bag[0]?.kind !== 'oeuvre_rare') mal.push('l\'œuvre rare n\'est pas au sac'); const lots = () => boites('lot_encheres').filter((c) => reste(c).length), n = lots().length; if (n !== 2) return void mal.push(`${n} lots laissés`);
    const ev = ramasse(lots()[0]); if (!ev.some((e) => e.type === 'order_failed' && e.reason === 'sac_plein') || lots().length !== n) mal.push('pas refusé, ou perdu'); const p = relit(); if (p || lots().length !== n) return void mal.push(`perdu à la sauvegarde ${p}`);
    S.player.bag.splice(0); S.player.supplies.push('grand_sac'); while (lots().length && !mal.length) { const k = lots().length; ramasse(lots()[0]); if (lots().length === k) mal.push('pas repris'); } note.push(`repris ${S.player.bag.map((g) => g.kind)}`);
  });
  cas('butin : tout part dans la camionnette, puis à la planque, une fois', (mal, note) => {
    debut(92, 'train_fret', 22.5); devant(); const v = V.TRAFIC.spawnVehicle({ state: S, map, rng: { next: () => 0.5, int: (x) => x, range: (x) => x, chance: () => false, pick: (l) => l[0], shuffle: (l) => [...l] }, emit() {}, events: [], lastEvents: [], dt: 0.05 }, { model: 'voiture_b', pos: { x: -226, z: 120.6 }, heading: 1.41, role: 'equipe', mode: 'gare' });
    calme('train_fret'); va(equipe(), quai); joue(1); vide('wagon', 3, 200); const soute = () => V.SOUTE.cargoOf(S.traffic.vehicles.find((x) => x.id === v.id)); if (S.player.bag.length || S.mission.loot.materials || soute().length < 3) mal.push(`sac ${S.player.bag.length}, coffre ${soute().length}`);
    const p = relit(); if (p) return void mal.push(p); const n = soute().length, avant = S.finance.goods.length, m = S.traffic.vehicles.find((x) => x.id === v.id), z = S.mission.exitZone; m.pos = { x: z.cx + z.w / 2, z: z.cz + z.d / 2 }; m.prevPos = { ...m.pos }; va(equipe(), { x: m.pos.x + 2.5, z: m.pos.z }); joue(1); const non = refus({ type: 'extract' }); if (non) return void mal.push(non); joue(0.2);
    if (S.finance.goods.length - avant !== n) mal.push(`${S.finance.goods.length - avant} rangés sur ${n}`); note.push(`${n} objets rangés`);
  });
  for (const [nom, fin] of [['il sort, le bilan dit vrai', 'sortie'], ['il rentre au milieu', 'extract'], ['il tombe', 'chute']]) cas(`argent versé une seule fois : ${nom}`, (mal, note) => {
    debut(93, B, 23); force(B); entre(B); calme(B); const r = ouvre(moi()); if (typeof r !== 'number') return void mal.push(r); joue(0.3); const avant = dollars(), stat = S.stats.argent_sale_gagne; let dit = 0; vide('casier_banque', 6, 80); dit = S.mission.memo.gain_coup; if (!(dit > 0)) mal.push('rien en attente');
    if (dollars() !== avant) mal.push('déjà versé'); if (fin === 'sortie') { sort(B); joue(1); if (Math.abs(bilan().money - dit) > 1) mal.push(`bilan ${bilan().money}`); joue(3); if (Math.abs(dollars() - avant - dit) > 1) mal.push(`reçu ${dollars() - avant}`); }
    if (fin === 'extract') { sort(B); va(equipe(), { x: S.mission.exitZone.cx + 1.5, z: S.mission.exitZone.cz + 1.5 }); refus({ type: 'extract' }); joue(0.5); }
    if (fin === 'chute') { for (const u of equipe()) { u.hp = 0; u.life = 'a_terre'; } joue(60); if (dollars() > avant + 1) mal.push(`gardé ${dollars() - avant}`); }
    if (Math.abs(S.stats.argent_sale_gagne - stat - dit) > 1) mal.push(`gagné ${S.stats.argent_sale_gagne - stat} au lieu de ${dit}`); note.push(`${Math.round(dit)} $`);
  });
  cas('vente : discret, par derrière', (mal, note) => { let bien = 0; const n = 6; for (let g = 0; g < n; g++) { debut(73 + g, E, 21, 0); moi().weapon.id = 'poings'; if (!libre(map.towers.find((x) => x.id === site(E).towerId).yard)) return void mal.push('derrière : place prise'); const non = entre(E, 'cour'); if (non) return void mal.push(non); let fouille = false; const v = vide('lot_encheres', 3, 60, () => { fouille ||= moi().action === 'fouille'; }), vu = S.mission.memo.alarme_vente !== undefined; if (!fouille) mal.push('le geste ne se voit pas'); sort(E, 'cour'); joue(0.5); if (bilan()?.outcome === 'victoire' && !vu) bien++; note.push(`${v.toFixed(0)} s ${vu ? 'vu' : 'pas vu'}`); } note.push(`${bien} sur ${n} sans alerte`); if (bien < n / 2) mal.push(note.join(', ')); });
  cas('vente : traîner dans la réserve se paie', (mal) => { debut(79, E, 21, 0); entre(E, 'cour'); if (!jusqua(() => S.mission.memo.alarme_vente !== undefined, 60)) mal.push('une minute dans la réserve sans être vu'); });
  cas('vente : derrière, fermé hors du coup', (mal) => { debut(80, E, 13, 0); if (!entre(E, 'cour')) mal.push('ouvert à 13 h'); debut(80, E, 21, 0); S.unlocks = S.unlocks.filter((x) => x !== E); if (!entre(E, 'cour')) mal.push('ouvert sans le jalon'); });
  cas('vente : abandonnée, puis sauvegardée au milieu', (mal) => { debut(81, E, 21, 0); entre(E, 'cour'); vide('lot_encheres', 1, 30); if (S.mission.kind !== E) mal.push(S.mission.kind); sort(E); joue(0.5); if (bilan()?.outcome !== 'repli') mal.push(JSON.stringify(bilan())); debut(82, E, 21, 0); moi().weapon.id = 'poings'; entre(E, 'cour'); vide('lot_encheres', 2, 30); const p = relit(); if (p) return void mal.push(p); if (ouvertes('lot_encheres').length < 2) mal.push('lots perdus'); vide('lot_encheres', 3, 40); sort(E, 'cour'); joue(0.5); if (bilan()?.outcome !== 'victoire') mal.push(JSON.stringify(bilan())); });
});

await partie('taxi', () => {
  partieNeuve();
  const portes = map.entrances.filter((e) => e.kind === 'principale'), depart = moi().pos, but = portes.map((e) => ({ e, d: loin(e.pos, depart) })).filter((x) => x.d > 250 && x.d < 600).sort((a, b) => a.d - b.d)[0].e, to = { type: 'batiment', buildingId: but.buildingId, entranceId: null };
  S.player.cash = 500;
  const non = refus({ type: 'call_taxi' });
  if (!dit(!non, 'un taxi s\'appelle', non ?? '')) return;
  const ev = jusqua((l) => l.some((e) => e.type === 'taxi_changed' && e.stage === 'attend'), 90);
  if (!dit(!!ev, 'il arrive en 90 s au plus', ev ? `${(S.time.now - S.nav.taxi.startedAt).toFixed(0)} s` : '')) return;
  const taxi = () => S.traffic.vehicles.find((v) => v.id === S.nav.taxi?.vehicleId);
  dit(loin(taxi().pos, moi().pos) < 30, 'il se gare près du joueur', `${loin(taxi().pos, moi().pos).toFixed(0)} m`);
  // Au pied de sa portière : le trottoir libre le plus proche.
  const { x, z } = taxi().pos; let place = null;
  for (let r = 2; r < 7 && !place; r += 0.5) for (let a = 0; a < 16 && !place; a++) { const p = { x: x + Math.cos(a * Math.PI / 8) * r, z: z + Math.sin(a * Math.PI / 8) * r }; if (LIEU.isWalkable(S, map, Q.toCell(p))) place = p; }
  pose(place);
  dit(refus({ type: 'take_taxi', to }) !== null, 'lieu jamais vu : refusé');
  S.nav.places.push(but.buildingId);
  Object.assign(S.police, { heat: 60, level: 2 });
  dit(refus({ type: 'take_taxi', to }) !== null, 'recherché : refusé');
  Object.assign(S.police, { heat: 0, level: 0 });
  if (!S.nav.taxi) return void dit(false, 'il attend toujours après un refus');
  const bourse = () => S.player.cash + S.resources.money, argent = bourse(), monte = refus({ type: 'take_taxi', to });
  if (!dit(!monte, 'il monte', monte ?? '')) return;
  joue(3);
  const prix = S.nav.taxi?.price ?? 0;
  dit(prix >= 20 && prix <= 80 && argent - bourse() === prix, 'il paie de 20 à 80 $', `${prix} $`);
  dit(moi().vehicleId === taxi()?.id && taxi().seats[0] !== moi().id, 'assis derrière, pas au volant');
  const passe = refus({ type: 'skip_ride' }), debut = S.time.now, fin = jusqua((l) => l.some((e) => e.type === 'taxi_changed' && e.stage === 'arrive'), 240);
  dit(!passe && !!fin, 'passer le trajet mène à destination', passe ?? `${(S.time.now - debut).toFixed(0)} s de jeu`);
  joue(2);
  dit(moi().vehicleId === null && loin(moi().pos, but.pos) < 45, 'il descend près de l\'adresse', `${loin(moi().pos, but.pos).toFixed(0)} m`);
  dit(!S.nav.taxi, 'la course est finie');
});

await partie('saluer', () => {
  partieNeuve();
  // De jour, sur une place où il y a du monde.
  S.time.now += (24 - 21 + 14) * 60;
  const rue = entre(map.streets.rue_acacias.captureZone); let cible = null;
  // Rien d'autre à faire à cet endroit : « Saluer » ne vient qu'en dernier.
  const seul = (q) => { const u = moi(), avant = u.pos; u.pos = q; const l = interactionsOf(S); u.pos = avant; return l.every((o) => o.command.type === 'greet'); };
  for (const p of [moi().pos, rue, ...map.walkSpots.slice(0, 120).map((s) => s.pos)]) {
    pose(p); joue(8);
    cible = S.crowd.walkers.map((w) => ({ w, d: loin(w.pos, moi().pos) })).sort((a, b) => a.d - b.d).find(({ w }) => { const q = { x: w.pos.x + 1.5, z: w.pos.z }; return w.personId && LIEU.isWalkable(S, map, Q.toCell(q)) && seul(q); })?.w ?? null;
    if (cible) break;
  }
  if (!dit(!!cible, 'un habitant dans la rue, sans porte ni voiture à côté')) return;
  const u = moi(); u.pos = { x: cible.pos.x + 1.5, z: cible.pos.z }; u.prevPos = { ...u.pos };
  const offres = interactionsOf(S), salut = offres.find((o) => o.command.type === 'greet');
  dit(!!salut, 'la touche E propose de saluer', offres.map((o) => o.label).join(', ') || 'rien');
  dit(offres.filter((o) => !o.aside)[0]?.command.type !== 'demand', 'elle ne menace jamais d\'elle-même');
  const commande = { type: 'greet', target: { walkerId: cible.id } };
  sim.dispatch(commande);
  const ev = joue(0.1), vu = ev.find((e) => e.type === 'greeted'), non = ev.find((e) => e.type === 'command_rejected')?.reason;
  if (!dit(!!vu, 'il répond', non ?? '')) return;
  const encore = refus({ type: 'greet', target: { unitId: vu.unitId } });
  dit(encore === 'deja_fait', 'une fois par jour et par personne', encore ?? 'accepté');
  dit(S.police.heat === 0 && GENS.personOfUnit(S, vu.unitId) !== null, 'sans rien inquiéter');
});

await partie('comptes', () => {
  const apparts = LOGIS.flatsOf(map).filter((h) => !map.properties.some((p) => p.homeId === h.id)), boutiques = map.towers.filter((t) => t.venue && NAPPE.sheetLayout(t, 0).venue).reduce((n, t) => n + NAPPE.sheetLayout(t, 0).venue.shops.length, 0);
  const compte = (nom, n, but) => dit(n >= but, `${nom} : ${but}`, String(n));
  compte('rues à prendre', map.streetIds.length, 27);
  compte('maisons et boutiques à cambrioler', map.homes.length + boutiques + HOMES.houses.length, 100);
  compte('appartements', apparts.length, 60);
  compte('biens', map.properties.length, 40);
  compte('commerces', map.shops.length, 19);
  compte('receleurs', map.services.filter((s) => s.kind === 'receleur').length, 6);
  compte('gros coups, épicerie comprise', map.sites.length + 1, 6);
  dit(TYPES.FENCE_IDS.every((id) => FINANCE.fences[id] && map.services.some((s) => s.fenceId === id)), 'chaque receleur a sa porte');
  dit(TYPES.MILESTONE_IDS.every((id) => !MILESTONES[id].soon), 'plus aucun jalon en attente', TYPES.MILESTONE_IDS.filter((id) => MILESTONES[id].soon).join(', '));
  compte('habitants', GENS.everyone(JEU.createNewGame(1)).length, 900);
  dit(!!DATA_NAV.taxi, 'taxi réglé');
});

oublie(file);
console.log(fautes ? `${fautes} ECHEC(S)` : 'TOUT PASSE');
process.exit(fautes ? 1 : 0);
