// Un robot qui joue comme un patron pressé de monter : node joueur.mjs <graine> <jours> <dossier>. Lancé par `tools/robots.mjs`.
// Il ne passe que par `dispatch`, après le même contrôle que l'écran. Rien n'est débloqué, soigné ni donné. Son hasard est à part (`rnd`), jamais celui du jeu.
import fs from 'node:fs';
import { C, Crash, DAY, Out, Run } from './partie.mjs';
const { Combat, Con, Data, Eco, Just, Phone, Player, Prop, Q, T, World } = C;

const seed = +process.argv[2], days = +(process.argv[3] ?? 20), dir = process.argv[4], only = process.env.ROBOT_SEUL?.split(',');
const R = new Run(seed, dir); R.resume(); const map = R.sim.map;
const S = () => R.s, now = () => S().time.now, rnd = () => R.rnd(), chance = (p) => rnd() < p, pick = (a) => (a.length ? a[Math.floor(rnd() * a.length)] : undefined);
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), me = () => Player.playerUnit(S()), ok = (c) => R.cmd(c) === null, near = (list, at, p) => [...list].sort((a, b) => dist(at(a), p) - dist(at(b), p));
const inCity = () => S().phase === 'mission' && !!S().mission && !!me(), home = () => Q.rectCenter(S().mission.exitZone), NUIT = (h, [a, b]) => (a < b ? h >= a && h < b : h >= a || h < b);
let deep = 0, outing = false;

// --- Ce que chaque activité rapporte -------------------------------------------------------------
// Tout le temps et tout l'argent vont à l'activité en cours, trajet, blessure et retour compris, jusqu'à la suivante. Un objet volé compte pour `REVENTE` de sa valeur au moment où il est pris.
const REVENTE = 0.55, ACTIF = new Set(['coup', 'contrat', 'perte', 'saisie', 'part', 'mission', 'vente']);
let label = 'planque', since = now();
const cell = (k) => (R.part[k] ??= { s: 0, gain: 0, objets: 0, n: 0, passif: 0 });
function mark(k) { cell(label).s += now() - since; since = now(); label = k; cell(k).n++; R.doing = k; }
R.hooks.push((ev) => {
  const sold = ev.some((e) => e.type === 'goods_sold'), team = ev.some((e) => e.type === 'team_done');
  for (const e of ev) {
    if (e.type === 'good_taken') cell(label).objets += e.good.value * REVENTE;
    const delta = e.type === 'dirty_changed' ? e.delta : e.type === 'resources_changed' ? e.delta.money : 0;
    if (!delta) continue;
    if (ACTIF.has(e.cause) && !(e.cause === 'vente' && sold)) cell(team && e.cause !== 'perte' ? 'equipes' : label).gain += delta;
    else if (delta > 0 && ['recolte', 'loyer', 'jalon'].includes(e.cause)) cell(e.cause).passif += delta;
  }
});

// --- Pas à pas -----------------------------------------------------------------------------------
function step() {
  if (S().time.paused) R.cmd({ type: 'set_paused', paused: false });
  R.tick();
  if (outing && (S().phase !== 'mission' || S().player.status.kind !== 'libre' || S().mission?.sortie?.civic)) throw new Out(S().phase);
  if (outing && deep === 0 && S().time.tick % 10 === 0) { deep++; try { reflex(); } finally { deep--; } }
}
const run = (secs) => { const t = now(); let g = secs * 20 + 50; while (now() - t < secs && g-- > 0) step(); };
const until = (f, secs) => { const t = now(); let g = secs * 20 + 50; while (now() - t < secs && g-- > 0) { if (f()) return true; step(); } return !!f(); };
const offers = () => { try { return Player.interactionsOf(S()); } catch (e) { R.flag('exception/interactions/' + e.message, { stack: e.stack.split('\n').slice(0, 6) }); return []; } };
const doOffer = (re, secs = 2) => { const o = offers().find((x) => re.test(x.id) && x.reason === null); if (!o || !ok(o.command)) return null; R.count('E/' + o.id.split(':')[0]); run(secs); return o; };
const order = (what, ids = [me()?.id]) => ids[0] != null && ok({ type: 'order', unitIds: ids, order: what });
const team = () => (S().mission?.units ?? []).filter((u) => u.faction === 'equipe' && Q.isActive(u));
const mates = () => team().filter((u) => u.manId !== T.PLAYER_ID);
const squad = (id) => R.cmd({ type: 'squad_order', order: id, at: null, targetId: null });
const foes = (r) => { const m = me(); return m ? S().mission.units.filter((u) => Q.isActive(u) && (u.faction === 'gang' || u.faction === 'police') && dist(u.pos, m.pos) < r && (u.pos.level ?? 0) === (m.pos.level ?? 0)) : []; };

