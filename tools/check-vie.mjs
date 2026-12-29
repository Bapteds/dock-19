#!/usr/bin/env node
/**
 * La vie, vague 6 : gangs et rues à prendre, relais, alertes joignables, taxi, « Saluer », maisons neuves, puis les comptes. Joué sans écran.
 *
 *   node tools/check-vie.mjs --quartier=terrasses   la première tranche : ce quartier, 6 maisons des Lilas, le taxi, « Saluer »
 *   node tools/check-vie.mjs                        tout : les 27 rues, 100 lieux, 60 appartements, 40 biens, 19 commerces, 6 receleurs, 6 coups
 *   --figer      réécrit la référence des 535 habitants (`refs/habitants.json`). Seulement si un changement d'identité est voulu
 *   --groupe=identites,donnees,ouverture,attaques,tenues,chef,maisons,taxi,saluer,comptes   seulement ceux-là
 *
 * Contrat : docs/grande-carte/ETAT-VIE.md. ECHEC : le contrat n'est pas tenu. `check-stability` garde les 400 d'origine quand la ville change ; ici, les 535 tels quels.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { ROOT, charge, oublie } from './check-ville.mjs';

const opt = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const [k, ...v] = a.slice(2).split('='); return [k, v.join('=') || true]; }));
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`), GROUPES = ['identites', 'donnees', 'ouverture', 'attaques', 'tenues', 'chef', 'maisons', 'taxi', 'saluer', 'comptes'];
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
    export * as NAV from ${src('nav/index.ts')}; export * as DISQUE from ${JSON.stringify(`${ROOT}src/save/migrations.ts`)}; export { rosterOf } from ${src('npc/people/roster.ts')}; export { scheduleAttack } from ${src('world/missions.ts')}; export { spawnEnemy } from ${src('world/spawn.ts')}; export { interactionsOf } from ${src('player/interactions.ts')};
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
