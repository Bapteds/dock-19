/** Interface de mission. */
import { useEffect, useRef } from 'preact/hooks';
import { cellCenter, frontOf, inRect, isActive, unitById, vehicleById } from '../core/query';
import { PLAYER_ID, type GameState, type MissionState, type Unit } from '../core/types';
import { estimateHit } from '../core/combat';
import { piercing } from '../core/combat/hit';
import { checkCommand } from '../core/sim';
import { coverAt, objectiveText } from '../core/world';
import { BONUSES, COMBAT, ENEMIES, GANGS, GEAR, MEN, POLICE, VEHICLES, WEAPONS } from '../data';
import { gangToName } from './blame';
import { aboard, carAt, isOurs, riding, whyNotBoard } from './cars';
import { Bag, Dashboard, HudButtons, OnSite, Stroll, risk } from './city';
import { Icon } from './icons';
import { pointer } from './input';
import { hero, isDirectView } from './direct';
import { HeroHud } from './hero';
import { MiniMap } from './map';
import { News } from './news';
import { GuideCard } from './guide';
import { ORDERS, activeTeam, canThrow, intentAt, isPanicked, orderBlocked, resolveOrder, select, selected, team, triggerOrder, type OrderDef } from './orders';
import { Bar, Button, Plaque, Ring, confirmModal } from './parts';
import { countdown, leftBehind, placeAt, placeLabel, strolling } from './places';
import { PrisonLine } from './prison';
import { DayLine } from './weather';
import { Safe } from './safe';
import { store, useGame, useMission } from './store';
import { awayMen } from './tower';
import { BODY, COVER_NAMES, MISSION_NAMES, REASONS, STAGES, clock, dec, itemData, missionTitle, pct } from './text';

const selKey = () => store.api.view.selectedUnitIds.join();

/** Le personnage conduit au clavier : son écran, plus léger. Les ordres reviennent avec la pause. */
export function Combat() {
  return isDirectView(useGame(isDirectView)) ? <HeroHud /> : <Orderly />;
}
function Orderly() {
  return (
    <>
      <div class="coins ordonne" aria-hidden="true" />
      <section class="hud-equipe" aria-label="Ton équipe"><Safe name="équipe"><Team /><GuidePlace few /></Safe></section>
      <section class="hud-mission" aria-label="Mission"><Safe name="mission"><Situation /></Safe></section>
      <section class="coin" aria-label="En ville"><Safe name="nouvelles"><GuidePlace /><News /></Safe></section>
      <Safe name="mini-carte"><MiniMap /></Safe>
      <Safe name="ordres"><Orders /></Safe>
      <Safe name="bulle"><Tooltip /></Safe>
      <SelectionBox />
    </>
  );
}

/** Sous l'équipe tant qu'il y a la place, sinon au-dessus de la carte. */
const TALL_TEAM = 5;
function GuidePlace({ few = false }: { few?: boolean }) {
  const m = useMission((x) => team(x).length);
  return few === team(m).length < TALL_TEAM ? <GuideCard /> : null;
}
/** En balade, seulement ce qui sert : la police n'apparaît que si elle te cherche. */
function Situation() {
  const m = useMission((x, s) => `${strolling(x)}${s.police.heat >= 1 || s.police.level > 0 || policeIn(s) !== null}`);
  const s = store.api.getState()!;
  if (!strolling(m)) return <><DayLine /><PrisonLine /><Mission /><Heat /></>;
  return <><DayLine /><PrisonLine /><Stroll />{(s.police.heat >= 1 || s.police.level > 0 || policeIn(s) !== null) && <Heat />}</>;
}

// --- Équipe --------------------------------------------------------------------

function Team() {
  const m = useMission((x, s) => `${team(x).map((u) => u.id).join()}|${awayMen(s).map(({ unit, at }) => `${unit.id}${at}${Math.ceil(unit.hp)}`).join()}`);
  // Laissés à un autre étage : ils ne reçoivent pas d'ordre d'ici, mais on sait où ils sont.
  const away = awayMen(store.api.getState()!);
  return (
    <>
      {team(m).map((u, i) => <UnitCard key={u.id} id={u.id} index={i} />)}
      {away.length > 0 && <ul class="perso-suite loin">{away.map(({ unit: u, at }) => <li key={u.id} class={`${u.life} ailleurs`} title={u.name}><Ring small id={u.manId ?? u.id} value={isActive(u) ? u.hp : 0} max={u.stats.maxHp} /><small>{at}</small></li>)}</ul>}
    </>
  );
}

