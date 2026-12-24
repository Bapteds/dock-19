/** La prison : combien de temps, qui te soutient, l'évasion, et le choix de jouer la peine ou de la laisser passer. */
import { V4_OPEN, civicOf } from '../core/query';
import type { GameState, Inmate, PrisonActId, PrisonState, RejectReason } from '../core/types';
import { alliesOf, escapeChance } from '../core/justice';
import { CIVICS, GANGS, JUSTICE } from '../data';
import { Relation } from './contracts';
import { Icon } from './icons';
import { keyLabel } from './keyboard';
import { Bar, Button, whyNot } from './parts';
import { store, useGame } from './store';
import { clock, pct } from './text';
import { ACT_ICONS } from './text-v4';

const P = JUSTICE.prison;
/** Il est dans les murs, en train de jouer. */
export const inPrison = (s: GameState): boolean => V4_OPEN && civicOf(s) === 'prison' && s.justice.prison !== null;
export const jailed = (s: GameState): PrisonState | null => (V4_OPEN && s.player.status.kind === 'prison' ? s.justice.prison : null);

export function openPrison(): void {
  store.openModal({ title: CIVICS.prison.name, body: () => <Prison /> });
}
/** En séance, sous l'heure : la peine, le respect, le plan. */
export function PrisonLine() {
  const s = useGame((x) => { const p = x.justice.prison; return p && inPrison(x) ? `${Math.ceil(p.until - x.time.now)}|${Math.round(p.respect)}|${Math.round(p.escape)}` : ''; });
  const p = s.justice.prison;
  if (!p || !inPrison(s)) return null;
  return (
    <p class="prison-ligne" data-hud>
      <span>Peine <b class="chiffre">{clock(p.until - s.time.now)}</b></span>
      <span>Respect <b class="chiffre">{Math.round(p.respect)}</b></span>
      {p.escape > 0 && <span title="Préparation de l'évasion">Plan <b class="chiffre">{Math.round(p.escape)} %</b></span>}
      <span><kbd>{keyLabel('affaires')}</kbd> Détenus et évasion</span>
    </p>
  );
}
const SAY: Partial<Record<RejectReason, string>> = { hors_de_portee: 'Va lui parler', deja_fait: 'Laisse passer un moment', mauvaise_phase: 'Seulement en séance', inutile: 'Rien à y gagner', en_vue: 'Un gardien te voit', pas_au_calme: 'Pas pendant une bagarre', conditions_non_remplies: 'Ton plan n\'est pas prêt' };
const PLACE: Partial<Record<PrisonActId, string>> = { travailler: 'Va à l\'atelier', telephoner: 'Va au téléphone', preparer_evasion: 'Va dans les cellules', s_evader: 'Va vers la sortie' };