// --- Réflexes : téléphone, combat, soins ---------------------------------------------------------
function reflex() {
  const m = me(); if (!m) return;
  phoneIn();
  if (m.life !== 'actif') return;
  const f = foes(26).filter((u) => u.ai?.mode === 'combat' && World.lineOfSight(S(), map, m.pos, u.pos));
  if (f.length && m.vehicleId === null) fight(f[0].faction);
}
const allies = () => 1 + mates().filter((u) => dist(u.pos, me().pos) < 30).length;
function fight(faction) {
  const t = now(); R.count('combat/' + faction);
  // La police : partir. Se battre seulement si elle bloque et qu'on est plusieurs.
  if (faction === 'police' && !(allies() >= 3 && foes(20).length <= 2)) { flee(); return; }
  if (allies() === 1 && foes(26).length > 3) { flee(); return; }
  squad('attaquer');
  let last = null, cover = -99;
  while (now() - t < 110) {
    const m = me(); if (!m || m.life !== 'actif') break;
    const h = foes(30).filter((u) => u.ai?.mode === 'combat' || S().mission.kind !== 'sortie'); if (!h.length) break;
    if (m.hp < m.stats.maxHp * 0.3) { squad('repli'); flee(); break; }
    const seen = near(h.filter((u) => World.lineOfSight(S(), map, m.pos, u.pos)), (u) => u.pos, m.pos), x = seen[0] ?? near(h, (u) => u.pos, m.pos)[0];
    if (m.weapon.ammo === 0) R.cmd({ type: 'player_reload' });
    // Il s'abrite quand il est touché, et tire de là.
    if (m.hp < m.stats.maxHp * 0.75 && now() - cover > 12) { cover = now(); const c = World.findCover(S(), map, m.pos, h.map((u) => u.pos), 9)[0]; if (c && order({ type: 'couvrir', to: Q.cellCenter(c) })) { R.count('abri'); run(1.5); continue; } }
    if (last !== x.id || !me().order) { last = x.id; order({ type: 'tirer', targetId: x.id }); }
    run(0.7);
  }
  if (inCity()) { squad('suivre'); heal(); }
}
function flee() {
  R.count('fuite'); squad('suivre');
  const m = me(), cars = near(S().traffic.vehicles.filter((v) => v.role === 'equipe' && v.hp > 40 && Math.abs(v.speed) < 1), (v) => v.pos, m.pos);
  if (m.vehicleId === null && cars[0] && dist(cars[0].pos, m.pos) < 25 && order({ type: 'monter', vehicle: cars[0].id })) until(() => me()?.vehicleId != null || me()?.life !== 'actif', 8);
  if (me()?.vehicleId != null) order({ type: 'conduire', to: home() });
  goTo(home(), { t: 90, r: 2.5, flee: true });
  if (S().police.level === 0 || foes(30).length === 0) doOffer(/^rentrer$/);
}
function heal() {
  for (const u of S().mission.units.filter((x) => x.faction === 'equipe' && x.life === 'a_terre' && !x.stabilized && me()?.life === 'actif' && x.id !== me().id && dist(x.pos, me().pos) < 35)) {
    if (!order({ type: 'soigner', targetId: u.id })) continue;
    R.count('soigne'); until(() => { const x = Q.unitById(S(), u.id); return !x || x.life !== 'a_terre' || x.stabilized; }, 25);
    if (me() && order({ type: 'porter', targetId: u.id })) { until(() => me()?.carrying === u.id, 10); R.count('porte_blesse'); if (goTo(home(), { t: 150, r: 2 })) { doOffer(/^rentrer$/); } else order({ type: 'deposer' }); run(1); }
  }
}

// --- Déplacements --------------------------------------------------------------------------------
/** Va là, en voiture si c'est loin. Vrai s'il y est. */
function goTo(to, { t = 120, r = 1.4, foot = false, flee: away = false } = {}) {
  const start = now(); let last = -99, fails = 0;
  const go = () => { if (away) deep++; try { step(); } finally { if (away) deep--; } };
  if (!foot && !away && me() && dist(me().pos, to) > 90 && !(me().pos.level > 0)) rideTo(to);
  while (now() - start < t) {
    const m = me(); if (!m) return false;
    if (m.life !== 'actif') { go(); continue; }
    if (m.vehicleId !== null) { if (away && m.order?.type === 'conduire' && dist(m.pos, to) > 6) { go(); continue; } order({ type: 'descendre' }); run(1.5); if (me()?.vehicleId != null && ++fails > 5) return false; continue; }
    if (dist(m.pos, to) <= r) return true;
    if (now() - last > 4 && (m.order?.type !== 'aller' || now() - last > 15)) { last = now(); if (!order({ type: 'aller', to: { ...to }, run: true }) && ++fails > 3) { R.count('chemin_refuse'); return false; } }
    go();
    if (me() && !me().order && !me().path.length && now() - last > 1) { if (dist(me().pos, to) <= r + 1.2) return true; if (++fails > 4) return false; last = -99; }
  }
  R.count('trajet_trop_long'); return false;
}
/** Prend la voiture la plus proche, la sienne d'abord, attend ses hommes, y va, descend. */
function rideTo(to) {
  const m = me(); let v = m.vehicleId;
  if (v === null) {
    const own = S().traffic.vehicles.filter((x) => x.role === 'equipe' && x.hp > 60 && Math.abs(x.speed) < 1 && dist(x.pos, m.pos) < 90).map((x) => ({ ref: x.id, pos: x.pos, d: dist(x.pos, m.pos) - 40 }));
    const other = S().traffic.vehicles.filter((x) => ['gare', 'arrete', 'abandonne'].includes(x.mode) && x.role === 'ambiant' && x.seats.every((q) => q === null) && x.hp > 60 && dist(x.pos, m.pos) < 70).map((x) => ({ ref: x.id, pos: x.pos, d: dist(x.pos, m.pos) }));
    const parked = map.objects.filter((o) => Data.VEHICLES[o.asset] && !S().traffic.takenObjects.includes(o.id) && dist(Q.rectCenter(o.rect), m.pos) < 70).map((o) => ({ ref: o.id, pos: Q.rectCenter(o.rect), d: dist(Q.rectCenter(o.rect), m.pos) + 5 }));
    for (const c of [...own, ...other, ...parked].sort((a, b) => a.d - b.d).slice(0, 3)) {
      if (!order({ type: 'monter', vehicle: c.ref })) continue;
      if (until(() => me()?.vehicleId != null || me()?.order?.type !== 'monter', 35) && me()?.vehicleId != null) break;
    }
    v = me()?.vehicleId ?? null; if (v === null) { R.count('voiture_ratee'); return false; }
    R.count('voiture_prise'); until(() => mates().every((u) => u.vehicleId !== null || dist(u.pos, me().pos) > 40), 8);
  }
  const from = { ...me().pos }, t = now(); let stuck = 0;
  for (let i = 0; i < 4 && me()?.vehicleId === v && dist(me().pos, to) > 12; i++) {
    if (!order({ type: 'conduire', to: { ...to } })) break; run(0.2);
    until(() => me()?.vehicleId !== v || me().order?.type !== 'conduire' || dist(me().pos, to) < 6, 240); if (me()?.order?.type === 'conduire') { stuck++; break; }
  }
  const good = me() && dist(me().pos, to) < 40; R.count(good ? 'conduite_reussie' : 'conduite_inachevee');
  fs.appendFileSync(dir + '/conduites.jsonl', JSON.stringify({ ...R.where(), s: Math.round(now() - t), m: Math.round(dist(from, to)), reste: me() ? Math.round(dist(me().pos, to)) : null, bloque: stuck, from, to, hp: Q.vehicleById(S(), v)?.hp }) + '\n');
  if (me()?.vehicleId != null) { order({ type: 'descendre' }); until(() => me()?.vehicleId == null, 8); }
  return good;
}

