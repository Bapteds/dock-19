/** Réveil à l'hôpital, après une chute dont personne ne l'a relevé. */
import { itemById } from '../core/query';
import type { EntityId, GameState } from '../core/types';
import { Icon } from './icons';
import { Button } from './parts';
import { store, useGame } from './store';
import { clock, itemData, money } from './text';

/** Dernière arme en main vue en ville : à l'hôpital, elle n'y est plus. */
let inHand: { id: EntityId; name: string } | null = null;
export function watchHand(s: GameState): void {
  if (s.phase !== 'mission' || !s.mission?.sortie?.player) return;
  const item = itemById(s, s.player.weapons[s.player.slot]);
  inHand = item && { id: item.id, name: itemData(item.base).name };
}

/** Secondes avant de ressortir, ou null s'il n'y est pas. */
export const hospitalLeft = (s: GameState): number | null => (s.player.status.kind === 'hopital' ? Math.max(0, s.player.status.until - s.time.now) : null);
function Left() {
  const s = useGame((x) => Math.ceil(hospitalLeft(x) ?? 0));
  return <b class="chiffre">{clock(hospitalLeft(s) ?? 0)}</b>;
}
export function openHospital(_until: number, lost: number): void {
  const s = store.api.getState()!;
  const gun = inHand && !s.player.weapons.includes(inHand.id) ? inHand : null;
  store.openModal({
    title: 'Réveil à l\'hôpital',
    body: () => (
      <>
        <p>Personne ne t'a relevé à temps. Tu es soigné{lost >= 1 ? ', mais tes poches sont vides' : ''}.</p>
        <ul class="faits">
          {lost >= 1 && <li><Icon id="argent" />Argent sur toi<em>−{money(lost)}</em></li>}
          {gun && <li><Icon id="alerte" />Arme en main<em>{gun.name}, perdu</em></li>}
          {lost < 1 && !gun && <li><Icon id="valide" />Tu n'avais rien à perdre</li>}
          <li><Icon id="horloge" />Tu peux ressortir dans<span class="faits-temps"><Left /></span></li>
        </ul>
        <p class="doux hopital-suite">L'argent et le stock de la planque sont intacts. En attendant, tes hommes peuvent travailler.</p>
        <div class="actions"><Button kind="plein" autoFocus onClick={() => store.closeModal()}>Retour à la planque</Button></div>
      </>
    ),
  });
}