export function doing(u: Unit): string {
  if (isPanicked(u)) return 'Panique';
  if (u.carrying !== null) return 'Porte';
  if (u.vehicleId !== null && u.action !== 'tire' && u.action !== 'vise' && u.action !== 'recharge') {
    return vehicleById(store.api.getState()!, u.vehicleId)?.seats[0] === u.id ? 'Conduit' : 'À bord';
  }
  switch (u.action) {
    case 'recharge': return 'Recharge';
    case 'soigne': return 'Soigne';
    case 'fouille': return 'Fouille';
    case 'panique': return 'Panique';
    case 'lance': return 'Lance';
    case 'course': return 'Court';
    case 'marche': return 'Avance';
    case 'tire': case 'vise': return u.order?.type === 'supprimer' ? 'Arrose' : 'Tire';
    case 'frappe': return 'Au contact';
    default: return u.crouched ? 'À couvert' : u.fireMode === 'retenu' ? 'Feu retenu' : 'Prêt';
  }
}
/** En dessous, le stress ne change presque rien : on ne le montre pas. */
const STRESSED = 25;
function UnitCard({ id, index }: { id: number; index: number }) {
  const m = useMission((x, s) => {
    const u = unitById(s, id);
    if (!u) return null;
    const long = u.actionTotal > 0 && u.actionLeft > 0 ? Math.round((1 - u.actionLeft / u.actionTotal) * 12) : -1;
    return [Math.ceil(u.hp), Math.round(u.stress / 2), u.weapon.ammo, u.weapon.reserve, u.life, Math.ceil(u.downTimeLeft ?? -1), u.stabilized,
      u.bleeding > 0, u.wounds.jambe, u.wounds.bras, u.wounds.torse, u.accessoryUses, doing(u), long, u.carriedBy, u.vehicleId, selKey().split(',').includes(String(id))].join('|');
  });
  const u = m.units.find((x) => x.id === id);
  if (!u) return null;
  const man = store.api.getState()!.men.find((x) => x.id === u.manId);
  const on = selected().includes(u);
  const gone = u.life === 'mort' || u.life === 'parti';
  const home = u.life === 'parti' && m.sortie !== null;
  const gun = !WEAPONS[u.weapon.id].melee;
  const low = gun && u.weapon.ammo <= u.weapon.magSize * 0.25;
  const busy = u.actionTotal > 0 && u.actionLeft > 0;
  return (
    <button
      type="button" class={`homme ${on && !gone ? 'choisi' : ''} ${u.life} ${isPanicked(u) ? 'panique' : ''} ${home ? 'rentre' : ''}`} aria-pressed={on} aria-disabled={gone ? 'true' : undefined}
      onClick={(e) => { if (!gone) { store.sound('clic'); select([id], e.shiftKey); } }}
      onDblClick={() => store.api.renderer.focusOn(u.pos)}
    >
      <span class="homme-tete"><Ring id={u.manId ?? id} scar={man?.traits.includes('balafre') ?? false} value={u.life === 'actif' ? u.hp : 0} max={u.stats.maxHp} /><kbd>{index + 1}</kbd></span>
      <span class="homme-corps">
        <span class="homme-ligne">
          <b class="homme-nom">{u.name}</b>
          <span class="blessures">
            {u.bleeding > 0 && <span class="saigne" title="Saigne : perd de la vie"><Icon id="sang" /><span class="sr">saigne</span></span>}
            {(['jambe', 'bras', 'torse'] as const).filter((p) => u.wounds[p] > 0).map((p) => (
              <span key={p} title={`${BODY[p].name} : ${BODY[p].effect}`}><Icon id={p} /><span class="sr">{BODY[p].name} touché</span></span>
            ))}
          </span>
        </span>
        {u.life === 'a_terre' && (
          <span class="decompte">
            {u.stabilized || u.downTimeLeft === null ? <>Stabilisé <small>à porter ou soigner</small></>
              : <><b class="chiffre">{clock(u.downTimeLeft)}</b> <small>{u.carriedBy ? 'porté' : u.vehicleId !== null ? 'arrêté en voiture' : 'à terre'}</small></>}
          </span>
        )}
        {gone && <span class="decompte"><small>{u.life === 'mort' ? 'Mort' : home ? 'Rentré' : 'Sorti de la zone'}</small></span>}
        {u.life === 'actif' && (
          <>
            {u.stress >= STRESSED && <Bar value={u.stress} max={100} tone={u.stress >= COMBAT.stress.panicThreshold ? 'stress haut' : 'stress'} label="Stress" />}
            <span class="homme-ligne bas">
              <span class={`munitions ${low ? 'peu' : ''}`}>
                <Icon id={u.weapon.id} />
                {gun ? <span class="chiffre"><b>{u.weapon.ammo}</b>/{u.weapon.reserve}</span> : null}
                {u.accessory && <span class="chiffre reste"><Icon id={u.accessory} />{u.accessoryUses}</span>}
              </span>
              <span class={`action ${busy ? 'active' : ''}`}>
                {busy && <i style={{ transform: `scaleX(${(1 - u.actionLeft / u.actionTotal).toFixed(2)})` }} />}
                <span>{doing(u)}</span>
              </span>
            </span>
          </>
        )}
      </span>
    </button>
  );
}