// --- Téléphone -----------------------------------------------------------------------------------
function phoneIn() {
  const c = S().phone.call;
  if (!c) { if (chance(0.1)) reply(); return; }
  if (deep > 2) return;
  if (c.direction === 'entrant' && c.stage === 'sonne' && ok({ type: 'phone_answer', accept: true })) { R.count('appel_repondu'); run(0.2); }
  deep++; try {
    for (let i = 0; i < 6 && S().phone.call?.stage === 'parle' && S().phone.call.choices.length; i++) { if (!ok({ type: 'phone_choice', choiceId: pick(S().phone.call.choices).id })) break; run(0.3); until(() => !S().phone.call || S().phone.call.stage === 'parle', 6); }
    if (S().phone.call?.stage === 'parle') { R.cmd({ type: 'phone_hang_up' }); run(0.2); }
  } finally { deep--; }
}
function reply() { for (const id in S().phone.messages) { const m = S().phone.messages[id].at(-1); if (m?.replies?.length && !m.replied && ok({ type: 'phone_reply', contactId: id, messageId: m.id, replyId: pick(m.replies).id })) { R.count('message_repondu'); return; } } }

// --- Activités -----------------------------------------------------------------------------------
const boxes = (kinds, r = 25, max = 8) => {
  let n = 0; const done = new Set();
  while (n < max) {
    const m = me(); if (!m || m.life !== 'actif') break;
    const list = near(S().mission.containers.filter((c) => !c.opened && !done.has(c.id) && (!kinds || kinds.includes(c.kind)) && (c.cell.level ?? 0) === (m.pos.level ?? 0)), (c) => Q.cellCenter(c.cell), m.pos).filter((c) => dist(Q.cellCenter(c.cell), m.pos) < r);
    if (!list.length) break;
    // Chacun la sienne.
    const free = team().filter((u) => u.order?.type !== 'ramasser' && dist(u.pos, m.pos) < r); let sent = false;
    for (const u of free) { const c = near(list.filter((x) => !done.has(x.id)), (x) => Q.cellCenter(x.cell), u.pos)[0]; if (c && order({ type: 'ramasser', containerId: c.id }, [u.id])) { done.add(c.id); n++; sent = true; } }
    if (!sent && free.length === team().length) break;
    until(() => !team().every((u) => u.order?.type === 'ramasser'), 100); run(0.3);
  }
  until(() => !team().some((u) => u.order?.type === 'ramasser'), 100); return n;
};
const tried = {}; // dernier échec par rue ou par coup
const waitsFor = (k) => tried[k] && now() < tried[k].until;
const missed = (k) => { const n = (tried[k]?.n ?? 0) + 1; tried[k] = { n, until: now() + DAY * Math.min(3, 0.4 * 2 ** (n - 1)) }; };

/** Nombre d'hommes solides autour de lui. */
const strength = () => 1 + mates().filter((u) => u.hp > u.stats.maxHp * 0.6).length;
const need = (id) => { const d = Data.STREETS[id].difficulty; return d <= 1 ? 3 : d <= 3 ? 4 : d <= 6 ? 5 : 6; };
const targets = () => map.streetIds.filter((i) => S().streets[i].owner !== 'joueur' && S().unlocks.includes(i) && !waitsFor(i)).sort((a, b) => Data.STREETS[a].difficulty - Data.STREETS[b].difficulty);
const menLeft = () => S().men.filter((m) => Eco.isManAvailable(S(), m.id) && !S().mission?.units.some((u) => u.manId === m.id));

