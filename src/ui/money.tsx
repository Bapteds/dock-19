/** L'argent : le sale, le propre, comment l'un devient l'autre, et ce que le fisc en pense. Jamais un total des deux. */
import { useState } from 'preact/hooks';
import { isFrozen, isOverLimit, launderLimit, launderSources, type LaunderSource } from '../core/economy';
import type { GameState } from '../core/types';
import { BUSINESS, FINANCE, VENUES } from '../data';
import { propertyName } from './estate';
import { PanelHead } from './hideout';
import { Icon } from './icons';
import { whyNot } from './parts';
import { managementKey, store, useGame } from './store';
import { clock, money, pct, unlockHint, v3Open } from './text';

const sourceName = (id: string): string => (id in BUSINESS.types ? BUSINESS.types[id as keyof typeof BUSINESS.types].name : VENUES[id]?.name ?? propertyName(id));
const STAGES = { calme: 'Le fisc ne te regarde pas', controle: 'Contrôle en cours', gel: 'Un bien est gelé', saisie: 'Saisie annoncée' } as const;

export function Money() {
  const s = useGame(managementKey);
  const { dirty, goods } = s.finance, { stashRisk, raidShare } = FINANCE.theft;
  const worth = goods.reduce((n, g) => n + g.value, 0);
  return (
    <>
      <PanelHead title="Argent" />
      <div class="defile">
        <div class="compte-total">
          <div><b class="chiffre sale">{money(dirty)}</b><small>Sale, dans la cachette. Paie les hommes, les armes, le matériel</small></div>
          <div><b class="chiffre propre">{money(s.resources.money)}</b><small>Propre, en banque. Paie les business, les biens, l'avocat</small></div>
        </div>
        {stashRisk > 0 && <p class="pied-note"><Icon id="alerte" /> L'argent de la cachette peut être volé : {pct(stashRisk)} de risque par jour, et {pct(raidShare)} de la somme part.</p>}
        <Pocket s={s} />
        {goods.length > 0 && <p class="ligne"><span class="doux">{goods.length} objet{goods.length > 1 ? 's' : ''} volé{goods.length > 1 ? 's' : ''} à écouler</span><b class="chiffre" title="Prix de référence : un receleur en paie une part">{money(worth)}</b></p>}
        <h3>Blanchir</h3>
        <Laundry s={s} />
        {v3Open(store.api.map) && <Tax s={s} />}
      </div>
    </>
  );
}
/** Ce qu'il emporte avant de sortir. */
function Pocket({ s }: { s: GameState }) {
  const stash = Math.floor(s.finance.dirty), on = Math.floor(s.player.cash), all = stash + on;
  const [want, setWant] = useState<number | null>(null);
  const value = Math.min(all, want ?? on), delta = value - on;
  if (!all) return null;
  const command = { type: 'move_cash', amount: delta || 1 } as const;
  return (
    <div class="reglette">
      <span>Sur toi en sortant</span><b class="chiffre sale">{money(value)}</b>
      <input class="somme" type="range" min={0} max={all} step={Math.max(1, Math.min(10, all))} value={value} aria-label="Argent sale à emporter"
        style={{ '--part': `${(value / all) * 100}%` }} onInput={(e) => setWant(Number(e.currentTarget.value))}
        onChange={(e) => { const amount = Number(e.currentTarget.value) - on; if (amount) { store.sound('clic'); store.dispatch({ type: 'move_cash', amount }); } setWant(null); }} />
      <small>Perdu si tu tombes ou si on t'arrête. En ville, tes achats prennent aussi dans la cachette.{whyNot(s, command) && delta !== 0 ? ` ${whyNot(s, command)}.` : ''}</small>
    </div>
  );
}
function Laundry({ s }: { s: GameState }) {
  if (!s.unlocks.includes('blanchiment')) return <p class="doux">Un business ou un bien loué fait passer l'argent sale pour une recette. {unlockHint('blanchiment')}.</p>;
  const sources = launderSources(s), day = sources.reduce((n, x) => n + (x.frozen ? 0 : x.daily), 0);
  if (!sources.length) return <p class="doux">Il te faut un business dans une rue à toi, ou un bien loué.</p>;
  return (
    <>
      <p class="pied-note">Chaque nuit à minuit, {pct(FINANCE.launder.commission)} de la somme est perdu en route. Au-dessus de la limite sûre, le soupçon monte, et il ne baisse plus tant qu'un réglage dépasse.</p>
      {sources.map((x) => <Source key={x.id} s={s} x={x} />)}
      {day > 0 && <p class="ligne"><span class="doux">Cette nuit</span><span class="argents"><span class="sale">−{money(Math.min(day, s.finance.dirty))}</span><span class="propre">+{money(Math.min(day, s.finance.dirty) * (1 - FINANCE.launder.commission))}</span></span></p>}
    </>
  );
}
/** La réglette va au double de la limite sûre : dépasser reste un choix. */
const REACH = 2, STEP = 10;
function Source({ s, x }: { s: GameState; x: LaunderSource }) {
  const [draft, setDraft] = useState<number | null>(null);
  const value = draft ?? x.daily, top = Math.max(STEP, Math.ceil((x.capacity * REACH) / STEP) * STEP, x.daily), over = value > x.capacity;
  // Un lieu pas encore réglé, curseur à zéro : rien à arrêter, on demande donc s'il accepterait.
  const why = whyNot(s, { type: 'set_laundering', sourceId: x.id, daily: VENUES[x.id] && !x.daily ? Math.max(1, value) : value }, VENUES[x.id] ? { say: { hors_de_portee: 'Se règle sur place, à son comptoir', pas_encore_disponible: 'Fermé en ce moment', respect_insuffisant: 'On ne te sert plus ici' } } : {});
  return (
    <div class="reglette">
      <span>{sourceName(x.id)}</span><b class={`chiffre ${over ? 'trop' : 'sale'}`}>{money(value)} par jour</b>
      <input class={`somme ${over ? 'trop' : ''}`} type="range" min={0} max={top} step={STEP} value={value} disabled={x.frozen && x.daily <= x.capacity} aria-label={`Argent blanchi, ${sourceName(x.id)}`}
        style={{ '--part': `${(value / top) * 100}%` }} onInput={(e) => setDraft(Number(e.currentTarget.value))}
        onChange={(e) => { const daily = Number(e.currentTarget.value); if (daily !== x.daily) { store.sound('clic'); store.dispatch({ type: 'set_laundering', sourceId: x.id, daily }); } setDraft(null); }} />
      <small class={over || x.frozen ? 'trop' : ''}>{x.frozen ? `Gelé par le fisc${x.daily > x.capacity ? `. Redescends à ${money(x.capacity)} ou moins` : ''}` : why ?? (over ? `Soupçon +${Math.round((value - x.capacity) * FINANCE.suspicion.perExcess)} par jour. Limite sûre : ${money(x.capacity)}` : `Limite sûre : ${money(x.capacity)}`)}</small>
    </div>
  );
}
/** Au comptoir d'un lieu : son seul curseur, le même que dans l'onglet Argent. */
export function openLaundry(id: string): void {
  store.openModal({ title: sourceName(id), body: () => <VenueLaundry id={id} /> });
}
function VenueLaundry({ id }: { id: string }) {
  const s = useGame(managementKey), { commission } = FINANCE.launder;
  const x = launderSources(s).find((o) => o.id === id) ?? { id, capacity: launderLimit(s, id), daily: s.finance.launder[id]?.daily ?? 0, done: 0, frozen: isFrozen(s, id) };
  const tonight = Math.min(x.daily, s.finance.dirty);
  return (
    <>
      <p class="pied-note">Chaque nuit à minuit, {pct(commission)} de la somme est perdu en route. Limite sûre ici : <b class="chiffre">{money(x.capacity)}</b> par jour. Au-dessus, le soupçon monte.</p>
      <Source s={s} x={x} />
      {x.daily > 0 && !x.frozen && <p class="ligne"><span class="doux">Cette nuit, au plus</span><span class="argents"><span class="sale">−{money(tonight)}</span><span class="propre">+{money(tonight * (1 - commission))}</span></span></p>}
    </>
  );
}
/** Le soupçon et ses trois étapes, avec ce qui se passe à chacune. La saisie n'a pas de seuil : elle vise celui qui dépasse encore à la fin d'un gel. */
function Tax({ s }: { s: GameState }) {
  const { suspicion, stage, until, targetId, lawyerUntil } = s.finance, d = FINANCE.suspicion, now = s.time.now, over = isOverLimit(s);
  const steps = [[d.controleAt, 'Contrôle'], [d.gelAt, 'Gel']] as const;
  const left = until > now ? <> dans <b class="chiffre">{clock(until - now)}</b></> : null, name = targetId ? sourceName(targetId) : 'Un bien';
  return (
    <>
      <h3>Soupçon du fisc <span class="chiffre">{Math.round(suspicion)}</span></h3>
      <div class="seuils" role="meter" aria-label="Soupçon" aria-valuenow={Math.round(suspicion)} aria-valuemin={0} aria-valuemax={100}>
        <i style={{ width: `${suspicion}%` }} />{steps.map(([at, label]) => <span key={label} class={suspicion >= at ? 'passe' : ''} style={{ left: `${at}%` }}><small>{label}</small></span>)}
      </div>
      <p class={stage === 'calme' ? 'doux' : 'moins'}>{stage === 'calme' ? `${STAGES.calme}.`
        : stage === 'controle' ? (left ? <>Contrôle : amende de {pct(d.fine)} de l'argent propre{left}, sauf si le soupçon retombe sous {d.controleAt} ou si un avocat te défend.</> : <>Contrôle : redescends sous {d.controleAt} pour qu'il s'arrête.</>)
        : stage === 'gel' ? <>{name} : gelé, ne rapporte plus. Redescends sous {d.gelAt}{over && left && lawyerUntil <= now ? <>, ou la saisie est annoncée{left}</> : ''}.</>
        : <>{name} : saisi{left}, sauf si tu repasses sous toutes tes limites sûres, ou si un avocat te défend.</>}{over && suspicion > 0 && <b> Un réglage dépasse sa limite : le soupçon ne baisse pas.</b>}</p>
      <p class="pied-note">{lawyerUntil > now ? <>Ton avocat travaille encore <b class="chiffre">{clock(lawyerUntil - now)}</b>.</> : s.unlocks.includes('avocat') ? 'Un avocat le fait retomber bien plus vite : son bureau est sur la carte.' : `Un avocat le fera retomber plus vite. ${unlockHint('avocat')}.`}</p>
    </>
  );
}
export const moneyAlert = (s: GameState): number => (s.finance.stage === 'calme' ? 0 : 1);