// --- Mission et police ------------------------------------------------------------

export function Mission() {
  const m = useMission((x) => [x.stage, Math.floor(x.elapsed), Math.floor(x.loot.money), x.loot.items.length, Math.floor(x.loot.materials), x.containers.filter((c) => !c.opened).length,
    x.objectives.map((o) => `${o.done}${Math.floor(o.progress)}${x.memo[`texte_${o.id}`]}`).join(), team(x).filter((u) => inRect(u.pos, x.exitZone)).length,
    team(x).map((u) => u.life).join(), Math.round(frontOf(x, x.streetId).gangMorale / 5), risk(x)?.text, Math.ceil(countdown(x)?.left ?? -1)].join('|'));
  const direct = isDirectView(store.api.getState()!);
  const squad = team(m);
  const standing = squad.filter((u) => isActive(u));
  const left = m.containers.filter((c) => !c.opened).length;
  const inside = standing.filter((u) => inRect(u.pos, m.exitZone));
  const lost = leftBehind(m);
  const danger = risk(m);
  const rush = countdown(m);
  // Au braquage, tous les hommes debout doivent être sortis ; la raison s'affiche sous le bouton.
  const why = checkCommand(store.api.getState()!, { type: 'extract' });
  const leave = () => {
    const robbed = m.kind === 'braquage' && m.objectives.some((o) => o.id === 'ouvrir_caisse' && o.done);
    confirmModal({
      title: lost.length ? (lost.length > 1 ? 'Partir sans eux ?' : 'Partir sans lui ?') : 'Partir maintenant ?',
      text: [
        lost.length ? `${lost.map((u) => u.name).join(', ')} ${lost.length > 1 ? 'sont à terre hors de la zone : ils mourront.' : 'est à terre hors de la zone : il mourra.'}` : 'Aucun homme à terre ne sera perdu.',
        inside.length < standing.length ? 'Les hommes encore debout s\'éclipseront par leurs propres moyens.' : '',
        robbed ? '' : 'L\'objectif n\'est pas rempli : ce sera un repli. Tu gardes le butin ramassé.',
      ].filter(Boolean).join(' '),
      yes: lost.length ? `Abandonner ${lost.length} homme${lost.length > 1 ? 's' : ''}` : 'Partir', no: 'Rester', onYes: () => store.dispatch({ type: 'extract' }),
    });
  };
  return (
    <div class="bloc" data-hud>
      <header class="mission-tete">
        <Plaque tone={m.kind === 'defense' ? 'equipe' : 'gang'} small>{missionTitle(m.kind, m.streetId)}</Plaque>
        <span class="chiffre">{clock(m.elapsed - (m.sortie?.actionStartedAt ?? 0))}</span>
        {!direct && <HudButtons />}
      </header>
      {!direct && <p class={`etape ${m.stage}`}>{MISSION_NAMES[m.kind]}. {STAGES[m.stage]}.</p>}
      {rush && <p class={`rebours ${rush.left < 30 ? 'presse' : ''}`}><b class="chiffre">{clock(rush.left)}</b> {rush.text}</p>}
      <ul class="objectifs">
        {m.objectives.map((o) => (
          <li key={o.id} class={o.done ? 'fait' : ''}>
            <i class="case">{o.done && <Icon id="valide" />}</i>
            <span class="chiffre">{rush ? objectiveText(store.api.getState()!, o).replace(/ \(\d+ s\)$/, '') : objectiveText(store.api.getState()!, o)}{o.optional && <small> facultatif</small>}</span>
            {!o.done && o.target > 1 && o.progress > 0 && <Bar value={o.progress} max={o.target} label="Avancement" />}
          </li>
        ))}
      </ul>
      {danger && (!direct || danger.urgent) && <p class={`risque ${danger.urgent ? 'moins' : ''}`}>{danger.text}</p>}
      {!direct && <Bag m={m}>{!m.sortie && left > 0 && <span class="a-fouiller">À fouiller : <b class="chiffre">{left}</b></span>}</Bag>}
      {!m.sortie && inside.length > 0 && m.elapsed > 3 && (m.stage !== 'approche' || m.loot.money > 0) && (
        <Button icon="fuir" onClick={leave} why={why && REASONS[why]} class={lost.length && !why ? 'grave' : ''}>
          {lost.length ? `Partir, ${lost.length} homme${lost.length > 1 ? 's' : ''} à terre perdu${lost.length > 1 ? 's' : ''}` : m.objectives.every((o) => o.done || o.optional || o.id === 'sortir') ? 'Partir maintenant' : 'Se replier'}
        </Button>
      )}
    </div>
  );
}