const A = {
  defendre: {
    ready: () => map.streetIds.some((i) => S().streets[i].attack && S().streets[i].attack.at - now() < 200),
    go() {
      const id = map.streetIds.filter((i) => S().streets[i].attack).sort((a, b) => S().streets[a].attack.at - S().streets[b].attack.at)[0], z = Q.rectCenter(map.streets[id].captureZone);
      const left = S().streets[id].attack.at - now(), d = dist(me().pos, z), here = goTo(z, { t: 240, r: 5 });
      fs.appendFileSync(dir + '/attaques.jsonl', JSON.stringify({ ...R.where(), id, reste: Math.round(left), metres: Math.round(d), arrive: here, encore: S().streets[id].attack ? Math.round(S().streets[id].attack.at - now()) : null, tenue: S().streets[id].owner === 'joueur' }) + '\n');
      if (!here) { R.count('defense_pas_rejointe'); return; }
      doOffer(/^rue:/); const n = S().stats.rues_defendues;
      until(() => (!S().streets[id].attack && S().mission.kind === 'sortie') || S().streets[id].owner !== 'joueur', 260);
      R.count(S().streets[id].owner !== 'joueur' ? 'defense_perdue' : S().stats.rues_defendues > n ? 'defense_gagnee' : 'defense_sans_suite');
    },
  },
  prendre: {
    ready: () => { const id = targets()[0]; return id && strength() + menLeft().length >= need(id); },
    go() {
      const id = targets()[0]; if (strength() < need(id)) { reinforce(); if (strength() < need(id)) { missed(id); return; } }
      const z = map.streets[id].captureZone, c = Q.rectCenter(z), n = strength(), far = dist(me().pos, c);
      // Il s'arrête avant la rue, regroupe ses hommes, puis entre.
      if (!goTo(c, { t: 300, r: Math.max(6, Math.hypot(z.w, z.d) / 2 + 6) })) { if (far > 40 && !S().mission.units.some((u) => u.ai?.mode === 'combat')) { missed(id); R.count('rue_pas_atteinte'); return; } }
      until(() => mates().every((u) => dist(u.pos, me().pos) < 14), 12); const t = now(); goTo(c, { t: 40, r: 3, foot: true });
      until(() => S().streets[id].owner === 'joueur' || strength() < 2 || (now() - t > 25 && S().mission.kind === 'sortie'), 180);
      const won = S().streets[id].owner === 'joueur'; R.count(won ? 'rue_prise' : 'rue_manquee');
      fs.appendFileSync(dir + '/rues.jsonl', JSON.stringify({ ...R.where(), id, hommes: n, gagne: won, s: Math.round(now() - t), debout: strength() }) + '\n');
      if (won) { heal(); boxes(null, 30); } else missed(id);
    },
  },
  epicerie: {
    ready: () => S().heist.availableAt <= now() && !waitsFor('epicerie'),
    go() { const n = S().stats.braquages_reussis; if (!goTo(Q.cellCenter(map.heist.doors[0]), { t: 260 })) return missed('epicerie'); goTo(Q.cellCenter(map.heist.registerCell), { t: 12, r: 2.2, foot: true }); boxes(['caisse_enregistreuse', 'coffre_fort'], 14); leave(); until(() => S().mission.kind === 'sortie', 60); if (S().stats.braquages_reussis === n) { missed('epicerie'); R.count('epicerie_ratee'); } else R.count('epicerie_reussie'); },
  },
  cambrioler: {
    ready: () => true,
    go() {
      const list = [...map.homes, ...World.housesOf(map)].filter((h) => (S().homes.list[h.id]?.restUntil ?? 0) < now() && !waitsFor(h.id)), h = pick(near(list, (x) => x.doorOutside, me().pos).slice(0, 5)); if (!h) return;
      const n = S().stats.cambriolages; if (!burgle(h)) missed(h.id); R.count(S().stats.cambriolages > n ? 'cambriolage_reussi' : 'cambriolage_rate');
    },
  },
  vendre: { ready: () => bagFull(), go() { sell(); } },
  racket: {
    ready: () => S().unlocks.includes('racket') && map.shops.some((x) => canRacket(x)),
    go() { const x = near(map.shops.filter(canRacket), (q) => q.door, me().pos)[0]; if (!goTo(x.door, { t: 260 })) return missed(x.id); R.count('racket'); const o = doOffer(/^collecte:/) || doOffer(new RegExp(`^commerce:${x.id}:protection`)) || doOffer(/^commerce:/); if (!o) missed(x.id); until(() => S().mission.kind === 'sortie', 90); doOffer(/^collecte:/); tried[x.id] ??= { n: 0, until: 0 }; tried[x.id].until = now() + DAY; },
  },
  livraison: {
    ready: () => S().unlocks.includes('livraison') && S().jobs.deliveryAt <= now() && !waitsFor('livraison') && World.placesOf(S()).some((p) => p.kind === 'livraison'),
    go() {
      const p = near(World.placesOf(S()).filter((q) => q.kind === 'livraison'), (q) => q.pos, me().pos)[0], n = S().stats.livraisons; missed('livraison');
      if (!goTo(p.pos, { t: 260, r: 2 }) || !doOffer(/^livraison/, 0.5)) return R.count('livraison_refusee');
      const { vehicleId: v, dropoff } = S().mission.sortie; order({ type: 'monter', vehicle: v }); until(() => me()?.vehicleId === v, 25); if (me()?.vehicleId !== v) return R.count('livraison_camion_rate');
      for (let i = 0; i < 5 && S().mission.kind === 'livraison'; i++) { order({ type: 'conduire', to: Q.rectCenter(dropoff) }); run(0.3); until(() => me()?.order?.type !== 'conduire' || S().mission.kind !== 'livraison', 240); }
      run(2); if (S().stats.livraisons > n) { R.count('livraison_reussie'); tried.livraison = null; } else R.count('livraison_ratee');
    },
  },
  contrat: { ready: () => S().contracts.list.some((c) => c.status === 'accepte') && !waitsFor('contrat'), go() { contract(); } },
  voiture: {
    ready: () => S().unlocks.includes('garage_planque') || !S().stats.voitures_volees,
    go() { const m = me(), v = near(map.objects.filter((o) => Data.VEHICLES[o.asset] && !S().traffic.takenObjects.includes(o.id)), (o) => Q.rectCenter(o.rect), m.pos).slice(0, 6).sort((a, b) => Data.VEHICLES[b.asset].value - Data.VEHICLES[a.asset].value)[0];
      if (!v || !goTo(Q.rectCenter(v.rect), { t: 80, r: 4, foot: true }) || !order({ type: 'monter', vehicle: v.id })) return; until(() => me()?.vehicleId != null, 25); if (me()?.vehicleId == null) return; R.count('voiture_volee');
      order({ type: 'conduire', to: map.hideout.vehicleSpawn.pos }); run(0.2); until(() => me()?.order?.type !== 'conduire', 240); order({ type: 'descendre' }); run(2); if (dist(me().pos, home()) < 30) { goTo(home(), { t: 30, r: 2, foot: true }); doOffer(/^rentrer$/); } },
  },
  passants: { ready: () => S().crowd.walkers.length > 3, go() { for (let k = 0; k < 4; k++) { const w = near(S().crowd.walkers.filter((q) => !tried['p' + q.id]), (q) => q.pos, me().pos)[0]; if (!w) return; tried['p' + w.id] = { n: 1, until: Infinity }; for (let i = 0; i < 5; i++) { const x = S().crowd.walkers.find((q) => q.id === w.id); if (!x) break; if (dist(x.pos, me().pos) < 2.2) { if (ok({ type: 'demand', target: { walkerId: w.id }, what: 'argent' })) { R.count('passant_braque'); run(5); } break; } goTo(x.pos, { t: 6, r: 1.8, foot: true }); } } } },
  entrepot: coup('entrepot_port', () => { boxes(null, 30, 8); }),
  bijouterie: coup('bijouterie', (site) => { for (const sp of site.spots.slice(0, 4)) { goTo(Q.cellCenter(sp.cell), { t: 15, r: 1.6, foot: true }); boxes(['vitrine_bijoux'], 12); } }),
  train: coup('train_fret', () => { boxes(['wagon'], 60, 3); }, 'train_fret'),
  banque: coup('coffre_banque', () => { const v = S().mission.containers.find((c) => c.kind === 'coffre_fort' && c.cell.level !== undefined && !c.opened); if (v) { order({ type: 'ramasser', containerId: v.id }); until(() => S().mission.containers.find((c) => c.id === v.id)?.opened, 150); } boxes(['casier_banque'], 30, 6); }, 'coffre_banque'),
  vente: coup('vente_encheres', () => { boxes(['lot_encheres'], 30, 5); }, 'vente_encheres'),
  fourgon: {
    ready: () => S().traffic.vehicles.some((v) => v.role === 'fourgon_blinde' && v.mode !== 'epave' && dist(v.pos, me().pos) < 160) && strength() >= 3 && !waitsFor('fourgon'),
    go() { const F = () => S().traffic.vehicles.find((v) => v.role === 'fourgon_blinde' && v.mode !== 'epave'); missed('fourgon'); for (let i = 0; i < 16 && F() && S().mission.kind === 'sortie'; i++) { const v = F(), to = { x: v.pos.x + Math.sin(v.heading) * 9, z: v.pos.z + Math.cos(v.heading) * 9 }; for (const u of team().filter((q) => q.vehicleId === null)) order({ type: 'aller', to, run: true }, [u.id]); run(3); }
      R.count(S().mission.kind === 'fourgon' ? 'fourgon_arrete' : 'fourgon_rate'); if (S().mission.kind === 'fourgon') { fight('gang'); boxes(['caisse_fonds'], 30); leave(); until(() => S().mission.kind === 'sortie', 200); } },
  },
};
/** Un gros coup : y aller, entrer, faire, repartir. */
function coup(id, work, key) {
  const hours = key ? Data.ACTIONS[key].hours : null, site = () => map.sites.find((s) => s.id === id);
  return {
    ready: () => S().unlocks.includes(id) && S().sites[id].availableAt <= now() && !waitsFor(id) && strength() + menLeft().length >= 4 && (!hours || NUIT(R.hour(), hours)),
    go() {
      if (strength() < 4) reinforce();
      const s = site(), n = S().sites[id].done, t = map.towers.find((x) => x.id === s.towerId), at = t ? t.door : Q.cellCenter(s.doors[0]), cash = cell(label).gain + cell(label).objets;
      if (!goTo(at, { t: 320, r: t ? 1.2 : 2 })) { missed(id); return R.count(`coup/${id}/pas_atteint`); }
      if (t) { if (!enterTower(t)) { missed(id); return R.count(`coup/${id}/porte`); } }
      until(() => mates().every((u) => dist(u.pos, me().pos) < 12), 8); const g = foes(30); if (g.length && id !== 'vente_encheres') fight('gang');
      work(s); if (t && me()?.pos.level !== undefined) { const plan = World.sheetLayout(t, 0); goTo(plan.exit.at, { t: 40, r: 1, foot: true }); doOffer(/^(etage|sortir|immeuble|porte)/, 1); if ((me()?.pos.level ?? 0) > 0 || S().homes.sheet) R.cmd({ type: 'take_floor', towerId: t.id, floor: null, by: 'porte' }); run(1); }
      leave(); until(() => S().mission.kind === 'sortie', 200);
      const won = S().sites[id].done > n; R.count(`coup/${id}/${won ? 'reussi' : 'rate'}`); if (!won) missed(id);
      fs.appendFileSync(dir + '/coups.jsonl', JSON.stringify({ ...R.where(), id, gagne: won, gain: Math.round(cell(label).gain + cell(label).objets - cash), hommes: strength() }) + '\n');
    },
  };
}
function enterTower(t) {
  const inside = () => (me()?.pos.level ?? 0) > 0 || !!S().homes.sheet; for (let i = 0; i < 3 && !inside(); i++) {
    if (ok({ type: 'take_floor', towerId: t.id, floor: 0, by: 'porte' })) { run(1.5); continue; }
    const way = ['crochetage', 'force'].find((w) => !R.can({ type: 'enter_home', homeId: t.id, way: w })); if (!way || !ok({ type: 'enter_home', homeId: t.id, way })) return false; pickLock(() => !R.can({ type: 'take_floor', towerId: t.id, floor: 0, by: 'porte' }), 60);
  } return inside(); }
