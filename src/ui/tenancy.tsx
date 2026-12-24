/** Squats aménagés, loyers, impayés, services et agence. Tout passe par les fiches de Biens. */
import { useState } from 'preact/hooks';
import { agencyCommission, isLivable, nextWorks, squatOf } from '../core/property';
import { isCrowded } from '../core/property/squat';
import { rentMood } from '../core/property/lease';
import { SQUAT_STAGES, TENANT_SERVICES, type GameState, type PropertyState, type Tenant } from '../core/types';
import { ESTATE } from '../data';
import { cash } from './estate';
import { Icon } from './icons';
import { Button, Price, whyNot } from './parts';
import { store } from './store';
import { clock, money, pct, unlockHint } from './text';
import { ROLES, STAGE_NOTES } from './text-v4';

const WORKS = { vide: 'Nettoyer', nettoye: 'Nettoyer', amenage: 'Aménager', confortable: 'Rendre confortable' } as const;
export function Squat({ s, id, p }: { s: GameState; id: string; p: PropertyState }) {
  const now = s.time.now, q = squatOf(p), { stages, occupants: o, powerEviction } = ESTATE.squat;
  const at = SQUAT_STAGES.indexOf(q.stage), next = nextWorks(p), risk = stages[q.stage].evictionMult;
  const works = { type: 'squat_works', propertyId: id } as const, power = { type: 'squat_power', propertyId: id } as const, out = { type: 'squat_occupants', propertyId: id, answer: 'expulser' } as const;
  const dislike = `Le quartier te le reproche : réputation −${Math.abs(o.expelReputation)}`;
  return (
    <>
      {isCrowded(p) && <div class="occupants">
        <p><b>{q.occupants > 1 ? `${q.occupants} personnes vivent déjà ici` : 'Quelqu\'un vit déjà ici'}</b></p>
        {([['negocier', 'Leur payer le départ', 'Ils partent sans bruit', o.negotiate], ['expulser', 'Les mettre dehors', dislike, 0], ['garder', 'Les laisser rester', 'Travaux plus rapides, mais plus de risque d\'expulsion', 0]] as const).map(([answer, name, note, cost]) => {
          const command = { type: 'squat_occupants', propertyId: id, answer } as const;
          return <div class="acte" key={answer}><span class="grandit"><b>{name}</b><small>{note}</small></span><Button command={command} why={whyNot(s, command, { cost: cash(cost), say: PLACE })}>{cost ? <Price value={cost} /> : 'Choisir'}</Button></div>;
        })}
      </div>}
      <h3>Aménagement</h3>
      <ol class="paliers" aria-label="Étapes">{SQUAT_STAGES.map((x, i) => <li key={x} class={i < at ? 'fait' : i === at ? 'ici' : ''}>{stages[x].name}</li>)}</ol>
      <p class="pied-note">{STAGE_NOTES[q.stage]}. Risque d'expulsion {risk === 1 ? 'normal' : `${risk > 1 ? '+' : '−'}${pct(Math.abs(risk - 1))}`}. {isLivable(p) ? 'Il peut servir de planque.' : <span class="moins">Pas encore une planque.</span>}</p>
      {q.worksUntil > now ? <p class="ligne"><span class="doux">Travaux en cours</span><b class="chiffre">{clock(q.worksUntil - now)}</b></p>
        : next && <Button command={works} why={whyNot(s, works, { cost: cash(next.cost), say: { ...PLACE, bien_occupe: 'Décide d\'abord pour ceux qui vivent là', conditions_non_remplies: 'Il faut d\'abord du courant' } })}>{WORKS[next.stage]} <Price value={next.cost} /> <small>{clock(next.time)}</small></Button>}
      {q.power ? <p class="doux">Branché sur le courant du voisin.</p>
        : <Button command={power} why={whyNot(s, power, { say: PLACE })}>Se brancher sur le voisin <small>risque +{powerEviction} %</small></Button>}
      {q.kept && q.occupants > 0 && <Button command={out} why={whyNot(s, out, { say: PLACE })}>Mettre les habitants dehors <small>réputation −{Math.abs(o.expelReputation)}</small></Button>}
    </>
  );
}
const PLACE = { hors_de_portee: 'Va sur place', mauvaise_phase: 'Pas maintenant' } as const;

