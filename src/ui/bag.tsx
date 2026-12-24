/** Sac et tenue : ce qu'il a sur lui, et ce qu'on voit de lui. */
import { V4_OPEN } from '../core/query';
import { bagSize, hasSupply } from '../core/player';
import { OUTFIT_IDS, type Good } from '../core/types';
import { GOODS, PLAYER } from '../data';
import { Icon } from './icons';
import { Button, whyNot } from './parts';
import { store, useGame } from './store';
import { money } from './text';

/** Places prises : un trait par place, comme la taille des objets. */
export function Places({ goods, size }: { goods: readonly Good[]; size: number }) {
  const used = goods.reduce((n, g) => n + GOODS[g.kind].size, 0);
  return <span class="places" role="meter" aria-label="Places prises" aria-valuenow={used} aria-valuemin={0} aria-valuemax={size}>{Array.from({ length: size }, (_, i) => <i key={i} class={i < used ? 'pris' : ''} />)}</span>;
}
export const placesText = (n: number): string => `${n} place${n > 1 ? 's' : ''}`;

export const BAG_TITLE = 'Sac et tenue';
export function openBag(): void {
  store.openModal({ title: BAG_TITLE, body: () => <BagBody /> });
}
function BagBody() {
  const s = useGame((x) => `${store.rev}|${x.player.bag.map((g) => g.id).join()}|${x.player.outfit}|${x.player.masked}|${Math.floor(x.player.cash)}|${V4_OPEN && x.crime.stain !== null}`);
  const { bag, outfit, masked, cash, keys } = s.player;
  const size = bagSize(s), used = bag.reduce((n, g) => n + GOODS[g.kind].size, 0);
  return (
    <>
      <p class="ligne"><span class="doux">Sac</span><span>{placesText(used)} sur {size}</span></p>
      <Places goods={bag} size={size} />
      {bag.length ? (
        <ul class="liste-sobre">
          {bag.map((g) => {
            const drop = { type: 'drop_good', goodId: g.id } as const;
            return (
              <li key={g.id}>
                <span class="grandit">{GOODS[g.kind].name}<small>{placesText(GOODS[g.kind].size)}{GOODS[g.kind].rare && ', pièce rare, très recherchée'}</small></span>
                <b class="chiffre" title="Prix de référence : le receleur en paie une part">{money(g.value)}</b>
                <Button command={drop} why={whyNot(s, drop)}>Laisser</Button>
              </li>
            );
          })}
        </ul>
      ) : <p class="doux">Vide.{size <= PLAYER.bag.poches && ' Un receleur vend de vrais sacs.'}</p>}
      <p class="ligne" style={{ marginTop: '.8rem' }}><span class="doux">Argent sur toi</span><b class="chiffre sale">{money(cash)}</b></p>
      {keys.length > 0 && <p class="ligne"><span class="doux">Clés volées</span><span>{keys.length}</span></p>}
      <h3 style={{ margin: '1rem 0 .4rem' }}>Tenue</h3>
      <div class="puces">
        {OUTFIT_IDS.map((id) => {
          const own = hasSupply(s, id), command = { type: 'wear', outfit: id, masked } as const;
          return <Button key={id} pressed={id === outfit} command={id === outfit ? undefined : command} why={id === outfit ? null : own ? whyNot(s, command) : 'En boutique'} label={`${PLAYER.supplies[id].name}. ${PLAYER.supplies[id].description}`}>{PLAYER.supplies[id].name}</Button>;
        })}
      </div>
      <p class="pied-note" style={{ margin: '.4rem 0 .7rem' }}>{PLAYER.supplies[outfit].description}</p>
      {V4_OPEN && s.crime.stain && <div class="acte tache"><span class="grandit"><b class="moins">Tes vêtements sont tachés</b><small>On te remarque plus vite, et celui qui les voit peut te dénoncer. Change de tenue, ou lave-toi.</small></span>
        <Button command={{ type: 'wash_clothes' }} why={whyNot(s, { type: 'wash_clothes' }, { say: { hors_de_portee: 'À la planque ou chez toi', mauvaise_phase: 'À la planque ou chez toi' } })}>Se laver</Button></div>}
      <Button pressed={masked} command={{ type: 'wear', outfit, masked: !masked }} why={hasSupply(s, 'masque') ? whyNot(s, { type: 'wear', outfit, masked: !masked }) : 'Il te faut une cagoule : en boutique'}>
        <Icon id="hommes" /> {masked ? 'Ôter la cagoule' : 'Mettre la cagoule'}
      </Button>
      <p class="pied-note" style={{ marginTop: '.4rem' }}>{PLAYER.supplies.masque.description}</p>
    </>
  );
}