function pickLock(done, secs) { const t = now(); while (!done() && now() - t < secs) { const l = S().homes.active?.lock ?? S().homes.hall?.lock; if (l && Math.abs(World.needleAt(l, now()) - l.center) < l.width * 0.4) R.cmd({ type: 'lock_try' }); step(); } return done(); }
/** S'éloigner du lieu jusqu'à ce que la police lâche, puis rentrer. */
function leave() { goTo(home(), { t: 300, r: 2 }); if (S().police.level === 0) doOffer(/^rentrer$/); else { until(() => S().police.level === 0 || foes(25).length > 0, 60); doOffer(/^rentrer$/); } }
function reinforce() { const m = menLeft(); if (!m.length) return; if (dist(me().pos, home()) > 25) goTo(home(), { t: 240, r: 3 }); for (const x of m) if (ok({ type: 'call_men', manIds: [x.id] })) R.count('homme_sorti'); run(3); squad('suivre'); }

const GOODS = () => [...S().player.bag, ...S().finance.goods], bagFull = () => { const n = S().player.bag.reduce((a, g) => a + Data.GOODS[g.kind].size, 0); return n > 0 && Player.bagRoom(S()) <= 2; };
const canRacket = (x) => { const s = S().shops[x.id]; return !waitsFor(x.id) && (s.status !== 'refuse' || s.until < now()) && (Data.SHOPS[x.id]?.unlock == null || S().unlocks.includes(Data.SHOPS[x.id].unlock)); };
function sell() {
  const open = map.services.filter((q) => q.kind === 'receleur' && Player.isServiceOpen(S(), q) && !waitsFor(q.id) && (!Data.FINANCE.fences[q.fenceId].unlock || S().unlocks.includes(Data.FINANCE.fences[q.fenceId].unlock))), x = near(open, (q) => q.pos, me().pos)[0];
  if (!x) { R.count('receleur_ferme'); goTo(home(), { t: 240, r: 2 }); doOffer(/^rentrer$/); return; }
  if (!goTo(x.pos, { t: 260 })) return missed(x.id);
  for (const s of ['crochets', 'sac', 'grand_sac', 'pied_de_biche', 'perceuse']) if (!Player.hasSupply(S(), s) && ok({ type: 'buy_supply', supplyId: s })) { R.count('outil/' + s); run(0.2); }
  let n = 0; for (const g of [...S().player.bag]) if (ok({ type: 'sell_goods', fenceId: x.fenceId, goodIds: [g.id] })) { n++; run(0.1); }
  R.count('objets_vendus', n); if (!n) missed(x.id); tried[x.id] ??= { n: 0, until: now() + 200 };
}
function burgle(h) {
  if (!goTo(h.doorOutside, { t: 260 })) { R.count('cambriolage_pas_atteint'); return false; }
  const re = (w) => new RegExp(`^maison:${h.id}:(${w})$`), ways = Player.hasSupply(S(), 'crochets') ? ['cle', 'ouverte', 'crochetage', 'force', 'fenetre'] : ['cle', 'ouverte', 'force', 'fenetre'];
  let o = null; for (const w of ways) if ((o = offers().find((q) => re(w).test(q.id) && q.reason === null))) break;
  if (!o && h.windowOutside && goTo(h.windowOutside, { t: 25, foot: true })) o = offers().find((q) => re('fenetre|force').test(q.id) && q.reason === null);
  if (!o || !ok(o.command)) { R.count('cambriolage_pas_d_entree/' + (offers().find((q) => q.id.startsWith('maison:' + h.id))?.reason ?? 'rien')); return false; }
  const inside = () => S().homes.active?.homeId === h.id && S().homes.active.enteredBy !== null; run(0.2);
  if (!pickLock(inside, 60)) { R.count('cambriolage_entree_ratee'); return false; }
  const f = World.interiorOf(map, h.id).furniture.map((q, i) => ({ i, ...q })).filter((q) => q.loot), at = (q) => Q.rectCenter(q.rect); let todo = f;
  while (todo.length && inside() && me()?.life === 'actif' && Player.bagRoom(S()) > 0) {
    if (S().homes.active.policeAt !== null && S().homes.active.policeAt - now() < 12) break;
    const q = near(todo, at, me().pos)[0]; todo = todo.filter((x) => x !== q); goTo(at(q), { t: 14, r: 1.2, foot: true });
    if (doOffer(new RegExp(`^maison:${h.id}:meuble:${q.i}$`), 0.2)) { R.count('meuble_fouille'); until(() => !S().homes.active?.task, 25); while (doOffer(/^objet:/, 0.2)); }
  }
  goTo(h.doorOutside, { t: 30, foot: true }); if (inside()) { goTo({ x: h.doorOutside.x + 6, z: h.doorOutside.z }, { t: 12, foot: true }); goTo({ x: h.doorOutside.x, z: h.doorOutside.z + 6 }, { t: 12, foot: true }); } if (inside()) R.count('sortie_de_maison_ratee'); return true;
}
function contract() {
  const c = S().contracts.list.find((x) => x.status === 'accepte'), g = () => S().contracts.list.find((x) => x.id === c.id && x.status === 'accepte'), n = S().stats.contrats_remplis;
  if (!c.approach) for (const a of ['indirecte', 'discrete', 'frontale']) if (ok({ type: 'set_approach', contractId: c.id, approach: a })) break; run(0.2);
  const t = now(); while (g() && now() - t < 320) {
    const mk = Con.contractMarks(S()).find((m) => m.contractId === c.id && m.what !== 'menace'); if (!mk) break;
    if (!goTo(mk.pos, { t: 200, r: 1.8 })) { run(3); if (now() - t > 200) break; }
    const o = doOffer(new RegExp(`^contrat:${c.id}`), 3); if (o) R.count('contrat_geste');
    if (g()?.goal === 'eliminer') { const u = S().mission.units.find((x) => g().unitIds.includes(x.id) && Q.isActive(x)); if (u) { order({ type: 'tirer', targetId: u.id }); run(4); } } if (!o) run(3);
  }
  if (S().stats.contrats_remplis > n) { R.count('contrat_rempli'); tried.contrat = null; } else if (!g()) R.count('contrat_perdu'); else { missed('contrat'); R.count('contrat_en_attente'); }
}

