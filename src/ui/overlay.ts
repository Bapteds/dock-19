/**
 * Étiquettes posées sur la ville (noms, répliques, butin, objectifs) et flèches au bord de l'écran.
 * Hors de Preact : positions mises à jour à chaque image par `transform`, contenu 10 fois par seconde.
 */
import type { Frame } from '../app/api';
import { contactById, shortNameOf } from '../core/phone';
import { callStatus } from '../core/traffic';
import { crowdMen, homeById, homeFacts, homeState, sheetOf, streetHomesOf } from '../core/world';
import { cellCenter, inRect, isActive, isUpstairs, rectCenter, rectDistance, unitById } from '../core/query';
import type { CellRect, ContainerKind, GameState, MissionState, Place, Unit, Vec2 } from '../core/types';
import { aboard, isOurs, vanLoot } from './cars';
import { hero, isDirectView } from './direct';
import { areaOf, carArea, common, faced, isHeldUp, type Area } from './faced';
import { svg } from './glyphs';
import type { IconId } from './icons';
import { NOTICE, goalOf, meters as metersText } from './map';
import { GANG_COLORS } from './map/base';
import { CRESTS } from './map/blips';
import { store } from './store';
import { canTake, firstSteps, keyOf, isThreat, nearby, nextStop, placeLabel, sendTo, strolling } from './places';
import { ASSETS, COMBAT, ENEMIES, GANGS, MISSIONS } from '../data';
import { nameAt } from './tower';
import { tied, tiedHtml } from './typo';
import { FLAT_NAMES, HOME_NAMES, agree, clock, emptyText, isFlat, money, of, siteKind } from './text';

interface Tag {
  /** Lieu de la ville : un clic y amène la vue, un clic droit y envoie l'équipe. */
  place?: Place;
  el: HTMLElement; body: HTMLElement; line: HTMLElement; html: string; cls: string; seen: number;
  /** Point visé à l'écran, et taille en rem. */
  x: number; y: number; w: number; h: number;
  /** Hauteur gagnée pour ne pas couvrir les voisines : voulue, puis affichée (amortie). */
  goal: number; lift: number; drawn: number; idle: number; rank: number; fresh: boolean; hidden: boolean;
  /** Homme à terre au milieu des autres : étiquette posée à sa gauche (-1) ou à sa droite (1). */
  side: -1 | 0 | 1;
  /** Effacée pour laisser voir la voiture du joueur, et secondes passées loin d'elle depuis. */
  under: boolean; away: number;
  /** Consigne à lire : elle passe au-dessus du personnage et de l'action proposée, au lieu de les couvrir. */
  clear?: boolean;
}
/** Place prise à l'écran : bas du rectangle en pixels, moins `goal` ; taille en rem. */
interface Slot { x: number; y: number; w: number; h: number; goal: number }
interface Floating extends Slot { el: HTMLElement; unitId: number | null; pos: Vec2; until: number; born: number; bark: 0 | 1 | 2;
  /** Entendu sans être vu : direction à l'écran, en radians. La phrase se pose au bord, pas sur lui. */
  from?: number }

/** Une flèche possible, de la plus importante à la moins importante. */
interface Mark { key: string; pos: Vec2; height: number; tone: string; label: string; icon: IconId; text: string; width: number; place?: Place; far?: number;
  /** Le but conseillé et la destination : le nom se lit avant la distance. */
  named?: boolean;
  /** Couleur propre, à la place de celle du ton : le gang d'un chef. */
  color?: string }
interface Arrow { el: HTMLButtonElement; body: HTMLElement; tip: HTMLElement; html: string; x: number; y: number; pos: Vec2; seen: number; fresh: boolean; place?: Place }
type Box = Area;
/** `through` : presque transparent, ce qu'il couvre se voit. */
type Panel = Box & { through?: boolean };
interface Coming { pos: Vec2; icon: 'ascenseur' | 'escalier'; until: number; police: boolean }
interface Arrival { key: string; pos: Vec2; faction: 'gang' | 'police'; until: number }

const MAX_ARROWS = 4;
/** Noms écrits au bord de l'écran en même temps. */
const MAX_NAMES = 2;
/** Au-delà, en rem, un nom est coupé : l'étiquette ne doit pas barrer l'écran. */
const LONG_NAME = 13;
/** Demi-longueur de la pointe et demi-épaisseur de son milieu, en rem : à tout angle, elle touche l'étiquette. */
const TIP = 0.48, TIP_SIDE = 0.14;
/** Un repère personnel porte le nom que le joueur a tapé. */
const safe = (text: string): string => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Phrases criées en combat : deux à la fois, dont une seule sans importance. */
const MAX_BARKS = 2;
/** Millisecondes entre deux phrases identiques : sans importance, puis importantes. */
const SAME_BARK = [0, 9000, 3000] as const;
/** Millisecondes entre deux phrases sans importance, même différentes. */
const BARK_GAP = 2500;
/** Une voix sans visage n'a qu'une direction grossière : un huitième de tour. */
const HEARD = Math.PI / 4;
/** Au-delà de cette hauteur, en rem, une réplique ne se rattache plus à personne. */
const BARK_REACH = 8;
/** Secondes de mission : la pause les fige. */
const ARRIVAL_TIME = 7;
const HIT_TIME = 4;
/** Secondes sans gêne avant qu'une étiquette levée redescende. */
const SETTLE = 0.5;
/**
 * Au volant, rien ne se pose sur la voiture. Mètres où une étiquette s'efface : le nom d'une rue, compté du centre de la voiture, et les
 * autres, de sa carrosserie. Lancée, `CAR_AHEAD` secondes de route en plus : le temps de s'effacer. Pour revenir, elle attend `CAR_MORE` mètres de plus et `CAR_WAIT` secondes : elle ne clignote pas.
 */
const CAR_STREET = 6, CAR_GAP = 1, CAR_AHEAD = 0.2, CAR_MORE = 1.5, CAR_WAIT = 0.3;
const NEAR = 8;
/** Celui qui attend au rendez-vous porte son nom à cette distance, en mètres. */
const MEET = 25;
/** Millisecondes avant qu'un panneau effacé devant un ennemi revienne : il ne clignote pas. */
const THROUGH = 700;
/** Panneaux qui s'effacent devant un ennemi. Les messages du haut, non : ils passent. */
const VEILS = '.mini, .hud-equipe, .hud-mission > *, .coin > *, .nouvelles, .perso-etat, .perso-notes, .perso .guide';
/** Mètres entre un homme à terre et un homme debout où leurs étiquettes se gênent. */
const CROWDED = 3;
/** Mètres où un commerçant sans histoire montre son nom : de plus loin, la rue serait couverte d'étiquettes. */
const SHOP_NEAR = 22;
/** Mètres devant une porte où l'on se rappelle ce qu'on a vu de la maison. */
const HOME_NEAR = 7;
/** Mètres autour d'une zone à prendre où l'on dit comment faire, et ceux qu'il faut de plus pour que ça s'efface. */
const ZONE_NEAR = 12;
const ZONE_HOLD = 1;
/** Deux entrées de renforts plus proches que ça n'ont qu'une flèche. */
const SAME_ENTRY = 14;
const LOOT: Record<ContainerKind, { icon: IconId; height: number }> = {
  caisse_enregistreuse: { icon: 'argent', height: 1.9 }, coffre_fort: { icon: 'coffre', height: 1.5 },
  caisse: { icon: 'stock', height: 1.2 }, vitrine_bijoux: { icon: 'argent', height: 1.4 },
  caisse_contrebande: { icon: 'stock', height: 1.2 }, caisse_fonds: { icon: 'coffre', height: 1.1 },
  wagon: { icon: 'stock', height: 2.6 }, casier_banque: { icon: 'coffre', height: 1.6 }, lot_encheres: { icon: 'argent', height: 1.4 }, corps: { icon: 'mort', height: 0.6 },
};

