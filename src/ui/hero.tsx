/** L'écran du personnage en ville : ce qu'il faut pour jouer au clavier et à la souris, rien de plus. La pause rend celui des ordres. */
import { isActive, itemById, streetAt, vehicleById } from '../core/query';
import type { GameState, Unit } from '../core/types';
import { DISTRICTS, STREETS, TRAFFIC, WEAPONS } from '../data';
import { Dashboard, HudButtons } from './city';
import { Heat, Mission, doing, policeIn } from './combat';
import { hasChoice, hero, proposal, spotted } from './direct';
import { GuideCard } from './guide';
import { Icon, Portrait } from './icons';
import { keyLabel } from './keyboard';
import { MiniMap, currentDistrict } from './map';
import { team } from './orders';
import { Bar, Plaque } from './parts';
import { strolling } from './places';
import { store, useMission } from './store';
import { BODY, REASONS, clock, int, itemData } from './text';

export function HeroHud() {
  return (
    <>
      <section class="perso" aria-label="Ton personnage"><GuideCard /><Followers /><Sheet /></section>
      <section class="hud-mission" aria-label="Où tu es"><Where /></section>
      <section class="coin leger" aria-label="Carte"><MiniMap /></section>
      <div class="perso-centre"><Fallen /><Offer /><Dashboard bare /></div>
    </>
  );
}