/** Secondes avant l'arrivée de la police, écrites par `world` dans le bloc-notes de la mission. */
export function policeIn(s: GameState): number | null {
  const at = s.mission?.memo.police_a;
  const known = s.mission && typeof at === 'number' ? Math.max(0, Math.ceil(at - s.mission.elapsed)) : null;
  // Alarme ou appel depuis une maison : son propre compte à rebours, en temps de jeu.
  const home = s.homes.active?.policeAt ?? null;
  if (home === null || home <= s.time.now) return known;
  return Math.min(known ?? Infinity, Math.ceil(home - s.time.now));
}
/** Jauge de recherche, graduée aux seuils de la police. */
export function Heat() {
  const s = useGame((x) => `${Math.floor(x.police.heat)}|${x.police.level}|${x.police.unseenFor > POLICE.decay.unseenDelay}|${x.phase}|${policeIn(x)}|${x.unlocks.includes('pot_de_vin')}`);
  const { heat, level, unseenFor } = s.police;
  const coming = policeIn(s);
  const levels = POLICE.levels.filter((l) => l.level <= POLICE.maxLevel);
  const next = levels.find((l) => l.level === level + 1);
  const advice = () => {
    if (s.phase !== 'mission' && heat > 0) return s.unlocks.includes('pot_de_vin') ? 'Attends, ou paie un pot-de-vin, pour la faire baisser' : 'Elle baisse avec le temps : attends un peu';
    if (heat > 0 && coming === null && unseenFor > POLICE.decay.unseenDelay) return 'Hors de vue : elle baisse';
    return next ? `Niveau ${next.level} à ${next.threshold}. ${s.mission && !s.mission.sortie ? 'Tirs, morts et témoins' : 'Les crimes vus et les alarmes'} la font monter` : 'Sème la police pour la faire baisser';
  };
  return (
    <div class={`bloc recherche n${level}`}>
      <div class="recherche-tete">
        <Icon id="gyrophare" />
        <span>{level ? `Recherché, niveau ${level} sur ${levels.length}` : 'Pas recherché'}</span>
        <b class="chiffre">{Math.floor(heat)}</b>
      </div>
      <div class="jauge" role="meter" aria-label="Jauge de recherche" aria-valuenow={Math.floor(heat)} aria-valuemin={0} aria-valuemax={100}>
        <i style={{ transform: `scaleX(${(heat / 100).toFixed(3)})` }} />
        {levels.map((l) => <span key={l.level} class={level >= l.level ? 'passe' : ''} style={{ left: `${l.threshold}%` }}><b>{l.level}</b></span>)}
      </div>
      {coming !== null && <p class="arrivee">La police arrive dans <b class="chiffre">{clock(coming)}</b></p>}
      {(heat > 0 || s.phase === 'mission') && <small class="doux">{advice()}</small>}
    </div>
  );
}

