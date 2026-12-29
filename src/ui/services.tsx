/** Comptoirs de la ville : receleur, boutique, avocat, concessionnaire, hôpital, et le commerçant qu'on rackette. */
import { useState } from 'preact/hooks';
import { fencePrice, lawyerPrice, sellableGoods, supplyPrice } from '../core/economy';
import { bagSize, hasSupply } from '../core/player';
import { fairDues } from '../core/world/racket';
import { SUPPLY_IDS, type FenceId, type GameState, type Good, type ServiceDef, type ShopId, type SupplyId } from '../core/types';
import { ACTIONS, CLOCK, FINANCE, GOODS, PLAYER, SHOPS } from '../data';
import { placesText } from './bag';
import { Dealer, cash } from './estate';
import { Icon } from './icons';
import { Bar, Button, Price, Purses, whyNot } from './parts';
import { managementKey, store, useGame } from './store';
import { closedNote, serviceNote } from './text-v4';
import { FAMILIES, SERVICE_NAMES, clock, money, pct, specialty, unlockHint } from './text';

export function openService(service: ServiceDef): void {
  store.openModal({ title: SERVICE_NAMES[service.kind](service.fenceId), body: () => <Counter service={service} /> });
}
function Counter({ service }: { service: ServiceDef }) {
  const s = useGame(managementKey);
  const shut = serviceNote(s, service);
  return (
    <div class="pile-fiche">
      <p class="ligne"><span class="doux">Tu as</span><Purses named dirty={s.player.cash + s.finance.dirty} clean={s.resources.money} /></p>
      {service.kind === 'receleur' && service.fenceId && <Fence s={s} id={service.fenceId} shut={shut} />}
      {service.kind === 'boutique' && <Supplies s={s} where="boutique" shut={shut} />}
      {service.kind === 'concessionnaire' && <Dealer s={s} />}
      {service.kind === 'avocat' && <Lawyer s={s} />}
      {service.kind === 'hopital' && <Hospital s={s} />}
    </div>
  );
}

// --- Receleur -------------------------------------------------------------------------------