// --- Planque -------------------------------------------------------------------------------------
const GUN = { fusil_assaut: 9, pm: 8, fusil_pompe: 6, precision: 5, revolver: 4, pistolet: 3, batte: 1, couteau: 0.5, gilet_lourd: 3, gilet: 2, trousse_soins: 3, molotov: 1, fumigene: 0.5, bouclier: 0.7 }, RANK = { commun: 0, peu_commun: 0.4, rare: 0.9, epique: 1.4, legendaire: 2 };
const worth = (i) => (i ? (GUN[i.base] ?? 1) + (RANK[i.rarity] ?? 0) : -1);
function equip() {
  const s = S(), all = [s.player.man, ...s.men.filter((m) => Eco.isManAvailable(s, m.id))];
  for (const slot of ['arme', 'protection', 'accessoire']) for (const m of all) {
    const used = new Set([s.player.man, ...s.men].flatMap((x) => Object.values(x.equipment)).concat(s.player.weapons)), best = Object.values(s.items).filter((i) => i.slot === slot && !used.has(i.id)).sort((a, b) => worth(b) - worth(a))[0];
    if (best && worth(best) > worth(s.items[m.equipment[slot]]) && ok({ type: 'equip', manId: m.id, slot, itemId: best.id })) R.count('equipe_objet');
  }
  const used = new Set([s.player.man, ...s.men].flatMap((x) => Object.values(x.equipment)).concat(s.player.weapons)), spare = Object.values(s.items).filter((i) => !used.has(i.id)).sort((a, b) => worth(b) - worth(a));
  for (const i of spare.slice(8)) if (ok({ type: 'dismantle', itemId: i.id })) R.count('demonte');
}
/** Tout ce qu'un joueur règle depuis la planque. */
function admin() {
  const s = S(), cash = () => s.resources.money;
  for (const id in Data.MILESTONES) if (ok({ type: 'claim_milestone', milestoneId: id })) { R.count('jalon'); fs.appendFileSync(dir + '/jalons.jsonl', JSON.stringify({ jour: +R.d.toFixed(2), id }) + '\n'); }
  R.cmd({ type: 'collect', businessId: null });
  if (s.men.length < Eco.maxMen(s)) for (const r of [...s.recruits].sort((a, b) => a.cost.money - b.cost.money)) if (ok({ type: 'recruit', manId: r.man.id })) { R.count('recrue'); break; }
  if (s.rooms.dortoir.level < 5) R.cmd({ type: 'upgrade_room', roomId: 'dortoir' });
  if (cash() > 1500) for (const id of ['infirmerie', 'bureau', 'armurerie', 'atelier']) if (s.rooms[id].level < 5 && ok({ type: 'upgrade_room', roomId: id })) break;
  for (const id in s.businesses) { if (s.businesses[id].level === 0) { for (const st of map.streetIds) if (s.streets[st].owner === 'joueur' && ok({ type: 'build_business', businessId: id, streetId: st })) { R.count('business'); break; } } else if (cash() > 2500) R.cmd({ type: 'upgrade_business', businessId: id }); }
  equip();
  for (const g of [...s.garage]) if (s.garage.indexOf(g) > 0 && ok({ type: 'sell_vehicle', vehicleId: g.id })) R.count('voiture_vendue'); // Il en garde une.
  for (const src of Eco.launderSources(s)) R.cmd({ type: 'set_laundering', sourceId: src.id, daily: Math.round(src.capacity) });
  if (s.finance.stage !== 'calme') R.cmd({ type: 'hire_lawyer' });
  if (s.player.cash > 400) R.cmd({ type: 'move_cash', amount: -Math.floor(s.player.cash - 200) });
  for (const p of map.properties) {
    const e = s.estate.list[p.id]; if (e.tenure !== 'achete') continue;
    if (!e.use && Data.ESTATE.kinds[p.kind].uses.includes('location')) R.cmd({ type: 'set_property_use', propertyId: p.id, use: 'location' });
    if (e.candidate && ok({ type: 'accept_tenant', propertyId: p.id })) R.count('locataire'); if (e.tenant?.complaintUntil != null) R.cmd({ type: 'answer_tenant', propertyId: p.id });
  }
  // Le bien le moins cher par dollar de loyer, dès qu'il garde de quoi payer ses hommes.
  const reserve = 400 + s.men.length * 120, buy = map.properties.filter((p) => s.estate.list[p.id].tenure === 'aucune' && Data.ESTATE.kinds[p.kind].price + reserve < cash()).sort((a, b) => Data.ESTATE.kinds[a.kind].price - Data.ESTATE.kinds[b.kind].price);
  for (const p of buy) if (ok({ type: 'buy_property', propertyId: p.id })) { R.count('bien_achete'); break; }
  for (const c of s.contracts.list) if (c.status === 'propose' && !s.contracts.list.some((x) => x.status === 'accepte') && ok({ type: 'accept_contract', contractId: c.id })) R.count('contrat_accepte');
  for (const v of s.contracts.vengeances) R.cmd({ type: 'answer_vengeance', vengeanceId: v.id, answer: pick(['payer', 'expliquer', 'proteger', 'eloigner']) });
  teams();
}
/** Les hommes qui restent partent en équipe, sur la meilleure affaire prévue. */
function teams() {
  const s = S(); if (!s.unlocks.includes('missions_equipe') || s.remote.missions.length >= 2) return; const busy = new Set(s.remote.missions.flatMap((r) => r.manIds)), free = s.men.filter((m) => !busy.has(m.id) && Eco.isManAvailable(s, m.id) && !s.mission?.units.some((u) => u.manId === m.id));
  if (free.length < 5) return; const manIds = free.slice(-2).map((m) => m.id); let best = null;
  const all = [...map.shops.map((x) => ['racketter', { type: 'commerce', shopId: x.id }]), ...map.homes.map((h) => ['cambrioler', { type: 'maison', homeId: h.id }]), ...map.streetIds.map((x) => ['escorter', { type: 'rue', streetId: x }])];
  for (const [kind, target] of all) { const plan = { kind, target, manIds, stance: 'prudent' }; if (R.can({ type: 'send_team', plan })) continue; const f = Combat.forecast(s, plan), v = f.chance * (f.money[0] + f.money[1]) / 2 / f.duration; if (!best || v > best.v) best = { v, plan }; }
  if (best && ok({ type: 'send_team', plan: best.plan })) R.count('equipe/' + best.plan.kind);
}