// --- Ordres ---------------------------------------------------------------------------

/** Ordres utiles en balade tranquille ; les autres reviennent dès qu'un ennemi se montre. Leurs touches marchent toujours. */
const CALM = new Set<OrderDef['id']>(['aller', 'couvrir', 'ramasser', 'mode', 'attendre', 'fuir', 'monter']);
/** En voiture, le reste n'a pas de sens. */
const RIDING = new Set<OrderDef['id']>(['aller', 'tirer', 'supprimer', 'mode', 'attendre', 'fuir', 'monter', 'recharger']);
const CALM_AFTER = 5;
let lastDanger = { mission: -1, at: 0 };
function quiet(m: MissionState): boolean {
  // Parler à un commerçant ou livrer se fait au calme, tant que personne ne tire.
  const danger = (!strolling(m) && m.kind !== 'racket' && m.kind !== 'livraison') || m.stage !== 'approche' || m.units.some((u) => u.visible && isActive(u) && (u.faction === 'gang' || u.faction === 'police'));
  if (danger) lastDanger = { mission: m.id, at: m.elapsed };
  return !danger && (lastDanger.mission !== m.id || m.elapsed - lastDanger.at > CALM_AFTER);
}
const usefulInCalm = (def: OrderDef, units: Unit[]): boolean =>
  CALM.has(def.id) || ((def.id === 'soigner' || def.id === 'porter' || def.id === 'recharger') && (units.some((u) => def.id === 'porter' && u.carrying !== null) || !def.why(units)));

function Orders() {
  const m = useMission((m) => [quiet(m), selKey(), store.api.view.pendingOrder, activeTeam().length, store.rev,
    selected().map((u) => `${u.vehicleId}${u.fireMode}${u.weapon.ammo}${u.accessoryUses}${u.carrying}`).join(), m.containers.filter((c) => !c.opened).length,
    team(m).filter((u) => u.life === 'a_terre' || u.hp < u.stats.maxHp - 1).length].join('|'));
  const units = selected();
  const { pendingOrder } = store.api.view;
  const calm = quiet(m);
  const inCar = riding(units);
  const all = units.length > 0 && units.length === activeTeam().length;
  const who = !units.length ? 'Personne. Clique un homme ou tape 0 pour toute l\'équipe'
    : all && units.length > 1 ? 'Toute l\'équipe' : units.map((u) => (u === hero() ? 'Toi' : u.name.split(' ')[0])).join(', ');
  return (
    <section class="ordres" aria-label="Ordres">
      {m.sortie && <OnSite />}
      {m.sortie && <Dashboard />}
      {!(units.length === 1 && units[0] === hero()) && <p class="ordres-qui">{who}</p>}
      <div class="ordres-barre" role="toolbar" aria-label="Donner un ordre">
        {ORDERS.filter((o) => (inCar ? RIDING.has(o.id) && (!calm || (o.id !== 'tirer' && o.id !== 'supprimer' && o.id !== 'recharger')) : !calm) || pendingOrder === o.id || (!inCar && usefulInCalm(o, units))).map((base) => <OrderButton key={base.code} base={base} units={units} active={pendingOrder === base.id} />)}
      </div>
    </section>
  );
}
function OrderButton({ base, units, active }: { base: OrderDef; units: Unit[]; active: boolean }) {
  const def = resolveOrder(base, units);
  const why = orderBlocked(def, units);
  const held = def.id === 'mode' && units.length > 0 && units.some((u) => u.fireMode === 'retenu');
  const name = def.id === 'mode' ? (held ? 'Feu retenu' : 'Feu libre') : def.name;
  return (
    <button type="button" class={`ordre ${active ? 'arme' : ''} ${held ? 'retenu' : ''}`} aria-disabled={why ? 'true' : undefined} aria-pressed={active} onClick={() => triggerOrder(base)}>
      <Icon id={def.id === 'mode' ? (held ? 'feu_retenu' : 'feu_libre') : def.icon ?? def.id} />
      <span class="ordre-nom">{name}</span>
      <kbd>{base.key}</kbd>
      <span class="bulle"><b>{name}</b>{why && <em>{why}</em>}<span>{def.help}</span></span>
    </button>
  );
}