function Fence({ s, id, shut }: { s: GameState; id: FenceId; shut: string | null }) {
  const [skip, setSkip] = useState<ReadonlySet<number>>(new Set());
  const data = FINANCE.fences[id], fence = s.finance.fences[id], special = specialty(id);
  if (data.unlock && !s.unlocks.includes(data.unlock)) return <p class="doux">{data.name} ne travaille pas avec toi. {unlockHint(data.unlock)}.</p>;
  const all = sellableGoods(s), inBag = new Set(s.player.bag.map((g) => g.id));
  const wanted = all.filter((g) => fencePrice(s, id, g) > 0), chosen = wanted.filter((g) => !skip.has(g.id));
  const total = chosen.reduce((n, g) => n + fencePrice(s, id, g), 0), left = Math.max(0, data.dailyCap - fence.bought);
  const command = { type: 'sell_goods', fenceId: id, goodIds: chosen.map((g) => g.id) } as const;
  const flip = (g: Good) => { const next = new Set(skip); if (!next.delete(g.id)) next.add(g.id); setSkip(next); store.sound('clic'); };
  return (
    <>
      <p>Aujourd'hui il paie <b class="chiffre">{pct(fence.rate)}</b> du prix, et <b class="chiffre">{pct(fence.rate + data.tasteBonus)}</b> pour {FAMILIES[fence.taste]}.</p>
      <p class="pied-note">{special && <><b>{special}</b>, toujours. </>}Il peut encore acheter pour {money(left)} aujourd'hui. {special ? 'Son prix change' : 'Ses goûts changent'} dans {clock(fence.changesAt - s.time.now)}.</p>
      {all.length ? (
        <ul class="liste-sobre">
          {all.map((g) => {
            const { name, family, rare } = GOODS[g.kind], price = fencePrice(s, id, g), on = price > 0 && !skip.has(g.id);
            return (
              <li key={g.id}>
                <button type="button" class="ligne-clic" aria-pressed={on} aria-disabled={price > 0 ? undefined : 'true'} onClick={() => (price > 0 ? flip(g) : store.sound('refus'))}>
                  <i class="case">{on && <Icon id="valide" />}</i>
                  <span class="grandit">{name}<small>{inBag.has(g.id) ? 'dans ton sac' : 'à la planque'}{family === fence.taste && ', ce qu\'il cherche'}{rare && ', pièce rare : on en parlera'}</small></span>
                  <b class={`chiffre ${price > 0 ? 'sale' : 'doux'}`}>{price > 0 ? money(price) : 'n\'en veut pas'}</b>
                </button>
              </li>
            );
          })}
        </ul>
      ) : <p class="doux">Tu n'as rien à lui vendre. Les maisons sont pleines de choses qui l'intéressent.</p>}
      {wanted.length > 0 && <Button kind="plein" command={command} why={chosen.length ? whyNot(s, command, { say: { deja_fait: 'Il a assez acheté pour aujourd\'hui' } }) : 'Choisis au moins un objet'}>Vendre {chosen.length > 1 ? `${chosen.length} objets` : 'l\'objet'} <b class="chiffre">+{money(total)}</b></Button>}
      {total > left && left > 0 && <p class="pied-note">Il s'arrêtera à son plafond : le reste te restera.</p>}
      <Supplies s={s} where="receleur" shut={shut} />
    </>
  );
}
/** La taille d'un sac vient des données, jamais de sa phrase. */
const supplyNote = (id: SupplyId): string => (id === 'sac' ? `${placesText(PLAYER.bag.sac)}.` : id === 'grand_sac' ? `${placesText(PLAYER.bag.grand_sac)}.` : PLAYER.supplies[id].description);
function Supplies({ s, where, shut }: { s: GameState; where: 'receleur' | 'boutique'; shut: string | null }) {
  const list = SUPPLY_IDS.filter((id) => PLAYER.supplies[id].where === where);
  return (
    <>
      {where === 'receleur' && <h3>Son matériel {shut && <small class="doux">{shut.toLowerCase()}</small>}</h3>}
      <ul class="liste-sobre">
        {list.map((id) => {
          const x = PLAYER.supplies[id], command = { type: 'buy_supply', supplyId: id } as const;
          const own = hasSupply(s, id) || (id === 'sac' && hasSupply(s, 'grand_sac'));
          return (
            <li key={id}>
              <span class="grandit">{x.name}<small>{supplyNote(id)}</small></span>
              {own ? <small class="mieux">À toi</small> : <Button command={command} why={whyNot(s, command, { cost: cash(supplyPrice(s, id)), clean: x.purse === 'propre', say: { pas_encore_disponible: 'Fermé' } })}><Price value={supplyPrice(s, id)} clean={x.purse === 'propre'} /></Button>}
            </li>
          );
        })}
      </ul>
      {where === 'boutique' ? <p class="pied-note">On se change dans « Sac et tenue ».</p> : <p class="pied-note">Ton sac actuel : {placesText(bagSize(s))}.</p>}
    </>
  );
}

// --- Avocat, hôpital -------------------------------------------------------------------------

export function Lawyer({ s }: { s: GameState }) {
  const { lawyer, suspicion } = FINANCE, left = s.finance.lawyerUntil - s.time.now;
  const command = { type: 'hire_lawyer' } as const;
  return (
    <>
      <p class="ligne"><span class="doux">Soupçon du fisc</span><b class="chiffre">{Math.round(s.finance.suspicion)} sur 100</b></p>
      <p class="pied-note">Seul, il baisse de {suspicion.decayPerDay} par jour. Avec un avocat, de {suspicion.decayPerDay + suspicion.lawyerPerDay}. S'il est en poste au moment d'une saisie, ton bien est seulement gelé.</p>
      {left > 0 ? <p class="mieux">Il travaille pour toi, encore <b class="chiffre">{clock(left)}</b>.</p>
        : <Button kind="plein" command={command} why={whyNot(s, command, { cost: cash(lawyerPrice(s)), clean: true, unlock: 'avocat' })}>L'engager pour {clock(lawyer.duration)} <Price value={lawyerPrice(s)} clean /></Button>}
    </>
  );
}
function Hospital({ s }: { s: GameState }) {
  const me = s.mission?.units.find((u) => u.manId === s.player.man.id);
  return (
    <>
      {me && <p class="ligne"><span class="doux">Ta vie</span><b class="chiffre">{Math.ceil(me.hp)}/{me.stats.maxHp}</b></p>}
      {me && <Bar value={me.hp} max={me.stats.maxHp} tone="vie" label="Vie" />}
      <p class="doux">On t'amène ici si tu tombes et que personne ne te relève : tu perds l'argent que tu as sur toi, et {clock(PLAYER.hospital.duration)}.</p>
      <p class="pied-note">Rentrer à la planque te remet sur pied. Dehors, une trousse arrête un saignement.</p>
    </>
  );
}

// --- Racket ----------------------------------------------------------------------------------

export function openRacket(shopId: ShopId): void {
  store.openModal({ title: SHOPS[shopId].name, body: () => <Racket shopId={shopId} /> });
}
function Racket({ shopId }: { shopId: ShopId }) {
  const s = useGame(managementKey);
  const { collecte } = ACTIONS, [min, max] = collecte.amount, fair = fairDues();
  const [amount, setAmount] = useState(fair);
  const shop = s.shops[shopId], can = Math.floor(shop.wealth / collecte.wealthPerDollar), after = Math.max(0, shop.wealth - Math.min(amount, can) * collecte.wealthPerDollar);
  const command = { type: 'collect_racket', shopId, amount } as const;
  const why = whyNot(s, command, { say: { pas_encore_disponible: shop.nextDueAt <= s.time.now && closedNote(s, store.api.map.shops.find((x) => x.id === shopId)!.buildingId) || `Il a déjà payé. Repasse dans ${clock(shop.nextDueAt - s.time.now)}`, pas_au_calme: 'Pas pendant une action' } });
  return (
    <div class="pile-fiche">
      <p class="ligne"><span class="doux">Ses affaires</span><b class="chiffre">{Math.round(shop.wealth)} sur 100</b></p>
      <Bar value={shop.wealth} max={100} tone={shop.wealth < collecte.ruinAt + 20 ? 'danger' : 'ambre'} label="Ses affaires" />
      <div class="reglette">
        <span>Tu demandes</span><b class={`chiffre ${amount > fair ? 'trop' : 'sale'}`}>{money(amount)}</b>
        <input class={`somme ${amount > fair ? 'trop' : ''}`} type="range" min={min} max={max} step={10} value={amount} aria-label="Somme demandée"
          style={{ '--part': `${((amount - min) / (max - min)) * 100}%` }} onInput={(e) => setAmount(Number(e.currentTarget.value))} />
        <small>{amount <= fair ? 'Une somme qu\'il accepte sans histoire' : 'Trop : il peut appeler la police, ou un autre gang'}</small>
      </div>
      {can < amount && <p class="pied-note">Il n'a que {money(can)}.</p>}
      {after <= collecte.ruinAt && <p class="moins">À ce prix il ferme : plus rien à prendre pendant {CLOCK.weekDays} jours.</p>}
      <Button kind="plein" command={command} why={why} onClick={() => store.closeModal()}>Encaisser</Button>
      <p class="pied-note">Une fois tous les {CLOCK.weekDays} jours. Ses affaires remontent d'elles-mêmes entre deux passages.</p>
    </div>
  );
}
