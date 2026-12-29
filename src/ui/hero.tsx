/**
 * L'écran du personnage en ville. Rien au centre, aucun panneau : le texte est posé sur l'image, dans trois coins.
 * Ce qui ne sert pas maintenant n'est pas là. La pause rend l'écran des ordres.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { clockOf } from '../core/city/clock';
import { bagSize } from '../core/player';
import { V4_OPEN, isActive, itemById, vehicleById } from '../core/query';
import type { GameState, Unit } from '../core/types';
import { GOODS, POLICE, TRAFFIC, VEHICLES, WEAPONS } from '../data';
import { Mission, policeIn } from './combat';
import { fallOf } from './blame';
import { hero } from './direct';
import { DriveNote } from './driving';
import { TestLine } from './dealers';
import { GuideCard } from './guide';
import { Icon } from './icons';
import { keyLabel } from './keyboard';
import { MiniMap } from './map';
import { News } from './news';
import { NearHero } from './near';
import { team } from './orders';
import { Bar, Purses, Ring } from './parts';
import { strolling } from './places';
import { Safe } from './safe';
import { store, useGame, useMission } from './store';
import { awayMen } from './tower';
import { PrisonLine, inPrison } from './prison';
import { vanLoot } from './cars';
import { BODY, clock, itemData, kmh } from './text';
import { hourOf } from './text-v4';
import { Day, Sky } from './weather';

export function HeroHud() {
  return (
    <>
      <div class="coins" aria-hidden="true" />
      <section class="hud-mission leger" aria-label="Heure et police"><Safe name="heure et police"><Watch /><PrisonLine /><Situation /></Safe></section>
      <section class="coin leger" aria-label="En ville"><Safe name="nouvelles"><News few /></Safe></section>
      <Safe name="mini-carte"><MiniMap /></Safe>
      <section class="perso" aria-label="Ton personnage"><Safe name="aide et conduite"><GuideCard /><TestLine /><DriveNote /></Safe><Safe name="personnage"><Notes /><Slots /><Sheet /></Safe></section>
      <Safe name="invites"><NearHero /></Safe>
      <div class="perso-centre"><Safe name="à terre"><Fallen /></Safe></div>
    </>
  );
}

// --- En haut à droite ------------------------------------------------------------------------

export const hourText = (now: number): string => hourOf(clockOf(now).hour);
/** L'heure, trois crans de police, et la recherche en filet : il se remplit de bleu. */
export function Watch() {
  const s = useGame((x) => `${hourText(x.time.now)}|${x.police.level}|${Math.floor(x.police.heat)}|${inPrison(x)}`);
  const { level, heat } = s.police;
  const crans = POLICE.levels.filter((l) => l.level <= POLICE.maxLevel);
  return (
    <div class="montre" data-hud>
      <div class="montre-ligne">
        <Day /><b class="chiffre">{hourText(s.time.now)}</b><Sky />{!inPrison(s) && <><span class="bord" />
        <span class="boucliers" role="img" aria-label={level ? `Recherché, niveau ${level} sur ${crans.length}` : 'La police ne te cherche pas'}>
          {crans.map((l) => <span key={l.level} class={level >= l.level ? 'oui' : ''}><Icon id="couvrir" /></span>)}
        </span></>}
      </div>
      {!inPrison(s) && <span class="filet"><i style={{ width: `${Math.min(100, heat)}%` }} /></span>}
    </div>
  );
}
/** Seulement ce qui presse : la police en route, l'action en cours. */
function Situation() {
  const m = useMission((x, s) => `${strolling(x)}${policeIn(s)}`);
  const coming = policeIn(store.api.getState()!);
  return (
    <>
      {coming !== null && <p class="arrivee" role="alert" data-hud>La police arrive dans <b class="chiffre">{clock(coming)}</b></p>}
      {!strolling(m) && <Mission />}
    </>
  );
}

// --- Le personnage ---------------------------------------------------------------------------

