/** Repères : ce que l'équipe voit ou sait, et rien d'autre. Refaits à chaque dessin. */
import { distance, isActive, rectCenter } from '../../core/query';
import type { GameState, MissionState, ServiceKind, Unit, Vec2 } from '../../core/types';
import { BUSINESS, CITY, SHOPS, STREETS } from '../../data';
import { aboard, isOurs } from '../cars';
import { hero } from '../direct';
import type { IconId } from '../icons';
import { activeTeam, team } from '../orders';
import { actionSpot, businessIn, siteName } from '../places';
import { draftTarget, draftTargets, targetPos } from '../remote';
import { store } from '../store';
import { REMOTE_NAMES, SERVICE_NAMES, targetName, clock, v3Open } from '../text';
import { C, FADE, HUDDLE, NOTICE } from './base';

export type Shape = 'rond' | 'triangle' | 'carre' | 'auto' | 'barre' | 'losange' | 'icone' | 'alerte' | 'drapeau';
export interface Blip {
  pos: Vec2; shape: Shape; color: string; label: string;
  icon?: IconId; text?: string; heading?: number; alpha?: number; size?: number; hollow?: boolean;
  /** Le tour seul : ce qui est dessiné dessous reste lisible. */
  ring?: boolean;
  /** Part du temps restant, en arc. */
  ratio?: number;
  /** Hors de la mini-carte : reste collé au bord. */
  pin?: boolean;
  /** Seulement sur la grande carte. */
  bigOnly?: boolean;
}
interface Seen { pos: Vec2; at: number; police: boolean }
let memory = { mission: -1, seen: new Map<number, Seen>() };
export const CRESTS: Record<string, IconId> = { batte: 'batte', crochet: 'crochet', chapeau: 'chapeau' };
const knownVan = new Map<number, { pos: Vec2; heading: number }>();

/** Ennemis vus, et ceux qu'on vient de perdre de vue. */
function sightings(m: MissionState): Seen[] {
  if (memory.mission !== m.id) { memory = { mission: m.id, seen: new Map() }; knownVan.clear(); }
  for (const u of m.units) {
    if (u.faction !== 'gang' && u.faction !== 'police') continue;
    if (!isActive(u) || u.vehicleId !== null) memory.seen.delete(u.id);
    else if (u.visible) memory.seen.set(u.id, { pos: { ...u.pos }, at: m.elapsed, police: u.faction === 'police' });
  }
  for (const [id, x] of memory.seen) if (m.elapsed - x.at > FADE) memory.seen.delete(id);
  return [...memory.seen.values()];
}
const near = (squad: Unit[], p: Vec2, d: number): boolean => squad.some((u) => distance(u.pos, p) <= d);