// --- Souris -------------------------------------------------------------------------------

const PENDING: Record<string, string> = {
  aller: 'Aller ici', couvrir: 'S\'abriter près d\'ici', tirer: 'Tirer sur…', supprimer: 'Arroser cette zone',
  lancer: 'Lancer ici', soigner: 'Soigner qui ?', porter: 'Porter qui ?', ramasser: 'Fouiller quoi ?', monter: 'Monter dans quelle voiture ?',
};
const INTENTS: Record<string, string> = {
  monter: 'monter à bord', tirer: 'tirer', soigner: 'soigner', porter: 'porter', ramasser: 'fouiller', aller: 'aller',
};
const CONTAINERS = { caisse_enregistreuse: 'Caisse enregistreuse', coffre_fort: 'Coffre-fort', caisse: 'Caisse', corps: 'Corps',
  vitrine_bijoux: 'Vitrine', caisse_contrebande: 'Contrebande', caisse_fonds: 'Transport de fonds',
  wagon: 'Wagon', casier_banque: 'Casier', lot_encheres: 'Lot de la vente' } as const;

/** Un ordre s'exécute à l'arrêt et sans les bonus du contrôle direct : la chance montrée pour le personnage est celle de l'ordre. */
const asOrdered = (u: Unit): Unit =>
  (u.manId === PLAYER_ID && u.order === null ? { ...u, order: { type: 'attendre' }, action: 'repos', memo: { ...u.memo, moving: false } } : u);
/** Tout ce qui fait monter ou baisser la chance, avec les nombres du combat. */
function reasons(shooter: Unit, target: Unit, e: ReturnType<typeof estimateHit>): { text: string; good: boolean }[] {
  const w = WEAPONS[shooter.weapon.id];
  const out: { text: string; good: boolean }[] = [];
  const add = (good: boolean, text: string) => out.push({ text, good });
  if (w.melee) {
    if (e.distance > w.rangeMax) add(true, `Au contact, après ${Math.round(e.distance)} m de course`);
    add(true, `${MEN.skills.corps_a_corps.name} ${Math.round(shooter.stats.skills.corps_a_corps)}`);
    return out;
  }
  if (!e.lineOfSight) add(false, 'Pas de ligne de tir');
  if (!e.inRange) add(false, `Hors de portée : ${Math.round(e.distance)} m, maximum ${Math.round(w.rangeMax * (1 + shooter.stats.mods.portee))} m`);
  if (!e.chance) return out;
  add(true, `${MEN.skills.tir.name} ${Math.round(shooter.stats.skills.tir)} : +${pct(COMBAT.hit.perSkill * shooter.stats.skills.tir)}`);
  // Ce qui arrête la balle, une seule chose à la fois : la voiture, le bouclier ou l'abri. L'effet Perforant en retire une part.
  const car = vehicleById(store.api.getState()!, target.vehicleId);
  const stops = (part: number): string => pct(part * (piercing(shooter) ? 1 - BONUSES.uniques.perforant.value : 1));
  if (e.flanked) add(true, `Contourné +${pct(COMBAT.hit.flankedBonus)} : sa couverture ne compte plus`);
  if (car) add(false, `Dans une voiture −${stops(VEHICLES[car.model].protection)}`);
  else if (e.guard === 'bouclier') add(false, `Bouclier de face −${stops(COMBAT.shield.stop)} : passe sur le côté`);
  else if (e.cover !== 'aucune') add(false, `${COVER_NAMES[e.cover]} −${stops(COMBAT.cover[e.cover])}`);
  else if (!e.flanked) add(true, 'À découvert');
  const best = w.rangeBest * (1 + shooter.stats.mods.portee);
  if (e.inRange && e.distance > best) add(false, `Loin : ${Math.round(e.distance)} m, idéal ${Math.round(best)} m`);
  else if (e.inRange) add(true, `Bonne distance : ${Math.round(e.distance)} m`);
  if (shooter.stress > 25) add(false, `Stress du tireur ${Math.round(shooter.stress)}`);
  if (shooter.wounds.bras > 0) add(false, 'Bras blessé');
  if (shooter.vehicleId !== null) add(false, 'Tir depuis une voiture');
  if (shooter.action === 'marche' || shooter.action === 'course') add(false, 'Tireur en mouvement');
  if (target.crouched) add(false, 'Cible accroupie');
  return out;
}