/** Le loyer demandé, entre deux bornes : plus cher, il se fâche. */
export function Rent({ s, id, p, rent }: { s: GameState; id: string; p: PropertyState; rent: number }) {
  const [draft, setDraft] = useState<number | null>(null);
  const [low, high] = ESTATE.lease.share, value = draft ?? p.rentShare, base = p.rentShare > 0 ? rent / p.rentShare : rent;
  const mood = p.tenant ? Math.round(rentMood(p.tenant, value)) : 0, why = whyNot(s, { type: 'set_rent', propertyId: id, share: value }, { say: { conditions_non_remplies: `Entre ${pct(low)} et ${pct(high)} du prix du quartier` } });
  return (
    <div class="reglette">
      <span>Loyer demandé</span><b class="chiffre propre">{money(base * value)} par jour</b>
      <input class="somme" type="range" min={low} max={high} step={0.05} value={value} aria-label="Loyer demandé" aria-valuetext={money(base * value)}
        style={{ '--part': `${((value - low) / (high - low)) * 100}%` }} onInput={(e) => setDraft(Number(e.currentTarget.value))}
        onChange={() => { if (value !== p.rentShare) { store.sound('clic'); store.dispatch({ type: 'set_rent', propertyId: id, share: value }); } setDraft(null); }} />
      <small class={mood < 0 ? 'trop' : ''}>{draft !== null && value !== p.rentShare && why ? why : Math.abs(value - 1) < 0.01 ? 'Le prix du quartier' : `${pct(value)} du prix du quartier${mood ? `, humeur ${mood > 0 ? '+' : '−'}${Math.abs(mood)} par jour` : p.tenant ? '' : value > 1 ? ', les candidats se feront attendre' : ', on se bousculera'}`}</small>
    </div>
  );
}
export function Services({ s, id, t }: { s: GameState; id: string; t: Tenant }) {
  const { services, owedMax } = ESTATE.lease, role = t.role && ROLES[t.role];
  return (
    <>
      {t.owed > 0 && <p class="moins">Il te doit <b class="chiffre">{money(t.owed)}</b>. Au bout de {owedMax} loyers en retard, il s'en va.</p>}
      {role && <p><b>{role[0]}.</b> <span class="doux">{role[1]}.</span></p>}
      <div class="services">
        {TENANT_SERVICES.map((x) => {
          const d = services[x], command = { type: 'tenant_service', propertyId: id, service: x } as const;
          return <Button key={x} command={command} why={whyNot(s, command, { cost: cash(d.cost), clean: true, say: { conditions_non_remplies: 'Baisse d\'abord le loyer', relation_insuffisante: 'Il ne te doit rien', inutile: x === 'delai' ? 'Il est à jour' : 'Tout va bien chez lui', deja_fait: 'Déjà fait ce mois-ci' } })}>
            {d.name} {d.cost > 0 && <Price value={d.cost} clean />}<small class={d.mood > 0 ? 'mieux' : 'moins'}> humeur {d.mood > 0 ? '+' : '−'}{Math.abs(d.mood)}</small></Button>;
        })}
      </div>
    </>
  );
}
/** Une agence s'occupe de tout, contre une part des loyers. */
export function Agency({ s }: { s: GameState }) {
  const { active } = s.estate.agency, { minProperties } = ESTATE.agency, command = { type: 'set_agency', active: !active } as const;
  const owned = Object.values(s.estate.list).filter((p) => p.tenure === 'achete').length;
  const commission = agencyCommission(s) || ESTATE.agency.commission;
  return (
    <div class="acte agence">
      <Icon id="cadenas" />
      <span class="grandit"><b>Agence immobilière</b><small>{active ? 'Elle règle plaintes, candidats et retards' : 'Plaintes, candidats et retards se règlent sans toi'}. Elle garde {pct(commission)} des loyers.</small></span>
      <Button pressed={active} command={command} why={whyNot(s, command, { unlock: 'agence', say: { conditions_non_remplies: `Il faut ${minProperties} biens : ${owned}/${minProperties}`, verrouille: unlockHint('agence') } })}>{active ? 'Arrêter' : 'Engager'}</Button>
    </div>
  );
}