export function createOverlay(root: HTMLElement) {
  const layer = document.createElement('div');
  layer.className = 'etiquettes';
  layer.setAttribute('aria-hidden', 'true');
  const edge = document.createElement('div');
  edge.className = 'reperes';
  root.append(layer, edge);
  const tags = new Map<string, Tag>();
  const arrows = new Map<string, Arrow>();
  /** Du plus bas au plus haut de l'écran. Gardé d'une image à l'autre pour que l'ordre ne vacille pas. */
  let order: Tag[] = [];
  let floating: Floating[] = [];
  let arrivals: Arrival[] = [];
  /** Dans un immeuble : par où quelqu'un arrive à son étage, jusqu'à ce qu'il y soit. */
  const comings = new Map<string, Coming>();
  /** Dernière fois que chaque phrase a été criée. */
  const said = new Map<string, number>();
  let lastMinor = -1e9;
  const hits = new Map<number, number>();
  const nearLoot = new Set<number>();
  const meters = new Map<string, number>();
  /** Dernier fourgon blindé signalé : une fois suffit. */
  let toldVan = -1;
  /** Dernière voiture de renfort annoncée. */
  let toldCar = -1;
  let panels: Panel[] = [];
  /** La consigne de la zone, là où elle est vraiment posée. */
  let zoneBox: Box | null = null;
  /** Les messages du haut, à cette image : aucune consigne ne passe dessous. */
  let top: Box | null = null;
  /** Dernier instant où un ennemi était sous ce panneau. */
  const covering = new Map<Element, number>();
  /** Où chaque chef a été vu pour la dernière fois. */
  const chiefs = new Map<number, Vec2>();
  /** L'action proposée à côté du personnage. */
  let beside: Box | null = null;
  /** Les habitants menacés, à l'écran : aucune étiquette ne reste sur eux. */
  let held: Box[] = [];
  let pass = 0;
  let lastText = 0;
  let rem = 16;

  /**
   * La caméra est orthographique : quatre projections par image donnent la position de tous les points,
   * hors champ compris.
   */
  const lens = { tx: 0, tz: 0, ox: 0, oy: 0, xx: 0, xy: 0, zx: 0, zy: 0, h: 0 };
  function aim(): void {
    const { renderer } = store.api;
    const t = renderer.cameraTarget();
    const o = renderer.project(t, 0), x = renderer.project({ x: t.x + 2, z: t.z }, 0);
    const z = renderer.project({ x: t.x, z: t.z + 2 }, 0), up = renderer.project(t, 2);
    if (!o || !x || !z || !up) return;
    Object.assign(lens, {
      tx: t.x, tz: t.z, ox: o.x, oy: o.y, xx: (x.x - o.x) / 2, xy: (x.y - o.y) / 2,
      zx: (z.x - o.x) / 2, zy: (z.y - o.y) / 2, h: (up.y - o.y) / 2,
    });
  }
  /** Écart en pixels avec le point visé par la caméra. */
  const offX = (p: Vec2) => (p.x - lens.tx) * lens.xx + (p.z - lens.tz) * lens.zx;
  const offY = (p: Vec2, height: number) => (p.x - lens.tx) * lens.xy + (p.z - lens.tz) * lens.zy + height * lens.h;

  /** `html` ne contient que des nombres, des icônes, des textes fixes ou passés par `safe`. `w` et `h` en rem. */
  function tag(key: string, cls: string, pos: Vec2, height: number, w: number, h: number, html: () => string, refresh: boolean, place?: Place): Tag {
    let t = tags.get(key);
    if (!t) {
      const el = document.createElement('div');
      const line = document.createElement('u');
      const body = document.createElement('div');
      el.append(line, body);
      layer.append(el);
      t = { el, body, line, html: '', cls: '', seen: 0, x: 0, y: 0, w, h, goal: 0, lift: 0, drawn: 0, idle: 0, rank: -1, fresh: true, hidden: false, side: 0, under: false, away: 0 };
      tags.set(key, t);
      if (place) {
        const made = t;
        el.addEventListener('pointerdown', (e) => {
          if (e.button === 0) { store.sound('clic'); store.api.renderer.focusOn(made.place!.pos); }
          if (e.button === 2) sendTo(made.place!, e.shiftKey);
        });
      }
      order.push(t);
      refresh = true;
    }
    t.seen = pass;
    t.place = place;
    if (refresh) {
      const next = tiedHtml(html());
      if (next !== t.html) t.body.innerHTML = t.html = next;
      if (t.cls !== cls) { t.el.className = t.cls = cls; t.hidden = false; t.el.classList.toggle('sous', t.under); }
      t.w = w;
      t.h = h;
    }
    t.x = lens.ox + offX(pos);
    t.y = lens.oy + offY(pos, height);
    return t;
  }
  /** L'écarte vers l'extérieur du groupe, pour que les debout gardent la place au-dessus de lui. Le côté choisi ne change plus. */
  function aside(t: Tag, u: Unit, squad: Unit[]): void {
    if (!t.side) {
      const close = squad.filter((o) => o !== u && isActive(o) && o.vehicleId === null && Math.hypot(o.pos.x - u.pos.x, o.pos.z - u.pos.z) < CROWDED);
      if (!close.length) return;
      t.side = close.reduce((sum, o) => sum + offX(o.pos) - offX(u.pos), 0) > 0 ? -1 : 1;
    }
    t.x += t.side * (t.w / 2 + 1.1) * rem;
  }

  /** Maison observée, ou déjà connue et toute proche : ce qu'on en sait, et l'avancée de l'observation. */
  function watched(s: GameState, me: Unit, refresh: boolean): void {
    const { active, scoutingId } = s.homes;
    if (active?.enteredBy) return;
    const gap = (h: { doorOutside: Vec2 }) => Math.hypot(h.doorOutside.x - me.pos.x, h.doorOutside.z - me.pos.z);
    // Dans un immeuble, seulement les logements de l'étage.
    const { map } = store.api, open = isUpstairs(me.pos) ? sheetOf(s, map) : null;
    const homes = open ? open.plan.flats.filter((f) => f.open).map((f) => f.home) : isUpstairs(me.pos) ? [] : streetHomesOf(map);
    const home = homeById(map, scoutingId)
      ?? homes.filter((h) => homeState(s, h.id).scouted > 0 && gap(h) < HOME_NEAR).sort((a, b) => gap(a) - gap(b))[0];
    if (!home) return;
    const on = home.id === scoutingId, who = open && nameAt(s, open.tower, home.id);
    const t = tag('maison', 'tag-maison', home.doorOutside, 3.7, 13, on ? 3 : 2.3, () => {
      const f = homeFacts(s, home.id)!, some = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;
      const facts = [
        f.present ? (f.present.length ? `${some(f.present.length, 'personne')} dedans` : 'Personne dedans') : f.residents && some(f.residents.length, 'habitant'),
        emptyText(f.empty),
        f.alarm === null ? null : f.alarm ? 'alarme' : 'pas d\'alarme',
        f.loot && `${money(f.loot.value[0])} à ${money(f.loot.value[1])}${f.loot.safe ? ', coffre' : ''}`,
      ].filter(Boolean);
      const seen = Math.round(f.scouted * 100);
      return `<b>${(isFlat(home.id) ? FLAT_NAMES : HOME_NAMES)[home.level]}${who ? `, ${safe(who)}` : ''}${on ? ` ${seen} %` : ''}</b>${on ? `<span><i style="transform:scaleX(${f.scouted.toFixed(2)})"></i></span>` : ''}<small>${facts.join(', ') || (on ? 'Tu observes' : 'À observer encore')}</small>`;
    }, refresh);
    // À la porte, elle tomberait sur l'invite de la touche « Agir ».
    t.clear = true;
  }
  /**
   * Prendre une rue. À moins de 12 m d'une zone, ce qu'il faut faire, posé sur elle ; pendant la prise, l'avancée au-dessus.
   * En pause, le panneau du lieu dit déjà comment. Rend la rue dont il parle.
   */
  function turf(s: GameState, m: MissionState, me: Unit | null, direct: boolean, squad: Unit[], refresh: boolean): string | null {
    const taking = m.kind === 'prise' && m.sortie !== null && m.captureZone !== null;
    const zones = store.api.map.streets;
    const gap = (r: CellRect) => Math.min(...(direct && me ? [me] : squad).filter(isActive).map((u) => rectDistance(u.pos, r)));
    let streetId = taking ? m.streetId : null, text = '', more = '', bar: number | null = null;
    if (!taking && direct && me && isActive(me) && strolling(m)) {
      const near = nearby(s).all.filter((p) => p.kind === 'rue' && !isThreat(s, p) && canTake(s, p.streetId))
        .map((p) => ({ id: p.streetId, d: gap(zones[p.streetId].captureZone) })).sort((a, b) => a.d - b.d)[0];
      if (near && near.d <= ZONE_NEAR + (tags.has('zone') ? ZONE_HOLD : 0)) streetId = near.id;
      text = `Entre${me.vehicleId === null ? '' : ' à pied'} pour prendre la rue, ${MISSIONS.prise.holdTime} s à tenir`;
      const extra = streetId ? crowdMen(s, streetId) : 0;
      if (extra) more = `Vous êtes nombreux : ${extra} ennemis de plus`;
    }
    // Plus personne debout : « reviens » n'aurait pas de sens.
    if (!streetId || !squad.some(isActive)) return null;
    const zone = zones[streetId].captureZone, { x, z } = rectCenter(zone);
    if (taking) {
      const held = Number(m.memo.tenue ?? 0), inside = squad.filter((u) => isActive(u) && inRect(u.pos, zone));
      text = !inside.length ? 'Reviens dans la zone' : inside.every((u) => u.vehicleId !== null) ? 'Descends pour tenir la zone'
        : typeof m.memo.chef === 'string' ? `${m.memo.chef} tient encore la rue : mets-le à terre` : m.memo.dispute === true ? 'Chasse le gang de la zone'
        : `Tiens encore ${Math.max(1, Math.ceil(MISSIONS.prise.holdTime - held))} s`;
      bar = Math.min(1, held / MISSIONS.prise.holdTime);
    }
    // Pendant la prise il est dedans : le coin du haut de l'écran le laisse voir.
    const corners = [[zone.cx, zone.cz], [zone.cx + zone.w, zone.cz], [zone.cx, zone.cz + zone.d], [zone.cx + zone.w, zone.cz + zone.d]].map(([cx, cz]) => ({ x: cx!, z: cz! }));
    const pos = taking ? corners.reduce((a, b) => (offY(b, 0) < offY(a, 0) ? b : a)) : { x, z };
    const w = Math.max(text.length, more.length) * 0.5 + 0.9;
    const t = tag('zone', 'tag-lieu zone', pos, 0.2, w, (bar === null ? 1.45 : 1.85) + (more ? 1.3 : 0),
      () => text + (more && `<b>${more}</b>`) + (bar === null ? '' : `<span><i style="transform:scaleX(${bar.toFixed(2)})"></i></span>`), refresh);
    t.clear = true;
    if (gap(zone) <= ZONE_NEAR + ZONE_HOLD) {
      const half = (w / 2 + 0.6) * rem;
      t.x = Math.min(innerWidth - half, Math.max(half, t.x));
      t.y = Math.min(innerHeight - 2 * rem, Math.max(7 * rem, t.y));
    }
    return streetId;
  }
  const slotOf = (b: Box): Slot => ({ x: (b.l + b.r) / 2, y: b.b, w: (b.r - b.l) / rem, h: (b.b - b.t) / rem, goal: 0 });
  /** Première hauteur libre à partir de `from`, au-dessus des étiquettes déjà placées. */
  function climb(t: Slot, placed: readonly Slot[], count: number, from: number): number {
    let y = t.y - from;
    for (let again = true, guard = 0; again && guard < 24; guard++) {
      again = false;
      for (let j = 0; j < count; j++) {
        const p = placed[j]!;
        const py = p.y - p.goal;
        if (Math.abs(t.x - p.x) >= ((t.w + p.w) / 2) * rem + 2) continue;
        if (y - t.h * rem >= py + 2 || y <= py - p.h * rem - 2) continue;
        y = py - p.h * rem - 3;
        again = true;
      }
    }
    return t.y - y;
  }
  /** La voiture où il est, à l'écran : carrosserie, centre, et pixels par mètre. Null à pied et sous les ordres. */
  let car: { box: Box; x: number; y: number; metre: number; speed: number } | null = null;
  function carOf(s: GameState, me: Unit | null, alpha: number): typeof car {
    const v = me && s.traffic.vehicles.find((o) => o.id === me.vehicleId);
    if (!v) return null;
    const box = carArea(v, alpha);
    return { box, x: (box.l + box.r) / 2, y: (box.t + box.b) / 2, metre: Math.hypot(lens.xx, lens.zx) || 1, speed: Math.hypot(v.speed, v.slip ?? 0) };
  }
  /** Ce qui se lit sans se poser ailleurs : un homme, un ennemi, une consigne. Le reste s'efface près de la voiture. */
  const stays = (t: Tag): boolean => t.clear === true || t.cls.startsWith('tag-homme') || t.cls.startsWith('tag-ennemi') || t.cls.startsWith('tag-chef');
  function makeWay(t: Tag, area: Box, realDt: number): void {
    let near = false;
    if (car && !stays(t)) {
      const street = t.place?.kind === 'rue', b = street ? { l: car.x, r: car.x, t: car.y, b: car.y } : car.box;
      const gap = Math.hypot(Math.max(0, area.l - b.r, b.l - area.r), Math.max(0, area.t - b.b, b.t - area.b)) / car.metre;
      const ahead = car.speed * CAR_AHEAD;
      near = gap < (street ? Math.max(CAR_STREET, 3.5 + ahead) : CAR_GAP + ahead) + (t.under ? CAR_MORE : 0);
    }
    t.away = near ? 0 : t.away + realDt;
    const under = near || (t.under && car !== null && t.away < CAR_WAIT);
    if (under !== t.under) t.el.classList.toggle('sous', t.under = under);
  }
  /** La consigne de la rue ne se superpose à rien de l'écran : sous les panneaux du haut, au-dessus de ceux du bas. */
  function clearOf(x: number, foot: number, w: number, h: number): number {
    const gap = 0.4 * rem, boxes = top ? [top, ...panels] : panels;
    for (let again = true, guard = 0; again && guard < 6; guard++) {
      again = false;
      for (const b of boxes) {
        if (x + w / 2 + gap <= b.l || x - w / 2 - gap >= b.r || foot + gap <= b.t || foot - h - gap >= b.b) continue;
        foot = b.t + b.b < innerHeight ? b.b + gap + h + 1 : b.t - gap - 1;
        again = true;
      }
    }
    return foot;
  }
  /** Empile les étiquettes qui se couvriraient : la plus basse reste en place, les autres montent. */
  function spread(realDt: number, me: Unit | null): void {
    zoneBox = null;
    const solid: Slot[] = beside ? [slotOf(beside)] : [];
    if (me) solid.push({ x: lens.ox + offX(me.pos), y: lens.oy + offY(me.pos, -0.2), w: (Math.abs(lens.h) / rem) * 1.1, h: (Math.abs(lens.h) / rem) * 2.3, goal: 0 });
    if (car) solid.push(slotOf(car.box));
    order = order.filter((t) => t.seen === pass);
    // Tri par insertion : deux voisines n'échangent leur place qu'avec un écart net.
    for (let i = 1; i < order.length; i++) {
      for (let j = i; j > 0 && order[j]!.y > order[j - 1]!.y + (order[j]!.fresh ? 0 : 1.6 * rem); j--) {
        const swap = order[j]!;
        order[j] = order[j - 1]!;
        order[j - 1] = swap;
      }
    }
    const ease = 1 - Math.exp(-realDt * 14);
    for (let i = 0; i < order.length; i++) {
      const t = order[i]!;
      // Elle garde sa hauteur tant que la place est libre, et ne redescend qu'après un moment sans gêne.
      const over = t.clear || (car !== null && t.cls.startsWith('tag-homme'));
      const around = over ? [...solid, ...order.slice(0, i)] : order, count = over ? around.length : i;
      const low = climb(t, around, count, 0);
      if (low < t.goal - 1) t.idle += realDt; else t.idle = 0;
      if (t.idle > SETTLE || t.fresh) { t.goal = low; t.idle = 0; } else t.goal = climb(t, around, count, t.goal);
      t.lift = t.fresh ? t.goal : t.lift + (t.goal - t.lift) * ease;
      t.fresh = false;
      t.el.style.transform = `translate(${t.x.toFixed(1)}px, ${(t.y - t.lift).toFixed(1)}px) translate(-50%, -100%)`;
      const half = (t.w / 2) * rem;
      let foot = t.y - t.lift;
      if (t.cls.endsWith(' zone')) {
        foot = clearOf(t.x, foot, t.w * rem, t.h * rem);
        t.el.style.transform = `translate(${t.x.toFixed(1)}px, ${foot.toFixed(1)}px) translate(-50%, -100%)`;
      }
      const area = { l: t.x - half, r: t.x + half, t: foot - t.h * rem, b: foot };
      const hidden = held.some((b) => common(area, b) > 0);
      if (t.cls.endsWith(' zone')) zoneBox = area;
      makeWay(t, area, realDt);
      if (hidden !== t.hidden) t.el.classList.toggle('efface', t.hidden = hidden);
      const drawn = t.lift > 3 ? Math.round(t.lift) : 0;
      if (drawn !== t.drawn) t.line.style.transform = `scaleY(${t.drawn = drawn})`;
      if (t.rank !== i) t.el.style.zIndex = String(200 - (t.rank = i));
    }
  }

  // --- Flèches ---------------------------------------------------------------------

  /** Panneaux à éviter, en pixels. Le haut du centre est toujours réservé aux annonces. */
  function measure(): void {
    rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    panels = [{ l: innerWidth / 2 - 12 * rem, r: innerWidth / 2 + 12 * rem, t: 0, b: 5 * rem }];
    for (const el of root.querySelectorAll('.hud-equipe, .hud-mission > *, .mini, .coin > *, .nouvelles, .ordres-barre, .sur-place, .haut, .perso-etat, .perso-notes, .perso .guide, .perso-terre')) {
      const r = el.getBoundingClientRect();
      if (r.width && r.height) panels.push({ l: r.left, t: r.top, r: r.right, b: r.bottom, through: el.matches('.mini[data-perce]') });
    }
    const near = root.querySelector('.pres[data-hud]')?.getBoundingClientRect();
    beside = near?.width && near.height ? { l: near.left, t: near.top, r: near.right, b: near.bottom } : null;
  }
  /** Un ennemi en vue, près du joueur et sous un panneau : la petite carte s'efface presque, les autres pâlissent. Un mort ne compte pas. */
  function pierce(m: MissionState, me: Unit | null, now: number): void {
    const metre = Math.abs(lens.h), foes: Box[] = [];
    if (me) for (const u of m.units) {
      if ((u.faction !== 'gang' && u.faction !== 'police') || u.life !== 'actif' || !u.visible || Math.hypot(u.pos.x - me.pos.x, u.pos.z - me.pos.z) > COMBAT.vision.range) continue;
      const x = lens.ox + offX(u.pos), y = lens.oy + offY(u.pos, 0);
      foes.push({ l: x - metre * 0.6, r: x + metre * 0.6, t: y - metre * 2, b: y + metre * 0.3 });
    }
    for (const el of covering.keys()) if (!el.isConnected) covering.delete(el);
    for (const el of root.querySelectorAll(VEILS)) {
      const r = el.getBoundingClientRect();
      if (r.width && foes.some((f) => f.r > r.left && f.l < r.right && f.b > r.top && f.t < r.bottom)) covering.set(el, now);
      el.toggleAttribute('data-perce', now - (covering.get(el) ?? -Infinity) < THROUGH);
    }
  }
  function readTop(): void {
    const r = root.querySelector('.haut')?.getBoundingClientRect();
    top = r?.width && r.height ? { l: r.left, t: 0, r: r.right, b: r.bottom } : null;
  }
  /** Part du trajet centre -> cible où l'on entre dans le rectangle, 1 si on ne le touche pas. */
  function entry(dx: number, dy: number, b: Box): number {
    let from = 0, to = 1;
    for (const [d, lo, hi] of [[dx, b.l, b.r], [dy, b.t, b.b]] as const) {
      if (Math.abs(d) < 1e-6) {
        if (lo >= 0 || hi <= 0) return 1;
        continue;
      }
      from = Math.max(from, Math.min(lo / d, hi / d));
      to = Math.min(to, Math.max(lo / d, hi / d));
    }
    return from < to ? from : 1;
  }
  /** Largeur d'un nom dans la police des étiquettes de bord, en rem. */
  const widths = new Map<string, number>();
  let pen: CanvasRenderingContext2D | null = null;
  function wide(text: string): number {
    let w = widths.get(text);
    if (w === undefined) {
      pen ??= document.createElement('canvas').getContext('2d')!;
      pen.font = '600 100px "Barlow Condensed", "Arial Narrow", sans-serif';
      widths.set(text, w = pen.measureText(text).width / 100);
    }
    return w;
  }
  /** Distance arrondie, qui n'hésite pas entre deux nombres. */
  function distance(m: Mark, squad: Unit[]): number {
    const self = m.key.startsWith('h') ? Number(m.key.slice(1)) : null;
    let d = Infinity;
    for (const u of squad) if (isActive(u) && u.id !== self) d = Math.min(d, Math.hypot(u.pos.x - m.pos.x, u.pos.z - m.pos.z));
    if (d === Infinity) return 0;
    const before = meters.get(m.key);
    const shown = before !== undefined && Math.abs(before - d) < 0.8 ? before : Math.round(d);
    meters.set(m.key, shown);
    return shown;
  }
  function point(marks: Mark[], squad: Unit[], refresh: boolean, realDt: number): void {
    const cx = innerWidth / 2, cy = innerHeight / 2;
    const taken: Box[] = [];
    // La consigne de la zone se lit pendant le combat : aucune flèche ne se pose dessus.
    const walls: Panel[] = zoneBox ? [...panels, zoneBox] : panels;
    const ease = 1 - Math.exp(-realDt * 12);
    let count = 0, names = 0;
    for (const m of marks) {
      if (count >= MAX_ARROWS) break;
      const dx = offX(m.pos), dy = offY(m.pos, m.height);
      let a = arrows.get(m.key);
      // Une flèche affichée attend que sa cible soit franchement visible pour s'effacer.
      const inset = a ? 26 : 0;
      const x = cx + dx, y = cy + dy;
      const seen = x > inset && x < innerWidth - inset && y > inset && y < innerHeight - inset
        && !panels.some((p) => !p.through && x > p.l - inset && x < p.r + inset && y > p.t - inset && y < p.b + inset);
      if (seen) continue;
      count++;
      const named = m.named === true && names < MAX_NAMES;
      if (named) names++;
      // L'icône, la virgule et la distance prennent toujours la même place : l'étiquette ne tremble pas en marchant.
      const size = named ? Math.min(LONG_NAME, wide(m.label)) + (m.far !== undefined && m.far >= 1000 ? 4.9 : 4.4) : m.width;
      const w = size * rem, hgt = 1.3 * rem;
      const hw = w / 2 + 1 * rem, hh = hgt / 2 + 1 * rem;
      let t = Math.min(1, (cx - hw) / Math.max(1e-6, Math.abs(dx)), (cy - hh) / Math.max(1e-6, Math.abs(dy)));
      const around = (b: Box): Box => ({ l: b.l - cx - hw, r: b.r - cx + hw, t: b.t - cy - hh, b: b.b - cy + hh });
      for (const p of walls) t = Math.min(t, entry(dx, dy, around(p)));
      for (const p of taken) t = Math.min(t, entry(dx, dy, around(p)));
      const gx = cx + dx * t, gy = cy + dy * t;
      taken.push({ l: gx - w / 2 - 3, r: gx + w / 2 + 3, t: gy - hgt / 2 - 3, b: gy + hgt / 2 + 3 });

      if (!a) {
        const el = document.createElement('button');
        el.type = 'button';
        const tip = document.createElement('i');
        const body = document.createElement('span');
        el.append(tip, body);
        const made: Arrow = { el, body, tip, html: '', x: gx, y: gy, pos: m.pos, seen: 0, fresh: true };
        el.onclick = () => {
          store.sound('clic');
          store.api.renderer.focusOn(made.pos);
        };
        el.oncontextmenu = (e) => { if (made.place) sendTo(made.place, e.shiftKey); };
        edge.append(el);
        arrows.set(m.key, a = made);
      }
      a.seen = pass;
      a.pos = m.pos;
      a.place = m.place;
      if (refresh || a.fresh) {
        const far = m.far ?? distance(m, squad);
        const next = tiedHtml(`${svg(m.icon)}${named ? `<span>${safe(m.label)}${far ? ',' : ''}</span>` : m.text}${far ? `<b>${m.far === undefined ? `${far} m` : metersText(far)}</b>` : ''}`);
        if (next !== a.html) {
          a.body.innerHTML = a.html = next;
          a.el.setAttribute('aria-label', `${m.label}${far ? `, à ${far} mètres` : ''}. Y amener la vue`);
        }
        const cls = `repere ${m.tone}${m.place?.kind === 'planque' ? ' planque' : ''}`;
        if (a.el.className !== cls) a.el.className = cls;
        if (m.color) a.el.style.setProperty('--camp', m.color); else a.el.style.removeProperty('--camp');
        const across = `${size.toFixed(2)}rem`;
        if (a.el.style.width !== across) a.el.style.width = across;
      }
      a.fresh = false;
      a.x += (gx - a.x) * ease;
      a.y += (gy - a.y) * ease;
      // En glissant autour d'un coin, elle ne doit pas passer sous le panneau.
      const ax = a.x, ay = a.y;
      if (walls.some((p) => ax > p.l - hw && ax < p.r + hw && ay > p.t - hh && ay < p.b + hh)) { a.x = gx; a.y = gy; }
      a.el.style.transform = `translate(${Math.round(a.x)}px, ${Math.round(a.y)}px) translate(-50%, -50%)`;
      const len = Math.max(1, Math.hypot(dx, dy)), ux = Math.abs(dx) / len, uy = Math.abs(dy) / len;
      const reach = Math.min((w / 2 + (TIP * ux + TIP_SIDE * uy) * rem) / Math.max(1e-6, Math.abs(dx)), (hgt / 2 + (TIP * uy + TIP_SIDE * ux) * rem) / Math.max(1e-6, Math.abs(dy)));
      a.tip.style.transform = `translate(${(dx * reach).toFixed(1)}px, ${(dy * reach).toFixed(1)}px) rotate(${Math.atan2(dy, dx).toFixed(3)}rad)`;
    }
    for (const [key, a] of arrows) {
      if (a.seen !== pass) { a.el.remove(); arrows.delete(key); meters.delete(key); }
    }
  }

  const at = (u: Unit, alpha: number): Vec2 => ({
    x: u.prevPos.x + (u.pos.x - u.prevPos.x) * alpha, z: u.prevPos.z + (u.pos.z - u.prevPos.z) * alpha,
  });
  const life = (u: Unit) => `<span><i style="transform:scaleX(${Math.max(0, u.hp / u.stats.maxHp).toFixed(2)})"></i></span>`;

  /**
   * Le chef de la rue, une fois le combat engagé : là où il est tant qu'on le voit, sinon là où on l'a vu en dernier. La consigne
   * « mets-le à terre » dit qu'il ne reste que lui : on sait alors où il est.
   */
  function chiefOf(m: MissionState, alpha: number): { u: Unit; pos: Vec2; color: string; icon: IconId } | null {
    const u = m.units.find((x) => x.faction === 'gang' && x.gang !== null && x.life === 'actif' && x.enemy !== null && ENEMIES[x.enemy].boss && (x.ai?.memo.engage === true || x.ai?.mode === 'combat'));
    if (!u) return null;
    if (u.visible || m.memo.chef === u.name) chiefs.set(u.id, { ...at(u, alpha) });
    const pos = chiefs.get(u.id);
    return pos ? { u, pos, color: GANG_COLORS[u.gang!], icon: CRESTS[GANGS[u.gang!].crest]! } : null;
  }

  /** La voiture d'un gang qui amène des renforts, tant qu'ils sont à bord. Repartie sans les déposer, elle ne compte plus. */
  function backupCar(s: GameState, m: MissionState, alpha: number): { pos: Vec2; top: number; name: string; color: string; id: number } | null {
    for (const v of s.traffic.vehicles) {
      if (v.role !== 'gang' || (callStatus(s, v.id) ?? 'repart') === 'repart') continue;
      const gang = m.units.find((u) => u.vehicleId === v.id && u.faction === 'gang' && isActive(u))?.gang;
      if (!gang) continue;
      const pos = { x: v.prevPos.x + (v.pos.x - v.prevPos.x) * alpha, z: v.prevPos.z + (v.pos.z - v.prevPos.z) * alpha };
      return { pos, top: ASSETS[v.model].size[1] + 0.4, name: GANGS[gang].name, color: GANG_COLORS[gang]!, id: v.id };
    }
    return null;
  }

  /** Le but du moment : l'épicerie, puis la caisse, puis la sortie ; ou la zone à tenir. */
  function objective(m: MissionState, squad: Unit[]): Mark | null {
    const { heist } = store.api.map;
    const standing = squad.filter(isActive);
    const goal = { tone: 'but', text: '', width: 4, named: true };
    if (m.kind === 'braquage') {
      const robbed = m.sortie && m.objectives.some((o) => o.id === 'ouvrir_caisse' && o.done);
      if (robbed) {
        return standing.some((u) => inRect(u.pos, heist.interior))
          ? { ...goal, key: 'porte', pos: cellCenter(heist.doors[0]!), height: 2.4, label: 'Sortir', icon: 'fuir' } : null;
      }
      if (m.stage === 'fuite') {
        return standing.every((u) => inRect(u.pos, m.exitZone)) ? null
          : { ...goal, key: 'sortie', pos: rectCenter(m.exitZone), height: 0.2, label: 'Sortie', icon: 'fuir' };
      }
      return standing.some((u) => inRect(u.pos, heist.interior))
        ? { ...goal, key: 'caisse', pos: cellCenter(heist.registerCell), height: 1.9, label: 'Caisse', icon: 'argent' }
        : { ...goal, key: 'epicerie', pos: cellCenter(heist.doors[0]!), height: 3.4, label: 'Épicerie', icon: 'argent' };
    }
    const stop = nextStop(store.api.getState()!, m);
    if (stop) return { ...goal, key: 'etape', pos: stop.pos, height: m.kind === 'fourgon' ? 3.2 : 2.6, label: stop.label, icon: stop.icon };
    if (m.kind !== 'prise' || !m.captureZone || standing.some((u) => inRect(u.pos, m.captureZone!))) return null;
    return { ...goal, key: 'zone', pos: rectCenter(m.captureZone), height: 0.2, label: 'Zone à tenir', icon: 'jalons' };
  }
  function wanted(s: GameState, m: MissionState, squad: Unit[], goal: Mark | null, alpha: number): Mark[] {
    const out: Mark[] = goal ? [goal] : [], chief = chiefOf(m, alpha);
    if (chief) out.unshift({ key: 'chef', pos: chief.pos, height: 1, tone: 'chef', label: chief.u.name, icon: chief.icon, text: '', width: 4, color: chief.color });
    const car = backupCar(s, m, alpha);
    if (car) out.push({ key: 'renfort', pos: car.pos, height: 1, tone: 'gang', label: `Renforts ${of(car.name)}`, icon: 'volant', text: '', width: 4, color: car.color });
    // En ville, seules la planque et une rue menacée ont une flèche.
    const mark = (p: Place): Mark => {
      const { name, note, icon, tone } = placeLabel(s, p);
      return { key: keyOf(p), pos: p.pos, height: 0.2, tone, label: name, icon, width: note ? 6.4 : 4, text: note, place: p };
    };
    const places = nearby(s).all;
    // Où mène l'itinéraire, avec les mètres de marche ou de route.
    const me = hero(s), aim = goalOf(s, (me ?? squad.find(isActive))?.pos ?? { x: 0, z: 0 });
    if (aim) out.push({ key: 'nav', pos: aim.pos, height: 1.2, tone: 'cap', label: aim.name, icon: 'jalons', text: '', width: 5, far: Math.max(1, Math.round(aim.left)), named: true });
    if (m.kind !== 'defense') out.push(...places.filter((p) => isThreat(s, p)).map(mark));
    const next = firstSteps(s, m);
    // Déjà choisi comme destination : une seule étiquette, celle de l'itinéraire.
    if (next && !(next.kind === 'epicerie' && aim?.buildingId === store.api.map.heist.buildingId)) out.push({ ...mark(next), tone: 'but', named: true });
    const man = (u: Unit, n: number, down: boolean): Mark => ({
      key: `h${u.id}`, pos: at(u, alpha), height: 0.9, tone: down ? 'equipe terre' : 'equipe', icon: down ? 'soigner' : 'sang', width: down ? 6.2 : 4.6,
      label: `${u.name} ${down ? 'à terre' : 'touché'}`,
      text: `<em>${n}</em>${down ? (u.stabilized || u.downTimeLeft === null ? 'stable' : `<b>${clock(u.downTimeLeft)}</b>`) : ''}`,
    });
    const down = squad.map((u, i) => ({ u, n: i + 1 })).filter(({ u }) => u.life === 'a_terre' && u.carriedBy === null)
      .sort((a, b) => (a.u.downTimeLeft ?? 1e3) - (b.u.downTimeLeft ?? 1e3) || a.n - b.n).map(({ u, n }) => man(u, n, true));
    out.push(...down.slice(0, 2));
    arrivals = arrivals.filter((a) => a.until > m.elapsed);
    for (const a of arrivals) {
      // Une seule flèche de renfort à la fois : celle de la voiture, tant qu'elle roule.
      if (car && a.faction === 'gang') continue;
      out.push({ key: a.key, pos: a.pos, height: 1, tone: a.faction, text: '', width: 4,
        label: a.faction === 'police' ? 'Police' : 'Renforts', icon: a.faction === 'police' ? 'gyrophare' : 'hommes' });
    }
    out.push(...down.slice(2));
    out.push(...places.filter((p) => (p.kind === 'planque' && aim?.buildingId !== store.api.map.hideout.buildingId) || (p.kind === 'livraison' && m.kind === 'livraison' && !goal)).map(mark));
    squad.forEach((u, i) => {
      if (isActive(u) && (hits.get(u.id) ?? 0) > m.elapsed) out.push(man(u, i + 1, false));
    });
    return out;
  }

  /** Une phrase importante prend la place d'une autre. false : déjà dite, ou deux importantes parlent déjà. */
  function takeTurn(text: string, now: number): boolean {
    if (now - (said.get(text) ?? -1e9) < SAME_BARK[2]) return false;
    const live = floating.filter((f) => f.bark && f.until > now);
    if (live.length >= MAX_BARKS) {
      const out = live.find((f) => f.bark === 1);
      if (!out) return false;
      out.until = 0;
    }
    said.set(text, now);
    return true;
  }
  /** Sa phrase au bord de l'écran, dans sa direction, sans couvrir ni panneau, ni flèche, ni étiquette. */
  function fromEdge(f: Floating, placed: Slot[]): void {
    const cx = innerWidth / 2, cy = innerHeight / 2, far = innerWidth + innerHeight;
    const dx = Math.cos(f.from!) * far, dy = Math.sin(f.from!) * far, hw = (f.w / 2 + 0.6) * rem, hh = (f.h / 2 + 0.6) * rem;
    const boxes: Box[] = [...panels];
    for (const a of arrows.values()) { const w = a.el.offsetWidth / 2, h = a.el.offsetHeight / 2; boxes.push({ l: a.x - w, r: a.x + w, t: a.y - h, b: a.y + h }); }
    for (const p of placed) boxes.push({ l: p.x - (p.w / 2) * rem, r: p.x + (p.w / 2) * rem, t: p.y - p.goal - p.h * rem, b: p.y - p.goal });
    let t = Math.min((cx - hw) / Math.max(1e-6, Math.abs(dx)), (cy - hh) / Math.max(1e-6, Math.abs(dy)));
    // Reculer devant l'un peut mener sous un autre : on repasse jusqu'à être libre.
    for (let again = true, guard = 0; again && guard < 12; guard++) {
      again = false;
      const x = cx + dx * t, y = cy + dy * t;
      for (const b of boxes) if (x + hw > b.l + 1 && x - hw < b.r - 1 && y + hh > b.t + 1 && y - hh < b.b - 1) {
        const to = entry(dx, dy, { l: b.l - cx - hw, r: b.r - cx + hw, t: b.t - cy - hh, b: b.b - cy + hh });
        if (to < t) { t = to; again = true; }
      }
    }
    f.x = cx + dx * t;
    f.y = cy + dy * t + (f.h / 2) * rem;
    f.goal = 0;
    f.el.style.visibility = 'visible';
    f.el.style.transform = `translate(${f.x.toFixed(1)}px, ${f.y.toFixed(1)}px) translate(-50%, -100%)`;
    placed.push(f);
  }
  function speak(text: string, unitId: number | null, pos: Vec2, tone: string, bark: 0 | 1 | 2): void {
    const el = document.createElement('div');
    el.className = `replique ${tone}`;
    el.textContent = tied(text);
    el.style.visibility = 'hidden';
    layer.append(el);
    const now = performance.now();
    if (unitId !== null) for (const f of floating) if (f.unitId === unitId) f.until = 0;
    floating.push({
      el, unitId, pos: { ...pos }, until: now + 1900, born: now, bark,
      x: 0, y: 0, w: el.offsetWidth / rem, h: el.offsetHeight / rem, goal: 0,
    });
  }
  /** Pose les répliques là où elles ne couvrent ni homme, ni étiquette, ni panneau. */
  function talk(m: MissionState, alpha: number, now: number): void {
    floating = floating.filter((f) => {
      if (now <= f.until) return true;
      f.el.remove();
      return false;
    });
    if (!floating.length) return;
    const metre = Math.abs(lens.h) / rem;
    // Place réelle des étiquettes, y compris pendant qu'elles glissent.
    const placed: Slot[] = order.filter((t) => !t.hidden && !t.under).map((t) => ({ x: t.x, y: t.y, w: t.w, h: t.h, goal: t.lift }));
    if (beside) placed.push(slotOf(beside));
    if (car) placed.push(slotOf(car.box));
    for (const u of m.units) {
      if (!u.visible || u.life === 'parti' || u.life === 'mort') continue;
      const p = at(u, alpha), down = u.life === 'a_terre';
      placed.push({ x: lens.ox + offX(p), y: lens.oy + offY(p, -0.2), w: metre * (down ? 2.2 : 1.1), h: metre * (down ? 1 : 2.3), goal: 0 });
    }
    // Les importantes choisissent leur place d'abord.
    for (const f of [...floating].sort((a, b) => b.bark - a.bark || a.born - b.born)) {
      if (f.from !== undefined) { fromEdge(f, placed); continue; }
      const unit = f.unitId === null ? undefined : m.units.find((u) => u.id === f.unitId);
      const pos = unit ? at(unit, alpha) : f.pos;
      f.x = lens.ox + offX(pos);
      f.y = lens.oy + offY(pos, 2.4);
      f.goal = climb(f, placed, placed.length, f.goal);
      const top = f.y - f.goal - f.h * rem, half = (f.w / 2) * rem;
      const clear = f.goal < BARK_REACH * rem && !panels.some((p) => f.x + half > p.l && f.x - half < p.r && f.y - f.goal > p.t && top < p.b);
      f.el.style.visibility = clear ? 'visible' : 'hidden';
      if (!clear) continue;
      placed.push(f);
      f.el.style.transform = `translate(${f.x.toFixed(1)}px, ${(f.y - f.goal).toFixed(1)}px) translate(-50%, -100%)`;
    }
  }

  return {
    say(text: string, unitId: number | null, pos: Vec2, tone = ''): void { speak(text, unitId, pos, tone, 0); },
    /** Phrase criée en combat. Importante, elle prend la place d'une autre ; sinon elle se tait s'il y a déjà du bruit. */
    bark(text: string, unitId: number, pos: Vec2, important: boolean): boolean {
      const now = performance.now();
      const x = innerWidth / 2 + offX(pos), y = innerHeight / 2 + offY(pos, 2);
      if (x < 0 || x > innerWidth || y < 0 || y > innerHeight) return false;
      if (important) {
        if (!takeTurn(text, now)) return false;
      } else {
        const live = floating.filter((f) => f.bark && f.until > now);
        if (now - (said.get(text) ?? -1e9) < SAME_BARK[1] || live.some((f) => f.bark === 1) || live.length >= MAX_BARKS || now - lastMinor < BARK_GAP) return false;
        said.set(text, now);
        lastMinor = now;
      }
      speak(text, unitId, pos, '', important ? 2 : 1);
      return true;
    },
    /** Un chef qu'on entend sans le voir : son nom et son ordre au bord de l'écran, dans sa direction à peu près. */
    shout(text: string, by: Unit): boolean {
      if (!takeTurn(text, performance.now())) return false;
      const from = Math.round(Math.atan2(offY(by.pos, 1), offX(by.pos)) / HEARD) * HEARD;
      speak(`${by.name} : ${text}`, null, by.pos, 'ordre-chef', 2);
      const f = floating.at(-1)!;
      f.from = from;
      f.el.innerHTML = tiedHtml(`<b>${safe(by.name)}</b> ${safe(text)}`);
      if (by.gang) f.el.style.setProperty('--camp', GANG_COLORS[by.gang]!);
      f.w = f.el.offsetWidth / rem;
      return true;
    },
    /** Un homme de l'équipe vient d'être touché. */
    hit(unitId: number, mission: MissionState): void { hits.set(unitId, mission.elapsed + HIT_TIME); },
    /** Des renforts viennent d'entrer. L'événement ne donne qu'un côté : les derniers arrivés donnent les autres. */
    arrive(faction: 'gang' | 'police', count: number, pos: Vec2, mission: MissionState): void {
      const spots = [pos];
      for (const u of mission.units.filter((x) => x.faction === faction).slice(-count)) {
        if (spots.length < 2 && spots.every((s) => Math.hypot(s.x - u.pos.x, s.z - u.pos.z) > SAME_ENTRY)) spots.push(u.pos);
      }
      spots.forEach((s, i) => arrivals.push({
        key: `a${faction}${mission.elapsed.toFixed(2)}-${i}`, pos: { ...s }, faction, until: mission.elapsed + ARRIVAL_TIME,
      }));
    },
    clear(): void {
      layer.replaceChildren();
      edge.replaceChildren();
      tags.clear();
      arrows.clear();
      hits.clear();
      said.clear();
      lastMinor = -1e9;
      nearLoot.clear();
      chiefs.clear();
      covering.clear();
      for (const el of root.querySelectorAll('[data-perce]')) el.removeAttribute('data-perce');
      meters.clear();
      order = [];
      floating = [];
      arrivals = [];
      comings.clear();
      toldCar = -1;
      lastText = 0;
    },
    /** Une petite flèche sur la porte de l'ascenseur ou l'escalier. */
    coming(by: 'ascenseur' | 'escalier', pos: Vec2, until: number, police: boolean): void {
      const was = comings.get(by);
      comings.set(by, { pos: { ...pos }, icon: by, until: Math.max(until, was?.until ?? 0), police: police || (was?.police ?? false) });
    },
    frame(frame: Frame): void {
      const { mission } = frame.state;
      if (!mission || frame.state.phase !== 'mission') {
        if (tags.size || floating.length || arrows.size) this.clear();
        return;
      }
      pass++;
      const now = performance.now();
      const refresh = now - lastText > 100;
      aim();
      readTop();
      if (refresh) { lastText = now; pierce(mission, isDirectView(frame.state) ? hero(frame.state) : null, now); measure(); }
      const squad = mission.units.filter((u) => u.faction === 'equipe');
      // Personnage au clavier : la souris vise, rien sur la ville ne prend le clic. Les hommes portent leur prénom.
      const direct = isDirectView(frame.state), me = hero(frame.state);
      root.classList.toggle('direct', direct);
      const chief = chiefOf(mission, frame.alpha);
      // Hors de l'écran ou sous un panneau, sa flèche le désigne.
      if (chief && !arrows.has('chef')) {
        const { u, pos, color, icon } = chief;
        const t = tag('chef', `tag-chef ${u.visible ? '' : 'perdu'}`, pos, 2.15, wide(u.name) * 1.3 + 2.5, 1.95, () => `<p>${svg(icon)}<b>${safe(u.name)}</b></p>${life(u)}`, refresh);
        t.clear = true;
        if (t.el.style.getPropertyValue('--camp') !== color) t.el.style.setProperty('--camp', color);
        const half = (t.w / 2 + 0.4) * rem;
        t.x = Math.min(innerWidth - half, Math.max(half, t.x));
        t.y = Math.max((t.h + 0.4) * rem, t.y);
      }
      for (const u of mission.units) {
        if (direct && u === me) continue;
        if (chief?.u === u) continue;
        if (u.life === 'parti' || u.life === 'mort' || !u.visible) continue;
        // À bord, c'est la voiture qui porte l'étiquette.
        if (u.vehicleId !== null && u.life === 'actif') continue;
        if (u.faction === 'equipe') {
          const n = direct ? u.name.split(' ')[0]! : u === me ? 'Toi' : squad.indexOf(u) + 1;
          const wide = typeof n === 'string' ? n.length * 0.5 : 0;
          const on = (!frame.view.selectedUnitIds.length && u === me) || frame.view.selectedUnitIds.includes(u.id);
          if (u.life === 'a_terre') {
            const timed = !u.stabilized && u.downTimeLeft !== null;
            const t = tag(`u${u.id}`, `tag-homme terre ${tags.get(`u${u.id}`)?.side ? 'cote' : ''} ${u.stabilized ? 'stable' : ''}`, at(u, frame.alpha), 1, (timed ? (u.vehicleId !== null ? 11 : 4) : 6) + wide, 1.2,
              () => `${svg('soigner')}<b>${n}</b> ${timed ? clock(u.downTimeLeft!) + (u.vehicleId !== null ? ' arrêté en voiture' : '') : 'stabilisé'}`, refresh);
            aside(t, u, squad);
          } else {
            // Pleine vie : le numéro suffit. Étroites, les étiquettes d'une équipe groupée s'empilent moins.
            const hurt = u.hp < u.stats.maxHp;
            tag(`u${u.id}`, `tag-homme ${on ? 'choisi' : ''}`, at(u, frame.alpha), 2.05, Math.max(hurt ? 1.8 : 0.9, wide + 0.4), hurt ? 1.25 : 0.95,
              () => `<b>${n}</b>${hurt ? life(u) : ''}`, refresh).side = 0;
          }
        } else if (u.memo.rendezvous !== undefined && u.life === 'actif' && me && isUpstairs(me.pos) === isUpstairs(u.pos) && (isUpstairs(me.pos) || Math.hypot(u.pos.x - me.pos.x, u.pos.z - me.pos.z) < MEET)) {
          // Celui qui l'attend : son nom, dans le même lieu ou tout près.
          const who = contactById(frame.state, String(u.memo.rendezvous)), name = who ? shortNameOf(frame.state, who) : u.name;
          tag(`u${u.id}`, 'tag-homme attend', at(u, frame.alpha), 2.05, wide(name) + 0.4, 0.95, () => `<b>${safe(name)}</b>`, refresh).side = 0;
        } else if (u.life === 'actif' && u.faction !== 'civil' && (u.hp < u.stats.maxHp || frame.view.hoveredUnitId === u.id)) {
          tag(`u${u.id}`, `tag-ennemi ${u.faction}`, at(u, frame.alpha), 2.05, 1.8, 0.2, () => life(u), refresh);
        }
      }
      const goal = objective(mission, squad);
      // Dans un immeuble, la rue n'est pas à l'écran : ni ses voitures, ni ses lieux, ni ses flèches.
      const up = me !== null && isUpstairs(me.pos);
      for (const v of up ? [] : frame.state.traffic.vehicles) {
        // Le fourgon blindé ne se montre que si l'équipe en est assez près pour le voir, donc jamais de l'intérieur d'une maison.
        if (v.role === 'fourgon_blinde' && !frame.state.homes.active?.enteredBy && v.mode !== 'epave' && !(goal?.key === 'etape' && mission.kind === 'fourgon')
          && squad.some((u) => isActive(u) && Math.hypot(u.pos.x - v.pos.x, u.pos.z - v.pos.z) < NOTICE)) {
          if (toldVan !== v.id && mission.kind === 'sortie') { toldVan = v.id; store.toast('Fourgon blindé en vue : barre-lui la route, à deux ou en voiture', 'bon'); }
          tag(`v${v.id}`, 'tag-lieu coup', v.pos, ASSETS[v.model].size[1] + 0.4, 8.6, 1.1, () => `${svg('coffre')}Fourgon blindé`, refresh);
          continue;
        }
        // Au volant, la sienne n'a pas de numéro : tout est à côté de son visage.
        if (v.mode === 'epave' || !isOurs(mission, v) || (direct && me?.vehicleId === v.id)) continue;
        const crew = aboard(mission, v);
        const known = v.wanted && !v.disguised;
        const pos = { x: v.prevPos.x + (v.pos.x - v.prevPos.x) * frame.alpha, z: v.prevPos.z + (v.pos.z - v.prevPos.z) * frame.alpha };
        const on = crew.some((u) => frame.view.selectedUnitIds.includes(u.id));
        // Le butin chargé se dit en clair de près, d'une icône plus loin.
        const loot = vanLoot(v), close = loot !== null && squad.some((u) => isActive(u) && Math.hypot(u.pos.x - v.pos.x, u.pos.z - v.pos.z) < NOTICE);
        tag(`v${v.id}`, `tag-voiture ${on ? 'choisi' : ''} ${crew.length || loot ? '' : 'vide'}`, pos, ASSETS[v.model].size[1] + 0.5, (known ? 2.7 : 1.4) + (close ? 11.5 : loot ? 1.3 : 0), 1.3,
          () => `${known ? `<em>${svg('gyrophare')}</em>` : ''}<b>${crew.length || svg('monter')}</b>${loot ? svg('stock') : ''}${close ? '<small>Butin dedans, ramène-la</small>' : ''}`, refresh);
      }
      for (const c of mission.containers) {
        if (c.opened) continue;
        if (up && unitById(frame.state, c.unitId)?.pos.level !== me!.pos.level) continue;
        const pos = (c.kind === 'corps' ? unitById(frame.state, c.unitId)?.pos : null) ?? cellCenter(c.cell);
        if (refresh) {
          const reach = nearLoot.has(c.id) ? NEAR + 1 : NEAR;
          if (squad.some((u) => isActive(u) && Math.hypot(u.pos.x - pos.x, u.pos.z - pos.z) < reach)) nearLoot.add(c.id);
          else nearLoot.delete(c.id);
        }
        const near = nearLoot.has(c.id), busy = c.progress > 0;
        const size = near ? 1.2 : 0.85;
        tag(`c${c.id}`, `tag-butin ${near ? 'pres' : ''}`, pos, LOOT[c.kind].height, busy ? 1.8 : size, size + (busy ? 0.3 : 0),
          () => svg(LOOT[c.kind].icon) + (busy ? `<span><i style="transform:scaleX(${c.progress.toFixed(2)})"></i></span>` : ''), refresh);
      }
      const place = (key: string, cls: string, pos: Vec2, height: number, text: string, icon: IconId) =>
        tag(key, `tag-lieu ${cls}`, pos, height, text.length * 0.53 + 1.3, 1.1, () => svg(icon) + safe(text), refresh);
      const taken = up ? null : turf(frame.state, mission, me, direct, squad, refresh);
      // La caisse a déjà son icône de butin ; en ville, la zone à prendre a sa consigne.
      if (goal && goal.key !== 'caisse' && goal.key !== 'sortie' && !(goal.key === 'zone' && mission.sortie)) place(goal.key, 'but', goal.pos, goal.height, goal.label, goal.icon);
      const home = squad.some((u) => isActive(u) && inRect(u.pos, mission.exitZone));
      if (!mission.sortie && !home && (mission.stage === 'fuite' || mission.kind === 'braquage')) {
        place('sortie', mission.stage === 'fuite' ? 'presse' : '', rectCenter(mission.exitZone), 0.2, 'Sortie', 'fuir');
      }
      // Pendant une action, un clic droit vise le sol : une étiquette posée sur la caisse ne doit pas renvoyer l'équipe dehors.
      layer.classList.toggle('vise', frame.view.pendingOrder !== null || frame.view.selectionBox !== null || (mission.sortie?.actionStartedAt ?? null) !== null);
      const here = nearby(frame.state);
      for (const p of up ? [] : here.all) {
        // Celui où l'on se trouve a déjà son panneau.
        // Une flèche affichée le désigne déjà.
        if ((here.main && keyOf(here.main) === keyOf(p) && !(direct && p.kind === 'rue')) || arrows.has(keyOf(p))) continue;
        if (p.kind === 'rue' && p.streetId === taken) continue;
        // Le but de l'action en cours a déjà son étiquette.
        if (p.kind === 'epicerie' && goal && (goal.key === 'epicerie' || goal.key === 'porte')) continue;
        if (p.kind === 'rue' && mission.sortie?.actionStartedAt != null && p.streetId === mission.streetId && mission.kind !== 'braquage') continue;
        // L'épicerie a déjà son étiquette ; son commerce n'en prend une que s'il appelle.
        if (p.kind === 'commerce' && p.ref === 'epicerie' && frame.state.shops.epicerie.callUntil === null) continue;
        if (p.kind === 'site' && mission.kind === siteKind(p.ref!)) continue;
        if (p.kind === 'livraison' && goal?.key === 'etape') continue;
        const { name, note, icon, tone, height } = placeLabel(frame.state, p);
        if (p.kind === 'commerce' && !note && !squad.some((u) => isActive(u) && Math.hypot(u.pos.x - p.pos.x, u.pos.z - p.pos.z) < SHOP_NEAR)) continue;
        const x = innerWidth / 2 + offX(p.pos), y = innerHeight / 2 + offY(p.pos, height);
        const w = (name.length + note.length) * 0.5 + (note ? 1.9 : 1.3), half = (w / 2) * rem;
        if (x < -60 || x > innerWidth + 60 || y < -40 || y > innerHeight + 60) continue;
        // Ni sous un panneau, ni à moitié caché.
        if (panels.some((b) => x + half > b.l && x - half < b.r && y > b.t && y - 1.1 * rem < b.b)) continue;
        tag(keyOf(p), `tag-lieu ville ${tone}`, p.pos, height, w, 1.1,
          () => `${svg(icon)}${name}${note ? `<b>${note}</b>` : ''}`, refresh, p);
      }
      if (me && isActive(me)) watched(frame.state, me, refresh);
      const marks = wanted(frame.state, mission, squad, goal, frame.alpha).filter((m) => !up || m.key.startsWith('h'));
      for (const [by, c] of comings) {
        if (frame.state.time.now >= c.until || c.pos.level !== me?.pos.level) { comings.delete(by); continue; }
        const tone = c.police ? 'police' : 'cap', html = `${svg(c.icon)}<b class="vers"></b>`;
        // Hors champ, la flèche du bord de l'écran montre le côté.
        marks.unshift({ key: `passage:${by}`, pos: c.pos, height: 2.4, tone, label: by === 'ascenseur' ? 'Ascenseur' : 'Escalier', icon: c.icon, text: '', width: 3 });
        if (!arrows.has(`passage:${by}`)) tag(`passage:${by}`, `tag-lieu passage ${tone}`, c.pos, 2.4, 2.4, 1.1, () => html, refresh);
      }
      const course = marks.find((x) => x.key === 'nav');
      // Elle a une flèche quand elle est hors champ, son nom quand on la voit.
      if (course && !arrows.has('nav')) place('nav', 'cap', course.pos, 3.4, course.label, course.icon);
      const ride = backupCar(frame.state, mission, frame.alpha);
      if (ride && toldCar !== ride.id) {
        toldCar = ride.id;
        // Derrière un homme à terre ou la police, devant le reste. Garée, elle n'est plus une nouvelle.
        store.announce(agree(ride.name, 'envoie une voiture', 'envoient une voiture'), '', 'gang', 2.5, () => {
          const s = store.api.getState();
          return !!s && callStatus(s, ride.id) === 'route';
        });
      }
      if (ride && !up && !arrows.has('renfort')) {
        const t = place('renfort', 'gang', ride.pos, ride.top, `Renforts ${of(ride.name)}`, 'volant'), half = (t.w / 2 + 0.4) * rem;
        // Au bord d'un panneau, son nom se décale pour rester entier.
        for (const p of panels) if (!p.through && t.x + half > p.l && t.x - half < p.r && t.y > p.t && t.y - t.h * rem < p.b) t.x = p.l + p.r < innerWidth ? p.r + half : p.l - half;
        t.x = Math.min(innerWidth - half, Math.max(half, t.x));
      }
      if (!up) for (const a of arrivals) place(a.key, a.faction, a.pos, 1, a.faction === 'police' ? 'Police' : 'Renforts', a.faction === 'police' ? 'gyrophare' : 'hommes');
      for (const [key, t] of tags) {
        if (t.seen !== pass) { t.el.remove(); tags.delete(key); }
      }
      held = faced(frame.state).filter((u) => isHeldUp(frame.state, u)).map((u) => areaOf(frame.state, u, frame.alpha));
      car = direct ? carOf(frame.state, me, frame.alpha) : null;
      spread(frame.realDt, direct ? me : null);
      // Au clavier, une distance se compte depuis lui.
      point(marks, direct && me && isActive(me) ? [me] : squad, refresh, frame.realDt);
      talk(mission, frame.alpha, now);
    },
    dispose(): void { layer.remove(); edge.remove(); },
  };
}
export type Overlay = ReturnType<typeof createOverlay>;