const isFoe = (u: Unit): boolean => u.faction === 'gang' || u.faction === 'police';
/** La chance du meilleur tireur et ce qui la fait, puis celle des autres. */
function Odds({ units, target }: { units: Unit[]; target: Unit }) {
  const { map } = store.api, state = store.api.getState()!;
  const shots = units.map(asOrdered).map((s) => ({ s, e: estimateHit(state, map, s, target) })).sort((a, b) => b.e.chance - a.e.chance);
  const best = shots[0];
  if (!best) return null;
  return (
    <>
      <p class="chance">{best.e.chance > 0 ? <><b class="chiffre">{pct(best.e.chance)}</b> de toucher</> : <strong>Tir impossible</strong>}{shots.length > 1 && <small> {best.s.name.split(' ')[0]}</small>}</p>
      <ul class="raisons">{reasons(best.s, target, best.e).map((r) => <li key={r.text} class={r.good ? 'mieux' : 'moins'}>{r.text}</li>)}</ul>
      {shots.length > 1 && (
        <ul class="autres">{shots.slice(1).map(({ s, e }) => (
          <li key={s.id}><span>{s.name.split(' ')[0]}</span>{e.chance > 0 ? <b class="chiffre">{pct(e.chance)}</b> : <small>{e.inRange ? 'ne le voit pas' : 'trop loin'}</small>}</li>
        ))}</ul>
      )}
    </>
  );
}