function Prison() {
  const s = useGame((x) => `${store.rev}|${x.justice.prison?.memo.accelere}|${Math.ceil(x.time.now)}|${x.player.status.kind}|${x.phase}`), p = s.justice.prison;
  const close = () => store.closeModal(true);
  if (!p || s.player.status.kind !== 'prison') return <><p>Tu es dehors.</p><div class="actions"><Button kind="plein" onClick={close}>Fermer</Button></div></>;
  const playing = inPrison(s), enter = { type: 'enter_prison' } as const, leave = { type: 'leave_prison' } as const, serve = { type: 'serve_time' } as const;
  const allies = alliesOf(p).length, fast = p.memo.accelere === true;
  return (
    <>
      <dl class="valeurs">
        <div><dt>Peine</dt><dd class="chiffre">encore {clock(p.until - s.time.now)}</dd></div>
        <div><dt>Alliés</dt><dd class="chiffre">{allies} sur {p.inmates.length}</dd></div>
      </dl>
      <div class="jauges">
        <div><p class="ligne"><span class="doux">Respect</span><b class="chiffre">{Math.round(p.respect)}</b></p><Bar value={p.respect} max={100} label="Respect" /></div>
        <div><p class="ligne"><span class="doux">Évasion préparée</span><b class="chiffre">{Math.round(p.escape)} %</b></p><Bar value={p.escape} max={100} tone="ambre" label="Évasion préparée" /></div>
      </div>
      {playing && <>
        <div class="puces actes-prison">{(['travailler', 'telephoner', 'preparer_evasion', 's_evader'] as const).map((a) => <Act key={a} s={s} act={a} inmate={null} />)}</div>
        <p class="pied-note">{p.escape < P.escapeAt ? `L'évasion se tente à partir de ${P.escapeAt} %.` : `Ta chance : ${pct(escapeChance(p))}. Repris : ${clock(P.escape.addedTime)} de plus.`}{p.respect < P.recruitRespect && ` Recruter demande ${P.recruitRespect} de respect.`} {p.phoneAt > s.time.now && <>Prochain appel dans <b class="chiffre">{clock(p.phoneAt - s.time.now)}</b>.</>}</p>
      </>}
      <h3>Détenus</h3>
      {p.inmates.length ? <ul class="liste-sobre detenus">{[...p.inmates].sort((a, b) => b.relation - a.relation).map((i) => <Cellmate key={i.id} s={s} i={i} playing={playing} />)}</ul> : <p class="doux">Tu ne connais encore personne ici.</p>}
      {playing ? (
        <div class="actions"><Button command={leave} why={whyNot(s, leave)} onClick={close}>Retourner en cellule</Button><Button kind="plein" autoFocus onClick={close}>Continuer</Button></div>
      ) : <>
        {fast ? <p>La peine passe en accéléré. Tu peux encore reprendre la main.</p> : <p class="pied-note">Joue une séance pour te faire des alliés, travailler ou t'évader. Ou laisse passer la peine : la ville avance sans toi, tes hommes aussi.</p>}
        <div class="actions">
          <Button command={serve} why={whyNot(s, serve, { say: { deja_fait: 'C\'est en cours' } })} onClick={close}>Passer la peine</Button>
          <Button kind="plein" command={enter} why={whyNot(s, enter, { say: { pas_encore_disponible: 'Tu te remets, reviens bientôt' } })} onClick={close}>Jouer une séance</Button>
        </div>
      </>}
    </>
  );
}
function Act({ s, act, inmate }: { s: GameState; act: PrisonActId; inmate: Inmate | null }) {
  const command = { type: 'prison_act', act, inmateId: inmate?.id ?? null } as const;
  return <Button icon={inmate ? undefined : ACT_ICONS[act]} class={act === 's_evader' ? 'grave' : ''} command={command} why={whyNot(s, command, { say: { ...SAY, relation_insuffisante: `Il faut une relation de ${P.recruitAt}`, ...(PLACE[act] ? { hors_de_portee: PLACE[act] } : {}) } })}
    onClick={act === 's_evader' ? () => store.closeModal(true) : undefined}>{P.acts[act].name}</Button>;
}
function Cellmate({ s, i, playing }: { s: GameState; i: Inmate; playing: boolean }) {
  const near = playing && (['parler', 'aider', 'defier'] as const).filter((a) => whyNot(s, { type: 'prison_act', act: a, inmateId: i.id }) === null);
  return (
    <li class="detenu">
      <span class="grandit"><b>{i.name}</b><small>{i.gang ? GANGS[i.gang].name : 'Sans gang'}{i.relation >= P.allyAt && <span class="mieux"> · te soutient</span>}{i.recruit && <span class="propre"> · homme rare</span>}</small></span>
      <Relation value={i.relation} label={`Relation, ${i.name}`} />
      {near && (near.length > 0 || i.recruit) && <div class="puces">{near.map((a) => <Act key={a} s={s} act={a} inmate={i} />)}{i.recruit && <Act s={s} act="recruter" inmate={i} />}</div>}
    </li>
  );
}
