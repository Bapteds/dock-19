#!/usr/bin/env node
/**
 * La vie, vague 6 : gangs et rues à prendre, relais, alertes joignables, taxi, « Saluer », maisons neuves, puis les comptes. Joué sans écran.
 *
 *   node tools/check-vie.mjs --quartier=terrasses   la première tranche : ce quartier, 6 maisons des Lilas, le taxi, « Saluer »
 *   node tools/check-vie.mjs                        tout : les 27 rues, 100 lieux, 60 appartements, 40 biens, 19 commerces, 6 receleurs, 6 coups
 *   --figer      réécrit la référence des 535 habitants (`refs/habitants.json`). Seulement si un changement d'identité est voulu
 *   --groupe=identites,donnees,ouverture,attaques,tenues,chef,garnison,renfort,postes,maisons,taxi,saluer,comptes   seulement ceux-là
 *
 * Contrat : docs/grande-carte/ETAT-VIE.md. ECHEC : le contrat n'est pas tenu. `check-stability` garde les 400 d'origine quand la ville change ; ici, les 535 tels quels.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { ROOT, charge, oublie } from './check-ville.mjs';

const opt = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const [k, ...v] = a.slice(2).split('='); return [k, v.join('=') || true]; }));
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`), GROUPES = ['identites', 'donnees', 'ouverture', 'attaques', 'tenues', 'chef', 'garnison', 'renfort', 'postes', 'maisons', 'taxi', 'saluer', 'comptes'];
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
    export * as NAV from ${src('nav/index.ts')}; export * as DISQUE from ${JSON.stringify(`${ROOT}src/save/migrations.ts`)}; export { rosterOf } from ${src('npc/people/roster.ts')}; export { onRoadway } from ${src('traffic/common.ts')}; export * as TRAFIC from ${src('traffic/index.ts')}; export { scheduleAttack } from ${src('world/missions.ts')}; export { spawnEnemy } from ${src('world/spawn.ts')}; export { interactionsOf } from ${src('player/interactions.ts')};
    export { STREETS, GANGS, DISTRICTS, ENEMIES, MILESTONES, MISSIONS, HOMES, SHOPS, FINANCE, NAV as DATA_NAV } from ${JSON.stringify(`${ROOT}src/data/index.ts`)};`,
});
const { JEU, TYPES, Q, GENS, LIEU, REMISE, NAPPE, LOGIS, NAV, rosterOf, scheduleAttack, interactionsOf, STREETS, GANGS, DISTRICTS, ENEMIES, MILESTONES, MISSIONS, HOMES, FINANCE, DATA_NAV, MONDE: W } = V, map = W.getMap();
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