// --- Prison et procès ----------------------------------------------------------------------------
function arrest() {
  R.count('arrete'); let g = 0; while (S().player.status.kind === 'arrete' && g++ < 60) {
    const j = S().justice; if (Just.facesTrial(S()) && !j.trial) { if (!['tenor', 'habitue', 'commis'].some((lawyer) => ok({ type: 'open_trial', lawyer }))) ok({ type: 'choose_sentence', choice: 'peine' }); else R.count('proces'); }
    else if (j.trial && !j.trial.verdict) ok({ type: 'trial_choice', choice: pick(T.TRIAL_CHOICES[Just.trialStep(S())]) });
    else if (j.trial?.verdict) { R.count('verdict/' + j.trial.verdict); ok({ type: 'close_trial' }); }
    else if (!ok({ type: 'choose_sentence', choice: 'avocat' })) ok({ type: 'choose_sentence', choice: 'peine' });
    for (let i = 0; i < 4; i++) R.tick(); }
  if (g >= 60) R.flag('fin/arrestation_sans_issue', { trial: S().justice.trial, phase: S().phase });
}
function prison() { R.count('en_prison'); const t = now(); while (S().player.status.kind === 'prison') { admin(); if (ok({ type: 'serve_time' })) { let g = 9000; while (S().player.status.kind === 'prison' && S().justice.prison?.memo.accelere && g-- > 0) R.tick(); } else for (let i = 0; i < 40; i++) R.tick(); if (now() - t > DAY * 3) { R.flag('fin/prison_sans_fin', { status: S().player.status }); break; } } }

