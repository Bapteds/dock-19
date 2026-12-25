/** Ce qui le tient loin de la rue : l'hôpital, l'arrestation et son choix, la prison. */
import { isManAvailable } from '../core/economy';
import { sentenceOf } from '../core/player';
import { V4_OPEN, itemById } from '../core/query';
import { pettyFiles } from '../core/crime';
import { facesTrial } from '../core/justice';
import type { EntityId, GameState, PlayerStatus } from '../core/types';
import { fallOf } from './blame';
import { cash } from './estate';
import { Icon } from './icons';
import { Button, Price, whyNot } from './parts';
import { store, useGame } from './store';
import { clock, itemData, many, money } from './text';
import { openTrial } from './trial';

/** Arme en main, protection et accessoire vus en ville : à l'hôpital, ils n'y sont plus. */
let onHim: { id: EntityId; name: string }[] = [];
/** Objets de son sac, vus en ville : à l'hôpital, `player` les a rangés dans la cachette. */
let carried: EntityId[] = [];
/** Hommes sortis avec lui. `home` : rentré debout avant sa chute. Ceux qui manquent à l'appel ensuite étaient déjà morts. */
let went: { id: EntityId; name: string; home: boolean }[] = [];
/** D'où il sort : l'annonce de sa liberté arrive quand il n'y est déjà plus. */
let from: PlayerStatus['kind'] = 'libre';
export const cameFrom = (): PlayerStatus['kind'] => from;
/** À chaque image : retient l'arme en main, et pose la question tant qu'il est au poste. */
export function watchStatus(s: GameState): void {
  if (s.player.status.kind !== 'libre') from = s.player.status.kind;
  if (s.player.status.kind === 'arrete' && s.phase !== 'bilan' && !store.local.modals.length) openSentence();
  if (s.phase !== 'mission' || !s.mission?.sortie?.player) return;
  const { protection, accessoire } = s.player.man.equipment;
  carried = s.player.bag.map((g) => g.id);
  went = s.mission.units.flatMap((u) => (u.faction === 'equipe' && u.manId !== null && s.men.some((m) => m.id === u.manId) ? [{ id: u.manId, name: u.name, home: u.life === 'parti' && u.hp > 0 }] : []));
  onHim = [s.player.weapons[s.player.slot], protection, accessoire].flatMap((id) => { const item = itemById(s, id); return item ? [{ id: item.id, name: itemData(item.base).name }] : []; });
}