function Tooltip() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const follow = () => {
      const el = ref.current;
      if (el?.firstChild) {
        const left = pointer.x + 20 + el.offsetWidth > innerWidth ? pointer.x - el.offsetWidth - 14 : pointer.x + 20;
        const top = Math.min(pointer.y + 18, innerHeight - el.offsetHeight - 8);
        el.style.transform = `translate(${left}px, ${top}px)`;
      }
      raf = requestAnimationFrame(follow);
    };
    raf = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(raf);
  }, []);
  const m = useMission((x, s) => {
    const { view } = store.api;
    const cell = view.hoveredCell;
    const u = unitById(s, view.hoveredUnitId);
    const shot = u && u.faction !== 'equipe' ? selected().map((y) => `${Math.round(y.pos.x * 2)},${Math.round(y.pos.z * 2)},${Math.round(y.stress / 5)}`).join() : '';
    return [view.hoveredUnitId, cell?.cx, cell?.cz, view.pendingOrder, pointer.pick.containerId, pointer.pick.vehicle, pointer.inside, selKey(), view.selectionBox !== null,
      u && [Math.ceil(u.hp), Math.round(u.pos.x * 2), Math.round(u.pos.z * 2), u.visible, u.crouched, u.life, u.action, u.accessory, Math.round(u.heading * 6)].join(), shot].join('|');
  });
  return <div ref={ref} class="infobulle">{content()}</div>;

  function content() {
    const { view, map } = store.api;
    const state = store.api.getState()!;
    if (!pointer.inside || view.selectionBox) return null;
    const pick = pointer.pick;
    const units = selected();
    const u = unitById(state, view.hoveredUnitId);
    const box = m.containers.find((c) => c.id === pick.containerId);
    const pending = view.pendingOrder;
    const intent = pending ? null : intentAt(pick);
    const place = !pending && (!intent || intent === 'aller') ? placeAt(pick) : null;
    const action = pending ? <p class="geste"><kbd>Clic</kbd> {PENDING[pending]}</p>
      : place ? <p class="geste"><kbd>Clic droit</kbd> aller : {placeLabel(state, place).name}</p>
      : intent && intent !== 'aller' ? <p class="geste"><kbd>Clic droit</kbd> {INTENTS[intent]}</p> : null;

    if (u && u.visible) {
      const hostile = isFoe(u);
      return (
        <div class={`cible ${u.faction}`}>
          <p class="cible-nom"><b>{u.name}</b><span class="chiffre">{u.life === 'actif' ? `${Math.ceil(u.hp)}/${Math.round(u.stats.maxHp)}` : 'à terre'}</span></p>
          {hostile && u.enemy && <p class="doux">{ENEMIES[u.enemy].name !== u.name ? `${ENEMIES[u.enemy].name}, ` : gangToName(u) ? `${GANGS[gangToName(u)!].name}, ` : ''}{WEAPONS[u.weapon.id].name.toLowerCase()}</p>}
          {hostile && isActive(u) && <Odds units={units} target={u} />}
          {action}
        </div>
      );
    }
    if (box && !box.opened) {
      return <div class="cible"><p class="cible-nom"><b>{CONTAINERS[box.kind]}</b><span class="chiffre">{dec(box.openTime * (1 - box.progress))} s</span></p>{action}</div>;
    }
    const car = carAt(pick);
    // Un homme à bord ne se survole pas : c'est sa voiture qui dit la chance de le toucher.
    const inside = car?.vehicle ? m.units.find((x) => x.vehicleId === car.vehicle!.id && x.visible && isActive(x) && isFoe(x)) : undefined;
    if (car && (!pending || pending === 'monter') && (!riding(units) || inside || (car.vehicle && (isOurs(m, car.vehicle) || car.vehicle.role === 'fourgon_blinde')))) {
      const v = car.vehicle;
      const why = whyNotBoard(m, car);
      const data = VEHICLES[car.model];
      const ours = v && isOurs(m, v);
      return (
        <div class={`cible ${ours ? 'equipe' : v?.role === 'police' ? 'police' : ''}`}>
          <p class="cible-nom"><b>{ours ? `${data.name}, à toi` : data.name}</b><span class="chiffre">{v ? `${Math.ceil(v.hp)}/${data.hp}` : `${data.seats} places`}</span></p>
          {v && <p class="doux">{aboard(m, v).length ? `À bord : ${aboard(m, v).map((x) => x.name.split(' ')[0]).join(', ')}` : `${data.seats} places`}{ours && v.wanted && !v.disguised && '. Reconnue par la police'}</p>}
          {!v && <p class="doux">Fermée à clé : {dec(data.lockTime)} s pour la serrure</p>}
          {inside && <Odds units={units} target={inside} />}
          {v?.role === 'fourgon_blinde' ? <p class="doux">Barre-lui la route, à deux ou en voiture, puis fouille l'arrière</p> : why && !riding(units) ? <p class="moins">{why}</p> : action}
        </div>
      );
    }
    const cell = view.hoveredCell;
    if (!cell) return null;
    const cover = coverAt(state, map, cell);
    if ((cover === 'aucune' || riding(units)) && !pending && !place) return null;
    const thrower = pending === 'lancer' ? units.find(canThrow) : null;
    const range = thrower?.accessory ? GEAR.accessories[thrower.accessory].throwRange : 0;
    const at = cellCenter(cell);
    const far = thrower ? Math.hypot(thrower.pos.x - at.x, thrower.pos.z - at.z) : 0;
    return (
      <div class="cible">
        {cover !== 'aucune' && !place && <p class={`abri ${cover}`}><Icon id="couvrir" /><b>{COVER_NAMES[cover]}</b> <span class="chiffre">−{pct(COMBAT.cover[cover])}</span></p>}
        {thrower && <p class="doux">{itemData(thrower.accessory!).name} : {Math.round(far)} m sur {range}{far > range && ' : il devra s\'approcher'}</p>}
        {action}
        {cover !== 'aucune' && !pending && !place && units.length > 0 && <p class="geste"><kbd>{ORDERS.find((o) => o.id === 'couvrir')!.key}</kbd> puis clic : s'y abriter</p>}
      </div>
    );
  }
}

function SelectionBox() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const box = store.api.view.selectionBox;
      const el = ref.current!;
      el.hidden = !box;
      if (box) Object.assign(el.style, { transform: `translate(${box.x}px, ${box.y}px)`, width: `${box.w}px`, height: `${box.h}px` });
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <div ref={ref} class="cadre" hidden />;
}