function Where() {
  const m = useMission((x, s) => {
    const u = hero(s);
    return [strolling(x), u && streetAt(store.api.map, u.pos), currentDistrict(s), x.stage, s.heist.done === 0, s.police.heat >= 1 || s.police.level > 0 || policeIn(s) !== null, store.rev].join('|');
  });
  const s = store.api.getState()!;
  const u = hero(s);
  if (!u) return null;
  const street = streetAt(store.api.map, u.pos);
  const district = currentDistrict(s);
  const alert = m.stage === 'action';
  return (
    <>
      {strolling(m) ? (
        <div class="bloc">
          <header class="mission-tete"><Plaque tone={s.streets[street].owner === 'joueur' ? 'equipe' : 'gang'} small>{STREETS[street].name}</Plaque><HudButtons /></header>
          <p class={`etape seule ${m.stage}`}>{DISTRICTS[district].name}. {alert ? 'En alerte' : `Pas ${spotted(m, 'repéré')}`}</p>
          {!alert && s.heist.done === 0 && district === 'banlieue' && <p class="premiers-pas">La flèche mène à l'épicerie, ton premier coup.</p>}
        </div>
      ) : <Mission />}
      {(s.police.heat >= 1 || s.police.level > 0 || policeIn(s) !== null) && <Heat />}
    </>
  );
}

// --- Le personnage --------------------------------------------------------------------------

const wounds = (u: Unit) => (['jambe', 'bras', 'torse'] as const).filter((p) => u.wounds[p] > 0);
const reloading = (u: Unit): number | null => (u.action === 'recharge' && u.actionTotal > 0 ? Math.round((1 - u.actionLeft / u.actionTotal) * 20) / 20 : null);
function Sheet() {
  const m = useMission((x, s) => {
    const u = hero(s);
    if (!u) return '';
    const { player } = s;
    return [Math.ceil(u.hp), u.life, wounds(u).join(), u.bleeding > 0, u.vehicleId, u.weapon.id, u.weapon.ammo, u.weapon.reserve, reloading(u), u.accessory, u.accessoryUses, u.crouched,
      player.slot, player.weapons.join(), JSON.stringify(player.magazines), Math.floor(player.cash), Math.floor(x.loot.materials), x.loot.items.length].join('|');
  });
  const s = store.api.getState()!;
  const u = hero(s);
  if (!u) return null;
  const { loot } = m;
  const low = u.hp < u.stats.maxHp * 0.35;
  return (
    <div class={`perso-fiche ${low || u.bleeding > 0 ? 'danger' : ''}`}>
      <div class="perso-etat">
        <Portrait id={u.manId!} scar={false} />
        <div class="perso-corps">
          <span class="homme-ligne">
            <b class={`chiffre perso-vie ${low ? 'moins' : ''}`}><span class="sr">Vie </span>{Math.ceil(Math.max(0, u.hp))}</b>
            <Bar value={u.hp} max={u.stats.maxHp} tone={low ? 'danger' : 'vie'} label="Vie" />
          </span>
          <span class="homme-ligne perso-poches">
            <span title="Argent sale sur toi. Il est à l'abri une fois rentré à la planque."><Icon id="argent" /><b class="chiffre">{int(s.player.cash)}&nbsp;$</b> <small class="doux">sur toi</small></span>
            {loot.materials >= 1 && <span class="chiffre" title="Matériaux"><Icon id="materiaux" />{int(loot.materials)}</span>}
            {loot.items.map((i) => <i key={i.id} class={`pastille r-${i.rarity}`} title={itemData(i.base).name} />)}
          </span>
        </div>
      </div>
      {(u.bleeding > 0 || wounds(u).length > 0) && (
        <p class="perso-blessures">
          {u.bleeding > 0 && <span class="saigne"><Icon id="sang" />Tu saignes <kbd>{keyLabel('soin')}</kbd></span>}
          {wounds(u).map((p) => <span key={p}><Icon id={p} />{BODY[p].name} : {BODY[p].effect}</span>)}
        </p>
      )}
      {u.vehicleId === null && <Arms s={s} u={u} />}
    </div>
  );
}
function Arms({ s, u }: { s: GameState; u: Unit }) {
  const { weapon } = u;
  const gun = !WEAPONS[weapon.id].melee;
  const load = reloading(u);
  const { weapons, slot, magazines } = s.player;
  return (
    <div class="perso-armes">
      <p class="perso-main">
        <b>{WEAPONS[weapon.id].name}</b>
        {load !== null ? <span class="perso-recharge"><small>Recharge</small><Bar value={load} label="Recharge" /></span>
          : gun && <span class={`chiffre ${weapon.ammo <= weapon.magSize * 0.25 ? 'peu' : ''}`}>
            {weapon.ammo === 0 && weapon.reserve > 0 && <kbd>{keyLabel('recharger')}</kbd>}<b>{weapon.ammo}</b>/{weapon.reserve}</span>}
      </p>
      <ol>
        {weapons.map((id, i) => {
          const item = itemById(s, id);
          const spare = item && i !== slot ? magazines[item.id]?.ammo : undefined;
          return (
            <li key={i} class={`${i === slot ? 'en-main' : ''} ${item ? '' : 'vide'}`} title={item ? itemData(item.base).name : 'Mains nues'}>
              <kbd>{keyLabel(`arme_${(i + 1) as 1 | 2 | 3 | 4}`)}</kbd><Icon id={item?.base ?? 'poings'} />{spare !== undefined && <small class="chiffre">{spare}</small>}
            </li>
          );
        })}
        {u.accessory && <li class={`a-part ${u.accessoryUses ? '' : 'vide'}`} title={itemData(u.accessory).name}><kbd>{keyLabel('accessoire')}</kbd><Icon id={u.accessory} /><small class="chiffre">{u.accessoryUses}</small></li>}
      </ol>
    </div>
  );
}

/** Ceux qui l'accompagnent, en deux mots. Seul : rien. */
function Followers() {
  const m = useMission((x, s) => team(x).filter((u) => u !== hero(s)).map((u) => `${u.id}${u.life}${Math.ceil(u.hp)}${Math.ceil(u.downTimeLeft ?? -1)}${doing(u)}`).join());
  const men = team(m).filter((u) => u !== hero() && u.life !== 'parti');
  if (!men.length) return null;
  return (
    <ul class="perso-suite" aria-label="Tes hommes">
      {men.map((u) => (
        <li key={u.id} class={u.life}>
          <b>{u.name}</b>
          {isActive(u) ? <><Bar value={u.hp} max={u.stats.maxHp} tone={u.hp < u.stats.maxHp * 0.35 ? 'danger' : 'vie'} label={`Vie, ${u.name}`} /><small>{doing(u)}</small></>
            : <small class="moins">{u.life === 'mort' ? 'Mort' : u.downTimeLeft === null ? 'À terre, stabilisé' : <>À terre <b class="chiffre">{clock(u.downTimeLeft)}</b></>}</small>}
        </li>
      ))}
    </ul>
  );
}

// --- Au centre, en bas ------------------------------------------------------------------------

/** L'action de la touche « Agir », ou celle en cours. */
function Offer() {
  useMission((_, s) => {
    const u = hero(s);
    if (!u) return '';
    const p = proposal(s);
    return [u.life, u.vehicleId, slow(s, u), p?.id, p?.label, p?.reason, u.order?.type, doing(u), progress(u)].join('|');
  });
  const s = store.api.getState()!;
  const u = hero(s);
  if (!u || !isActive(u)) return null;
  const done = progress(u);
  if (u.order && done !== null) {
    return <p class="invite occupe"><b>{doing(u)}</b><Bar value={done} label={doing(u)} /><small>Bouge pour arrêter</small></p>;
  }
  if (u.vehicleId !== null) return slow(s, u) ? <p class="invite"><kbd>{keyLabel('agir')}</kbd><b>Descendre</b></p> : null;
  const p = proposal(s);
  if (!p) return null;
  return (
    <p class={`invite ${p.reason ? 'refus' : ''}`} key={p.id}>
      <kbd>{keyLabel('agir')}</kbd><b>{p.label}</b>{p.reason ? <small>{REASONS[p.reason]}</small> : hasChoice(s, p) && <small><kbd>{keyLabel('pause')}</kbd> autre choix</small>}
    </p>
  );
}
const progress = (u: Unit): number | null => (u.actionTotal > 0 && u.actionLeft > 0 ? Math.round((1 - u.actionLeft / u.actionTotal) * 20) / 20 : null);
const slow = (s: GameState, u: Unit): boolean => Math.abs(vehicleById(s, u.vehicleId)?.speed ?? 0) <= TRAFFIC.drive.exitMaxSpeed;

function Fallen() {
  const m = useMission((x, s) => { const u = hero(s); return `${u?.life}${Math.ceil(u?.downTimeLeft ?? -1)}${team(x).filter(isActive).length}`; });
  const u = hero();
  if (u?.life !== 'a_terre') return null;
  const helped = team(m).some(isActive);
  return (
    <div class="perso-terre" role="alert">
      <h2>Tu es à terre</h2>
      {helped && u.downTimeLeft !== null && <b class="chiffre">{clock(u.downTimeLeft)}</b>}
      <p>{helped ? <>Un de tes hommes te relève dès que c'est calme. <kbd>{keyLabel('pause')}</kbd> pour en envoyer un</> : 'Personne pour te relever : tu te réveilleras à l\'hôpital'}</p>
    </div>
  );
}
