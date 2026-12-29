#!/usr/bin/env node
/**
 * Les maisons à cambrioler des quartiers neufs, jouées sans écran : entrer par la porte ou la fenêtre, fouiller, ressortir par l'une ou l'autre, avec deux hommes.
 *
 *   node tools/check-maisons.mjs [--maison=lilas_maison_1] [--plan]
 *
 * Contrat : docs/grande-carte/ETAT-VIE.md, « Maisons ». Environ deux minutes. Police : elle ne franchit pas le seuil (docs/DECISIONS.md, « Police aux Lilas »).
 */
import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';

const opt = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const [k, ...v] = a.slice(2).split('='); return [k, v.join('=') || true]; }));
const src = (p) => JSON.stringify(`${ROOT}src/core/${p}`);
const { ville: V, file } = await charge({
  plus: `export * as T from ${src('traffic/index.ts')}; export * as COM from ${src('traffic/common.ts')}; export * as FLOT from ${src('traffic/flow.ts')}; export * as PILOTE from ${src('traffic/drive.ts')}; export * as JEU from ${src('sim.ts')}; export * as TYPES from ${src('types.ts')}; export * as Q from ${src('query.ts')}; export * as LIEU from ${src('world/geometry.ts')}; export * as GENS from ${src('npc/index.ts')};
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
  S = JEU.createNewGame(graine);
  if (nuit) S.time.now += 900;
  sim = JEU.createSim(S);
  while (S.men.length < 3) S.men.push({ ...structuredClone(S.men.find((m) => m.id !== TYPES.PLAYER_ID)), id: S.nextId++ });
  sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: S.men.filter((m) => m.id !== TYPES.PLAYER_ID).slice(0, hommes).map((m) => m.id) });
  joue(0.1);
  S.phone.nextIncidentAt = Infinity;
  for (const u of equipe()) u.weapon.id = 'poings';
  S.player.supplies.crochets = 5;
}
const vaA = (p) => { equipe().forEach((u, i) => pose(u, i ? { x: p.x + 0.4 * i, z: p.z } : p)); joue(0.5); pose(moi(), p); };
const dedans = (home, u = moi()) => W.inHome(map, home, u.pos), dehors = (u) => (u.pos.level ?? 0) < Q.INSIDE;
const bien = (u) => dehors(u) && LIEU.isWalkable(S, map, Q.toCell(u.pos)) && REMISE.isReached(map, u.pos);

const policiers = () => (S.mission?.units ?? []).filter((u) => u.faction === 'police' && u.life === 'actif');
/** En mètres. Arrivé : à moins de `LA`. Posté : à pied, à moins de `POSTE` de la porte ou de la fenêtre. Reparti : plus personne à moins de `PARTI`, à pied ou en voiture. */
const LA = 40, POSTE = 3, PARTI = 80;
/**
 * L'alarme vient de sonner, il ne bouge pas. Regarde à chaque pas de la simulation qui passe sur la nappe, et mesure le reste. `court` : s'arrête quinze
 * secondes après que le premier s'est posté ; sinon, quand ils sont partis. `max` secondes au plus.
 */
function attente(home, max, court) {
  const r = { arrivee: null, poste: null, partis: null, entres: [], pres: Infinity, secondes: 0, detail: '' }, places = [['devant la porte', home.doorOutside], ['sous la fenêtre', home.windowOutside]];
  for (let t = 1; t <= max; t++) {
    for (let i = 0; i < 20; i++) { sim.update(0.05 + 1e-9); for (const u of policiers()) if (!dehors(u)) r.entres.push(`${u.id} à ${t} s`); }
    r.secondes = t;
    if (!moi() || S.mission.outcome) break;
    moi().hp = moi().stats.maxHp;
    const la = policiers().filter((u) => loin(u.pos, home.doorOutside) <= PARTI);
    r.detail = la.map((u) => `${u.vehicleId === null ? 'à pied' : 'en voiture'} à ${loin(u.pos, home.doorOutside).toFixed(0)} m`).join(', ') || `personne à moins de ${PARTI} m, ${policiers().length} en ville`;
    if (la.some((u) => loin(u.pos, home.doorOutside) <= LA)) r.arrivee ??= t;
    for (const u of la) if (u.vehicleId === null) for (const [ou, p] of places) { const d = loin(u.pos, p); r.pres = Math.min(r.pres, d); if (d <= POSTE) r.poste ??= { t, d, ou }; }
    if (court ? r.poste && t >= r.poste.t + 15 : r.arrivee !== null && !la.length) { if (!court) r.partis = t; break; }
  }
  return r;
}


const {COM}=V;
for (const home of maisons_()) { neuve(35,{nuit:true,hommes:0}); vaA(home.windowOutside); envoie({type:'enter_home',homeId:home.id,way:'fenetre'}); jusqua(()=>S.homes.active?.enteredBy,40); joue(.2); S.homes.active.alarm='armee'; S.homes.active.memo.alarme_a=S.time.now+1; joue(2);
 console.log('---',home.towerId,JSON.stringify(home.doorOutside)); const MAX=+(opt.max??240),PAS=+(opt.pas??5); let zero=null; for(let t=1;t<=MAX;t++){ const ev=joue(1); if(moi())moi().hp=moi().stats.maxHp; if(S.police.level===0&&zero===null&&t>30){zero=t;console.log('recherche 0 à',t);} if(t<+(opt.de??110)||t%PAS)continue;
  for(const v of S.traffic.vehicles.filter(v=>v.role==='police')){if(v.memo.verif&&v.memo.chemin){const P=v.memo.chemin.split(';').map(q=>q.split(',').map(n=>n/10));const k=v.memo.verif;console.log('N',P.length,'autour',P.slice(k-12,k+30).map(q=>q.join(' ')).join(' | '),'FIN',P.at(-1));} const m=v.memo,u=S.mission.units.find(u=>u.id===v.seats[0]); console.log(t,v.id,v.model,v.mode,v.pos.x.toFixed(1),v.pos.z.toFixed(1),'cap',v.heading.toFixed(2),'v',v.speed.toFixed(1),'porte',loin(v.pos,home.doorOutside).toFixed(0),'ordre',u?.order?.type,u?.order?.to?[u.order.to.x|0,u.order.to.z|0].join():'','but',v.goal?[v.goal.x|0,v.goal.z|0].join():'-','ia',u?.ai?.mode,JSON.stringify(Object.fromEntries(Object.entries(m).filter(([k])=>!/^(part|versX|versZ|chemin|but[XZ]|repere|ouvert|crisse|finA|arret)/.test(k))))); } }
 const reste=S.traffic.vehicles.filter(v=>v.role==='police'&&loin(v.pos,home.doorOutside)<80).length; console.log('reste',reste); }
function maisons_(){return W.housesOf(map).filter(h=>!opt.maison||opt.maison.split(',').includes(h.towerId));}
process.exit();
