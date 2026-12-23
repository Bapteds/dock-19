/** Ce qui le tient loin de la rue : l'hôpital, l'arrestation et son choix, la prison. */
import { sentenceOf } from '../core/player';
import { itemById } from '../core/query';
import type { EntityId, GameState, PlayerStatus } from '../core/types';
import { fallOf } from './blame';
import { cash } from './estate';
import { Icon } from './icons';
import { Button, Price, whyNot } from './parts';
import { store, useGame } from './store';
import { clock, itemData, many, money } from './text';

/** Dernière arme en main vue en ville : à l'hôpital, elle n'y est plus. */
let inHand: { id: EntityId; name: string } | null = null;
/** Objets de son sac, vus en ville : à l'hôpital, `player` les a rangés dans la cachette. */
let carried: EntityId[] = [];
/** Hommes sortis avec lui : ceux qui manquent à l'appel après sa chute sont morts. */
let went: { id: EntityId; name: string }[] = [];
/** D'où il sort : l'annonce de sa liberté arrive quand il n'y est déjà plus. */
let from: PlayerStatus['kind'] = 'libre';
export const cameFrom = (): PlayerStatus['kind'] => from;
/** À chaque image : retient l'arme en main, et pose la question tant qu'il est au poste. */
export function watchStatus(s: GameState): void {
  if (s.player.status.kind !== 'libre') from = s.player.status.kind;
  if (s.player.status.kind === 'arrete' && s.phase !== 'bilan' && !store.local.modals.length) openSentence();
  if (s.phase !== 'mission' || !s.mission?.sortie?.player) return;
  const item = itemById(s, s.player.weapons[s.player.slot]);
  carried = s.player.bag.map((g) => g.id);
  went = s.mission.units.flatMap((u) => (u.faction === 'equipe' && u.manId !== null && s.men.some((m) => m.id === u.manId) ? [{ id: u.manId, name: u.name }] : []));
  inHand = item && { id: item.id, name: itemData(item.base).name };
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
  return left === null ? null : kind === 'arrete' ? 'Tu es au poste : avocat ou peine' : `Tu es ${PLACES[kind]}, encore ${clock(left)}`;
}
function Left() {
  const s = useGame((x) => Math.ceil(awayLeft(x) ?? 0));
  return <b class="chiffre">{clock(awayLeft(s) ?? 0)}</b>;
}
export function openHospital(lost: number): void {
  const s = store.api.getState()!;
  const gun = inHand && !s.player.weapons.includes(inHand.id) ? inHand : null;
  // Seulement ce qui est vraiment dans la cachette.
  const safe = s.finance.goods.filter((g) => carried.includes(g.id)).length, fall = fallOf(s);
  const dead = went.filter((w) => !s.men.some((m) => m.id === w.id)).map((w) => w.name);
  store.openModal({
    title: 'Réveil à l\'hôpital',
    body: () => (
      <>
        <p>{fall ? `${fall.what}, ${fall.street}` : 'Personne ne t\'a relevé à temps'}. Tu es soigné{lost >= 1 ? ', mais tes poches sont vides' : ''}.</p>
        <ul class="faits">
          {lost >= 1 && <li><Icon id="argent" />Argent sale sur toi<em>−{money(lost)}</em></li>}
          {gun && <li><Icon id="alerte" />Arme en main<em>{gun.name}, perdu</em></li>}
          {dead.length > 0 && <li><Icon id="mort" /><span class="grandit">{dead.length > 1 ? 'Morts' : 'Mort'}</span><em>{dead.join(', ')}</em></li>}
          {safe > 0 && <li class="victoire"><Icon id="stock" />Ton sac est à l'abri<em>{many(safe, 'objet')}</em></li>}
          {lost < 1 && !gun && !safe && !dead.length && <li><Icon id="valide" />Tu n'avais rien à perdre</li>}
          <li><Icon id="horloge" />Tu peux ressortir dans<span class="faits-temps"><Left /></span></li>
        </ul>
        <p class="doux hopital-suite">La planque est intacte. En attendant, tes hommes peuvent travailler.</p>
        <div class="actions"><Button kind="plein" autoFocus onClick={() => store.closeModal()}>Retour à la planque</Button></div>
      </>
    ),
  });
}

// --- Avocat ou peine -------------------------------------------------------------------------

export function openSentence(): void {
  store.openModal({ title: 'Arrêté', dismissable: false, body: () => <Sentence /> });
}
function Sentence() {
  const s = useGame((x) => `${x.player.status.kind}|${Math.floor(x.resources.money)}`);
  const { lawyer, duration } = sentenceOf(s);
  const pay = { type: 'choose_sentence', choice: 'avocat' } as const, serve = { type: 'choose_sentence', choice: 'peine' } as const;
  const close = () => store.closeModal(true);
  return (
    <>
      <p>La police t'a pris. Ce que tu avais sur toi est saisi, la planque ne risque rien.</p>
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