/** Secondes avant de ressortir, ou null s'il est libre. Au poste : 0, il doit choisir. */
export function awayLeft(s: GameState): number | null {
  const { status } = s.player;
  return status.kind === 'libre' ? null : status.kind === 'arrete' ? 0 : Math.max(0, status.until - s.time.now);
}
const PLACES = { libre: '', hopital: 'à l\'hôpital', arrete: 'au poste', prison: 'en prison' } as const;
/** « Tu es à l'hôpital, encore 0:42 », ou null. */
export function awayText(s: GameState): string | null {
  const left = awayLeft(s), { kind } = s.player.status;
  return left === null ? null : kind === 'arrete' ? (onTrial(s) ? 'Tu es au tribunal' : 'Tu es au poste : avocat ou peine') : `Tu es ${PLACES[kind]}, encore ${clock(left)}`;
}
function Left() {
  const s = useGame((x) => Math.ceil(awayLeft(x) ?? 0));
  return <b class="chiffre">{clock(awayLeft(s) ?? 0)}</b>;
}
/** Le sort de ceux qui étaient avec lui, vivants puis morts. `bad` : indisponible. */
function crewFate(s: GameState): { alive: { text: string; bad: boolean }[]; dead: string[] } {
  const firsts = went.map((w) => w.name.split(' ')[0]!), short = (w: { name: string }) => (firsts.filter((f) => f === w.name.split(' ')[0]).length > 1 ? w.name : w.name.split(' ')[0]!);
  const dead: string[] = [], grave: string[] = [], hurtFled: string[] = [], fled: string[] = [];
  for (const w of went) {
    const man = s.men.find((m) => m.id === w.id);
    if (!man) dead.push(short(w));
    else if (man.injury?.severity === 'grave') grave.push(short(w));
    else if (!w.home) (man.injury ? hurtFled : fled).push(short(w));
  }
  const say = (names: string[], one: string, all: string, bad = false) => (names.length ? [{ text: `${names.join(', ')} : ${names.length > 1 ? all : one}`, bad }] : []);
  return { alive: [...say(grave, 'gravement blessé', 'gravement blessés', true), ...say(hurtFled, 'enfui, blessé', 'enfuis, blessés'), ...say(fled, 'enfui', 'enfuis')], dead };
}
export function openHospital(lost: number): void {
  const s = store.api.getState()!;
  const gone = onHim.filter((i) => !itemById(s, i.id));
  // Seulement ce qui est vraiment dans la cachette.
  const safe = s.finance.goods.filter((g) => carried.includes(g.id)).length, fall = fallOf(s);
  const { alive, dead } = crewFate(s);
  store.openModal({
    title: 'Réveil à l\'hôpital',
    body: () => (
      <>
        <p>{fall ? `${fall.what}, ${fall.street}` : 'Personne ne t\'a relevé à temps'}. Tu es soigné{lost >= 1 ? ', mais tes poches sont vides' : ''}.</p>
        <ul class="faits">
          {lost >= 1 && <li><Icon id="argent" />Argent sale sur toi<em>−{money(lost)}</em></li>}
          {gone.length > 0 && <li><Icon id="alerte" />Équipement perdu<em>{gone.map((i) => i.name).join(', ')}</em></li>}
          {alive.length > 0 && <li><Icon id="hommes" />Tes hommes<em class="sort">{alive.map((a) => <span key={a.text} class={a.bad ? '' : 'sauf'}>{a.text}</span>)}</em></li>}
          {dead.length > 0 && <li><Icon id="mort" /><span class="grandit">{dead.length > 1 ? 'Morts' : 'Mort'} avant ta chute</span><em>{dead.join(', ')}</em></li>}
          {safe > 0 && <li class="victoire"><Icon id="stock" />Ton sac est à l'abri<em>{many(safe, 'objet')}</em></li>}
          {lost < 1 && !gone.length && !safe && !dead.length && !alive.some((a) => a.bad) && <li><Icon id="valide" />Tu n'avais rien à perdre</li>}
          <li><Icon id="horloge" />Tu peux ressortir dans<span class="faits-temps"><Left /></span></li>
        </ul>
        <p class="doux hopital-suite">La planque est intacte.{s.men.some((m) => isManAvailable(s, m.id)) ? ' En attendant, tes hommes peuvent travailler.' : ''}</p>
        <div class="actions"><Button kind="plein" autoFocus onClick={() => store.closeModal()}>Retour à la planque</Button></div>
      </>
    ),
  });
}

// --- Avocat ou peine -------------------------------------------------------------------------

/** Avec un dossier contre lui, le procès remplace le choix entre l'avocat et la peine. */
export const onTrial = (s: GameState): boolean => V4_OPEN && s.player.status.kind === 'arrete' && (s.justice.trial !== null || facesTrial(s));
export function openSentence(): void {
  if (onTrial(store.api.getState()!)) { openTrial(); return; }
  store.openModal({ title: 'Arrêté', dismissable: false, body: () => <Sentence /> });
}
function Sentence() {
  const s = useGame((x) => `${x.player.status.kind}|${Math.floor(x.resources.money)}`);
  const { lawyer, duration } = sentenceOf(s), petty = pettyFiles(s);
  const pay = { type: 'choose_sentence', choice: 'avocat' } as const, serve = { type: 'choose_sentence', choice: 'peine' } as const;
  const close = () => store.closeModal(true);
  return (
    <>
      <p>La police t'a pris. Ce que tu avais sur toi est saisi, la planque ne risque rien.</p>
      {petty.length > 0 && <p class="pied-note">{petty.length > 1 ? `${petty.length} petits dossiers à ton nom se ferment` : 'Un petit dossier à ton nom se ferme'} avec, sans procès.</p>}
      <ul class="faits">
        <li><Icon id="influence" /><span class="grandit">Un bon avocat<small class="doux"> dehors tout de suite</small></span><Price value={lawyer} clean /></li>
        <li><Icon id="cadenas" /><span class="grandit">Purger la peine<small class="doux"> tes hommes se débrouillent sans toi</small></span><b class="chiffre">{clock(duration)}</b></li>
      </ul>
      <div class="actions">
        <Button command={serve} why={whyNot(s, serve)} onClick={close}>Purger la peine</Button>
        <Button kind="plein" command={pay} why={whyNot(s, pay, { cost: cash(lawyer), clean: true })} onClick={close}>Payer l'avocat</Button>
      </div>
    </>
  );
}