// --- La partie -----------------------------------------------------------------------------------
const FIRST = ['defendre', 'vendre', 'banque', 'vente', 'train', 'bijouterie', 'entrepot', 'fourgon', 'prendre', 'epicerie'], REST = { cambrioler: 3, contrat: 2.5, racket: 1, livraison: 1, voiture: 0.8, passants: 0.6 };
const safe = (k) => { try { return A[k].ready(); } catch (e) { if (e instanceof Out) throw e; R.flag('robot/ready/' + k, { e: e.stack.split('\n').slice(0, 3) }); return false; } };
function choose() {
  if (only) return only.find(safe) ?? 'cambrioler';
  for (const k of FIRST) if (safe(k)) return k;
  return Object.keys(REST).filter(safe).sort((a, b) => cell(a).s / REST[a] - cell(b).s / REST[b])[0];
}
function outingLoop() {
  outing = true; deep = 0; R.count('sortie'); const t = now(), len = 500 + rnd() * 500; try {
    run(1); squad('suivre');
    while (now() - t < len || safe('defendre')) {
      const m = me(); if (!m || m.life !== 'actif') { step(); continue; }
      if (m.hp < m.stats.maxHp * 0.45 || (S().player.bag.length && now() - t > len * 0.8)) break;
      const k = choose(); mark(k); A[k].go(); run(1); if (chance(0.15)) { deep++; try { admin(); } finally { deep--; } }
    }
    for (let i = 0; i < 4; i++) { if (goTo(home(), { t: 260, r: 2 }) && doOffer(/^rentrer$/)) break; run(5); } R.count('retour_rate');
  } catch (e) { if (!(e instanceof Out)) throw e; } finally { outing = false; deep = 0; }
}
let bad = 0, hospital = false;
while (R.d < days) {
  try {
    const s = S(), kind = s.player.status.kind;
    if (kind === 'arrete') { arrest(); continue; }
    if (s.phase === 'bilan') { R.cmd({ type: 'close_report' }); R.tick(); R.tick(); continue; }
    if (kind === 'prison') { prison(); continue; }
    if (s.phase === 'mission') { if (s.mission.sortie?.player && kind === 'libre') outingLoop(); else { for (let i = 0; i < 20; i++) R.tick(); if (++bad % 200 === 0) ok({ type: 'extract' }); } continue; }
    if (kind !== 'libre') { if (!hospital) { R.count('hopital'); hospital = true; } for (let i = 0; i < 20; i++) R.tick(); continue; } hospital = false;
    mark('planque'); admin(); // Un humain y passe une demi-minute, plus si ses hommes sont blessés.
    const rest = s.men.some((m) => m.injury) && s.men.filter((m) => Eco.isManAvailable(s, m.id)).length < 2 ? 90 : 25; for (let i = 0; i < rest * 20; i++) step();
    if (S().phase !== 'planque' || S().player.status.kind !== 'libre') continue;
    const men = S().men.filter((m) => Eco.isManAvailable(S(), m.id)).sort((a, b) => worth(S().items[b.equipment.arme]) - worth(S().items[a.equipment.arme])).slice(0, 3).map((m) => m.id);
    // Il part de la base la plus proche de ce qu'il veut faire.
    const danger = map.streetIds.find((i) => S().streets[i].attack?.warned), aim = danger ?? targets()[0], base = aim ? near([{ streetId: map.hideout.streetId, p: Q.rectCenter(map.hideout.entrance) }, ...Q.openRelays(S(), map).map((r) => ({ streetId: r.streetId, p: Q.rectCenter(r.entrance) }))], (b) => b.p, Q.rectCenter(map.streets[aim].captureZone))[0].streetId : map.hideout.streetId, car = base === map.hideout.streetId ? S().garage[0]?.id : undefined;
    if (!ok({ type: 'enter_city', streetId: base, followerIds: men, ...(car ? { vehicleId: car } : {}) }) && !ok({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: [] })) { if (++bad > 300) { R.flag('robot/bloque_planque', { r: R.can({ type: 'enter_city', streetId: base, followerIds: men }) }); bad = 0; } }
    R.tick(); R.tick();
  } catch (e) {
    if (e instanceof Out) continue; outing = false; deep = 0;
    if (e instanceof Crash) { R.reloadLast(); since = Math.min(since, now()); if (++R.crashes > 40) break; continue; }
    R.flag('robot/exception/' + e.message, { e: e.stack.split('\n').slice(0, 4) }); if (++bad > 2000) break; R.tick();
  }
}
mark('fin'); R.save(true); R.dayEnd(Math.floor(R.d)); fs.writeFileSync(dir + '/FINI', new Date().toString());