export function blips(s: GameState): Blip[] {
  const { map } = store.api;
  const m = s.mission;
  const out: Blip[] = [];
  const now = s.time.now;
  // Cibles possibles de l'équipe en préparation : dessous, pour laisser lire l'icône du lieu.
  if (store.local.mapOpen) for (const t of draftTargets(s)) {
    const pos = targetPos(t);
    if (pos) out.push({ pos, shape: 'rond', color: C.coup, hollow: true, ring: t.type === 'rue', size: t.type === 'rue' ? 2 : 1.5, bigOnly: true, label: `Choisir : ${targetName(map, t)}` });
  }
  // Lieux.
  for (const id of map.streetIds) {
    const b = businessIn(s, id);
    const lot = map.buildings.find((x) => x.businessLot === id);
    if (b && lot) out.push({ pos: rectCenter(lot.rect), shape: 'icone', icon: 'ville', color: C.texte, label: BUSINESS.types[b].name });
  }
  for (const shop of map.shops) {
    const { status, callUntil } = s.shops[shop.id];
    const paying = status === 'protege';
    out.push({ pos: shop.door, shape: 'icone', icon: 'argent', color: paying ? C.equipe : '#a3abb8', size: 0.8, bigOnly: !paying, label: `${SHOPS[shop.id].name}${paying ? ', il paie' : ''}` });
    if (callUntil !== null) out.push({ pos: shop.door, shape: 'alerte', color: C.gang, label: `${SHOPS[shop.id].name} : il appelle`, pin: true });
  }
  for (const site of map.sites) {
    if (!s.unlocks.includes(site.id)) continue;
    const wait = s.sites[site.id].availableAt - now;
    out.push({ pos: rectCenter(site.interior), shape: 'losange', color: C.coup, hollow: wait > 0, label: `${siteName(site.id)}${wait > 0 ? `, dans ${clock(wait)}` : ''}` });
  }
  const heist = s.heist.availableAt - now;
  out.push({ pos: rectCenter(map.heist.interior), shape: 'losange', color: C.coup, hollow: heist > 0, label: `Épicerie de nuit${heist > 0 ? `, dans ${clock(heist)}` : ''}` });
  for (const r of map.relays) {
    const open = s.streets[r.streetId].owner === 'joueur';
    out.push({ pos: rectCenter(r.entrance), shape: 'icone', icon: 'planque', color: open ? C.equipe : '#7d8796', size: 0.85, bigOnly: !open, label: `${open ? 'Relais' : 'Relais fermé'}, ${STREETS[r.streetId].name}` });
  }
  out.push({ pos: rectCenter(map.hideout.entrance), shape: 'icone', icon: 'planque', color: C.equipe, size: 1.2, label: 'Planque', pin: true });

  const { indic_x: x, indic_z: z } = s.city.memo;
  if (typeof x === 'number' && typeof z === 'number') out.push({ pos: { x, z }, shape: 'icone', icon: 'stock', color: C.coup, label: 'La caisse de l\'indic', pin: true });
  for (const e of s.city.events) {
    if (e.memo.fini === true) continue;
    out.push({ pos: e.pos, shape: 'alerte', color: C.accent, label: CITY.events.types[e.kind].name, ratio: (e.endsAt - now) / Math.max(1, e.endsAt - e.startedAt), pin: true });
  }
  if (v3Open(map)) for (const x of map.services) {
    out.push({ pos: x.pos, shape: 'icone', icon: SERVICE_ICONS[x.kind], color: C.accent, size: 0.85, label: SERVICE_NAMES[x.kind](x.fenceId) });
  }
  if (v3Open(map)) for (const p of map.properties) {
    const { tenure } = s.estate.list[p.id]!, own = tenure !== 'aucune';
    out.push({ pos: p.door, shape: 'rond', color: own ? C.equipe : C.accent, hollow: !own, size: 0.62, bigOnly: !own, label: `${p.name}${own ? ', à toi' : ', à vendre'}` });
  }
  const target = draftTarget(), aimed = target && targetPos(target);
  if (aimed) out.push({ pos: aimed, shape: 'drapeau', color: C.accent, label: targetName(map, target) });
  for (const x of s.remote.missions) {
    if (x.live || x.memo.fini === true) continue;
    const bad = x.alert !== null;
    out.push({ pos: x.pos, shape: 'rond', color: bad ? C.danger : C.equipe, text: bad ? '!' : String(x.manIds.length), size: 1.1, pin: bad, label: `${REMOTE_NAMES[x.kind]}, ${targetName(map, x.target)}` });
  }
  if (!m) return out;

  const squad = activeTeam();
  for (const v of s.traffic.vehicles) {
    const crew = aboard(m, v);
    if (v.mode === 'epave') continue;
    if (v.role === 'fourgon_blinde') {
      if (near(squad, v.pos, NOTICE)) knownVan.set(v.id, { pos: { ...v.pos }, heading: v.heading });
      const last = knownVan.get(v.id);
      if (last) out.push({ ...last, shape: 'auto', color: C.coup, label: 'Fourgon blindé', size: 1.2, hollow: !near(squad, v.pos, NOTICE) });
    } else if (v.role === 'police') {
      if (near(squad, v.pos, NOTICE)) out.push({ pos: v.pos, heading: v.heading, shape: 'auto', color: C.police, label: 'Voiture de police', alpha: v.siren ? 0.35 + 0.65 * blink() : 1 });
    } else if (isOurs(m, v) && !crew.length) {
      out.push({ pos: v.pos, heading: v.heading, shape: 'auto', color: C.equipe, hollow: true, label: v.role === 'livraison' ? 'La camionnette' : 'Ta voiture', pin: true });
    }
  }
  for (const p of m.props) {
    if (p.asset === 'barrage_police' && near(squad, rectCenter(p.rect), NOTICE)) out.push({ pos: rectCenter(p.rect), shape: 'barre', heading: p.rot * (Math.PI / 2), color: C.police, label: 'Barrage' });
  }
  for (const e of sightings(m)) {
    const alpha = 1 - (m.elapsed - e.at) / FADE;
    out.push(e.police ? { pos: e.pos, shape: 'carre', color: C.police, alpha, label: 'Police' } : { pos: e.pos, shape: 'triangle', color: C.gang, alpha, label: 'Ennemi' });
  }
  const goal = m.kind === 'sortie' || m.kind === 'fourgon' ? null : actionSpot(m);
  if (goal) out.push({ pos: goal, shape: 'drapeau', color: C.texte, label: m.kind === 'livraison' ? 'À livrer ici' : 'Objectif', pin: true });
  if (!m.sortie) out.push({ pos: rectCenter(m.exitZone), shape: 'icone', icon: 'fuir', color: C.texte, label: 'Sortie', pin: true });

  // L'équipe, toujours au-dessus.
  const done = new Set<number>();
  for (const v of s.traffic.vehicles) {
    const crew = aboard(m, v);
    if (!crew.length) continue;
    crew.forEach((u) => done.add(u.id));
    out.push({ pos: v.pos, heading: v.heading, shape: 'auto', color: C.equipe, size: 1.35, text: String(crew.length), label: crew.map((u) => u.name).join(', '), pin: true });
  }
  team(m).forEach((u, i) => {
    if (done.has(u.id) || u.life === 'mort' || u.life === 'parti') return;
    const group = team(m).filter((o) => !done.has(o.id) && isActive(o) && isActive(u) && distance(o.pos, u.pos) < HUDDLE);
    if (isActive(u) && group.length > 1) {
      group.forEach((o) => done.add(o.id));
      const pos = { x: group.reduce((n, o) => n + o.pos.x, 0) / group.length, z: group.reduce((n, o) => n + o.pos.z, 0) / group.length };
      out.push({ pos, shape: 'rond', color: C.equipe, size: 1.25, text: String(group.length), label: group.map((o) => o.name).join(', '), pin: true });
      return;
    }
    const down = u.life === 'a_terre';
    out.push({ pos: u.pos, shape: 'rond', color: down ? C.danger : C.equipe, text: down ? '!' : undefined, size: down ? 1.2 : 0.9, label: `${u === hero(s) ? 'Toi' : `${i + 1}. ${u.name}`}${down ? ', à terre' : ''}`, pin: true });
  });
  return out;
}
export const SERVICE_ICONS: Record<ServiceKind, IconId> = { receleur: 'main', boutique: 'gilet', concessionnaire: 'volant', avocat: 'influence', hopital: 'soigner' };
export const blink = (): number => (Math.sin(performance.now() / 160) + 1) / 2;