const PARTS = ['jambe', 'bras', 'torse'] as const;
const reloading = (u: Unit): number | null => (u.action === 'recharge' && u.actionTotal > 0 ? Math.round((1 - u.actionLeft / u.actionTotal) * 20) / 20 : null);
function Sheet() {
  useMission((_, s) => {
    const u = hero(s);
    if (!u) return '';
    const v = vehicleById(s, u.vehicleId);
    return [Math.ceil(u.hp), u.life, u.weapon.id, u.weapon.ammo, u.weapon.reserve, reloading(u), u.accessory, u.accessoryUses, Math.floor(s.player.cash), Math.floor(s.resources.money), s.player.outfit,
      v && [v.id, Math.ceil(v.hp), v.burnLeft === null ? '' : Math.ceil(v.burnLeft), v.wanted, v.disguised, kmh(v)].join()].join('|');
  });
  const s = store.api.getState()!, u = hero(s);
  if (!u) return null;
  return (
    <div class="perso-etat" data-hud>
      <Ring id={u.manId!} value={u.life === 'actif' ? u.hp : 0} max={u.stats.maxHp} />
      <div class="perso-lignes">
        {u.vehicleId === null ? <Hand u={u} /> : <Wheel s={s} u={u} />}
        <span class="perso-ligne"><Purses dirty={s.player.cash} clean={s.resources.money} /></span>
      </div>
      <Followers />
    </div>
  );
}
function Hand({ u }: { u: Unit }) {
  const { weapon, accessory } = u;
  const load = reloading(u);
  return (
    <span class="perso-ligne" title={WEAPONS[weapon.id].name}>
      <Icon id={weapon.id} />
      {load !== null ? <Bar value={load} label="Recharge" />
        : WEAPONS[weapon.id].melee ? <span class="doux">{WEAPONS[weapon.id].name}</span>
        : <span class="chiffre"><b class={weapon.ammo <= weapon.magSize * 0.25 ? 'peu' : ''}>{weapon.ammo}</b> <span class="reserve">/ {weapon.reserve}</span></span>}
      {load === null && weapon.ammo === 0 && weapon.reserve > 0 && !WEAPONS[weapon.id].melee && <kbd>{keyLabel('recharger')}</kbd>}
      {accessory && u.accessoryUses > 0 && <span class="accessoire"><Icon id={accessory} /><span class="chiffre">{u.accessoryUses}</span></span>}
    </span>
  );
}
/** Au volant : la voiture prend la place de l'arme. */
function Wheel({ s, u }: { s: GameState; u: Unit }) {
  const v = vehicleById(s, u.vehicleId);
  if (!v) return null;
  const data = VEHICLES[v.model], known = v.wanted && !v.disguised;
  const low = v.hp <= data.hp * TRAFFIC.damage.smokeAt;
  return (
    <span class="perso-ligne">
      <Icon id="volant" /><b class="chiffre vitesse-voiture">{kmh(v)}</b><small class="doux">km/h</small>
      {known && <span class="arrivee" title={`${data.name} : la police la reconnaît`}><Icon id="gyrophare" /><span class="sr">Reconnue par la police</span></span>}
      <Bar value={v.hp} max={data.hp} tone={low ? 'danger' : ''} label="Carrosserie" />
    </span>
  );
}
/** Ses hommes : un anneau chacun, un décompte s'il est à terre. */
function Followers() {
  const m = useMission((x, s) => team(x).filter((u) => u !== hero(s)).map((u) => `${u.id}${u.life}${Math.ceil(u.hp)}${Math.ceil(u.downTimeLeft ?? -1)}${u.vehicleId}`).join() + awayMen(s).map(({ unit: u, at }) => `${u.id}${u.life}${Math.ceil(u.hp)}${at}`).join());
  // Par numéro : chacun garde sa place dans la rangée quand il change d'étage.
  const men = [...team(m).filter((u) => u !== hero() && u.life !== 'parti').map((unit) => ({ unit, at: '' })), ...awayMen(store.api.getState()!)].sort((a, b) => a.unit.id - b.unit.id);
  if (!men.length) return null;
  return (
    <ul class="perso-suite" aria-label="Tes hommes">
      {men.map(({ unit: u, at }) => (
        <li key={u.id} class={`${u.life} ${at ? 'ailleurs' : ''}`} title={at ? `${u.name}, ${at}` : u.name}>
          <Ring small id={u.manId ?? u.id} value={isActive(u) ? u.hp : 0} max={u.stats.maxHp} />
          {at && <small>{at}</small>}
          {u.life === 'a_terre' && u.downTimeLeft !== null && <><b class="chiffre">{clock(u.downTimeLeft)}</b>{u.vehicleId !== null && <small class="doux">arrêté en voiture</small>}</>}
        </li>
      ))}
    </ul>
  );
}
/** Au-dessus : ce qui ne va pas, et le sac s'il n'est pas vide. Rien d'habitude. */
function Notes() {
  useMission((x, s) => {
    const u = hero(s), v = vehicleById(s, u?.vehicleId ?? null);
    return u ? [u.bleeding > 0, PARTS.map((p) => u.wounds[p] > 0), u.vehicleId, v && v.burnLeft !== null && Math.ceil(v.burnLeft), vanLoot(v), s.player.bag.length, s.player.masked, V4_OPEN && s.crime.stain !== null, s.player.bodyId, Math.floor(x.loot.materials), x.loot.items.length].join('|') : '';
  });
  const s = store.api.getState()!, u = hero(s);
  if (!u) return null;
  const { bag, masked, bodyId } = s.player, { loot } = s.mission!, stained = V4_OPEN && s.crime.stain !== null;
  const hurt = PARTS.filter((p) => u.wounds[p] > 0);
  const car = vehicleById(s, u.vehicleId), burning = car?.burnLeft ?? null, load = vanLoot(car);
  const used = bag.reduce((n, g) => n + GOODS[g.kind].size, 0);
  if (!u.bleeding && !hurt.length && burning === null && !used && !masked && !stained && bodyId === null && !load && loot.materials < 1 && !loot.items.length) return null;
  return (
    <p class="perso-notes" data-hud>
      {burning !== null && <b><Icon id="alerte" class="moins" /> Elle brûle, descends <span class="chiffre">{clock(burning)}</span></b>}
      {u.bleeding > 0 && <span class="saigne"><Icon id="sang" class="moins" /> Tu saignes <kbd>{keyLabel('soin')}</kbd></span>}
      {hurt.map((p) => <span key={p} title={`${BODY[p].name} : ${BODY[p].effect}`}><Icon id={p} /> {BODY[p].effect}</span>)}
      {bodyId !== null && <span>Tu portes un corps</span>}
      {stained && <span title="On te remarque. Change-toi, ou lave-toi à la planque"><Icon id="sang" class="moins" /> Taché</span>}
      {masked && <span class="doux">Cagoule</span>}
      {load && <span><Icon id="stock" /> Butin à bord : {load}. Ramène-la à la planque</span>}
      {used > 0 && <span class="doux"><Icon id="stock" /> <b class="chiffre">{used}/{bagSize(s)}</b></span>}
      {loot.materials >= 1 && <span class="doux"><Icon id="materiaux" /> <b class="chiffre">{Math.floor(loot.materials)}</b></span>}
      {loot.items.length > 0 && <span>{loot.items.map((i) => <i key={i.id} class={`pastille r-${i.rarity}`} title={itemData(i.base).name} />)}</span>}
    </p>
  );
}
/** Millisecondes d'affichage des quatre armes, après un changement. */
const SLOTS_SHOWN = 2000;
function Slots() {
  const m = useMission((_, s) => `${s.player.slot}|${s.player.weapons.join()}`);
  const s = store.api.getState()!;
  const { slot, weapons, magazines } = s.player;
  const [open, setOpen] = useState(false);
  const before = useRef<{ mission: number; slot: number } | null>(null);
  useEffect(() => {
    const old = before.current;
    before.current = { mission: m.id, slot };
    if (!old || old.mission !== m.id || old.slot === slot) return;
    setOpen(true);
    const timer = setTimeout(() => setOpen(false), SLOTS_SHOWN);
    return () => clearTimeout(timer);
  }, [slot, m.id]);
  if (!open) return null;
  return (
    <ol class="perso-armes" aria-label="Tes armes">
      {weapons.map((id, i) => {
        const item = itemById(s, id), spare = item && i !== slot ? magazines[item.id]?.ammo : undefined;
        return (
          <li key={i} class={`${i === slot ? 'en-main' : ''} ${item ? '' : 'vide'}`} title={item ? itemData(item.base).name : 'Mains nues'}>
            <Icon id={item?.base ?? 'poings'} /><kbd>{keyLabel(`arme_${(i + 1) as 1 | 2 | 3 | 4}`)}{spare !== undefined && ` · ${spare}`}</kbd>
          </li>
        );
      })}
    </ol>
  );
}
export const slow = (s: GameState, u: Unit): boolean => Math.abs(vehicleById(s, u.vehicleId)?.speed ?? 0) <= TRAFFIC.drive.exitMaxSpeed;

function Fallen() {
  const m = useMission((x, s) => { const u = hero(s); return `${u?.life}${Math.ceil(u?.downTimeLeft ?? -1)}${u?.vehicleId}${team(x).filter(isActive).length}`; });
  const u = hero();
  if (u?.life !== 'a_terre') return null;
  const helped = team(m).some(isActive);
  return (
    <div class="perso-terre" role="alert">
      <h2>{fallOf(store.api.getState()!)?.what ?? 'Tu es à terre'}</h2>
      {helped && u.downTimeLeft !== null && <b class="chiffre">{clock(u.downTimeLeft)}</b>}
      {helped && u.downTimeLeft !== null && u.vehicleId !== null && <p>Le temps s'arrête en voiture</p>}
      <p>{helped ? <>Un de tes hommes te relève dès que c'est calme. <kbd>{keyLabel('pause')}</kbd> pour en envoyer un</> : 'Personne pour te relever : ce sera l\'hôpital, ou la prison si la police est là'}</p>
    </div>
  );
}

