/**
 * Carte et équipe : envoyer des hommes, voir ce que ça donnera avant de décider, les suivre, les rappeler, les rejoindre.
 * La prévision affichée est exactement celle que la simulation utilise.
 */
import { useEffect, useState } from 'preact/hooks';
import { isManAvailable } from '../core/economy';
import { forecast } from '../core/combat';
import { watchedFoes } from '../core/combat/remote';
import { distance, inRect, rectCenter } from '../core/query';
import { checkCommand } from '../core/sim';
import { fairDues, homeFacts } from '../core/world';
import { greedRisk } from '../core/world/racket';
import { REMOTE_KINDS, type EntityId, type GameState, type RejectReason, type RemoteKind, type RemoteMission, type RemotePlan, type RemoteTarget, type Vec2 } from '../core/types';
import { REMOTE, STREETS } from '../data';
import { moveTo } from './cars';
import { hero } from './direct';
import { manLine, openStroll } from './hideout';
import { Icon, type IconId } from './icons';
import { toggleMap } from './input';
import { Bar, Button, Ring, whyNot } from './parts';
import { managementKey, store, useGame } from './store';
import { REMOTE_NAMES, clock, foesText, money, pct, targetName, unlockHint } from './text';

export const REMOTE_ICONS: Record<RemoteKind, IconId> = { attaquer: 'tirer', defendre: 'couvrir', racketter: 'argent', cambrioler: 'coffre', escorter: 'volant', surveiller: 'recentrer' };
const HOME_KINDS: ReadonlySet<RemoteKind> = new Set(['cambrioler', 'surveiller']);
const PHASES: Record<RemoteMission['phase'], string> = { trajet: 'En route', action: 'Sur place', retour: 'Ils rentrent', rappel: 'Rappelés, ils rentrent' };
/** Maisons montrées au plus : les mieux connues d'abord. */
const MOST = 8;

const key = (t: RemoteTarget): string => (t.type === 'rue' ? t.streetId : t.type === 'commerce' ? t.shopId : t.homeId);
export function targetPos(t: RemoteTarget): Vec2 | null {
  const { map } = store.api;
  if (t.type === 'rue') return rectCenter(map.streets[t.streetId].captureZone);
  if (t.type === 'commerce') return map.shops.find((x) => x.id === t.shopId)?.door ?? null;
  return map.homes.find((x) => x.id === t.homeId)?.doorOutside ?? null;
}
/** Plan en cours de préparation : il survit à la fermeture de la carte, et la carte montre sa cible. */
let draft: { kind: RemoteKind; target: RemoteTarget | null; manIds: EntityId[]; stance: RemotePlan['stance'] } = { kind: 'racketter', target: null, manIds: [], stance: 'prudent' };
export const draftTarget = (): RemoteTarget | null => (store.local.mapTab === 'equipe' ? draft.target : null);

/** Mètres autour d'une porte où un clic la choisit. */
const PICK = 9;
let changed = (): void => {};
/** Cibles possibles de la mission en préparation, pour les montrer sur la carte. */
export const draftTargets = (s: GameState): RemoteTarget[] =>
  store.local.mapTab === 'equipe' && s.unlocks.includes('missions_equipe') ? targets(s, draft.kind).filter((x) => x.reason === null).map((x) => x.target) : [];
/** Clic sur la carte : la rue, le commerce ou la maison devient la cible. Faux s'il n'y a rien là. */
export function pickTarget(s: GameState, p: Vec2): boolean {
  const { map } = store.api;
  const gap = (t: RemoteTarget) => (t.type === 'rue' && inRect(p, map.streets[t.streetId].band) ? 0 : distance(targetPos(t)!, p));
  const best = draftTargets(s).filter((t) => targetPos(t)).sort((a, b) => gap(a) - gap(b))[0];
  if (!best || gap(best) > PICK) return false;
  draft = { ...draft, target: best };
  changed();
  return true;
}

/** Depuis la carte : une équipe pour cette cible, prête à composer dans l'onglet « L'équipe ». */
const fitsFor = (s: GameState, target: RemoteTarget): RemoteKind[] => REMOTE_KINDS.filter((k) => {
  const u = REMOTE.kinds[k].unlock;
  return (u === null || s.unlocks.includes(u)) && targets(s, k, target).some((x) => x.reason === null && key(x.target) === key(target));
});
/** Une rue du gang ou une maison pas encore bien connue : des hommes peuvent aller voir. */
export const canWatch = (s: GameState, target: RemoteTarget): boolean => s.unlocks.includes('missions_equipe') && target.type !== 'commerce'
  && !(target.type === 'rue' && s.streets[target.streetId].owner === 'joueur') && targets(s, 'surveiller', target).some((x) => x.reason === null && key(x.target) === key(target));
export function prepareTeam(s: GameState, target: RemoteTarget, want?: RemoteKind): void {
  const fits = fitsFor(s, target), kind = want && fits.includes(want) ? want : fits[0] ?? draft.kind;
  if (!fits.length) store.toast('Tes hommes n\'ont rien à faire là pour l\'instant');
  draft = { ...draft, kind, target: fits.length ? target : null };
  store.set({ mapTab: 'equipe' });
  changed();
}

const running = (s: GameState): RemoteMission[] => s.remote.missions.filter((m) => m.memo.fini !== true);
/** Pour le badge et l'alerte : missions qui tournent mal. */
export const inTrouble = (s: GameState): RemoteMission[] => running(s).filter((m) => m.alert !== null && !m.live && m.phase !== 'rappel' && m.phase !== 'retour');

/** Il y va : à pied ou en voiture s'il est dehors, sinon il se prépare à sortir. */
export function goTo(m: RemoteMission): void {
  const u = hero(), at = targetPos(m.target) ?? m.pos;
  if (store.local.mapOpen) toggleMap();
  store.api.renderer.focusOn(at);
  if (u) { moveTo([u], at, true); store.toast(`En route : ${targetName(store.api.map, m.target)}`); } else if (store.api.getState()?.phase === 'planque') openStroll();
}

export function Team() {
  const s = useGame((x) => `${managementKey(x)}${running(x).map((m) => m.phase + Math.round(m.progress * 20)).join()}`);
  const list = running(s);
  return (
    <>
      {list.map((m) => <Away key={m.id} s={s} m={m} />)}
      {s.unlocks.includes('missions_equipe') ? <Plan s={s} />
        : <p class="doux">Tes hommes pourront travailler sans toi, ailleurs en ville. {unlockHint('missions_equipe')}.</p>}
      {s.remote.history.length > 0 && <Past s={s} />}
    </>
  );
}
function Away({ s, m }: { s: GameState; m: RemoteMission }) {
  const now = s.time.now, bad = m.alert !== null && !m.live, back = { type: 'recall_team', missionId: m.id } as const;
  const part = m.phase === 'action' ? m.progress : (now - m.phaseStartedAt) / Math.max(1, m.phaseEndsAt - m.phaseStartedAt);
  return (
    <article class={`mission-loin ${bad ? 'va-mal' : ''}`}>
      <div><b><Icon id={REMOTE_ICONS[m.kind]} /> {REMOTE_NAMES[m.kind]}</b><span class="chiffre">{clock(m.phaseEndsAt - now)}</span></div>
      <small class="doux">{targetName(store.api.map, m.target)}. {m.live ? 'Tu es avec eux' : PHASES[m.phase]}</small>
      <Bar value={part} tone={bad ? 'danger' : ''} label={PHASES[m.phase]} />
      {bad && <p class="moins">Ça tourne mal. Sans aide, l'issue se joue dans <b class="chiffre">{clock(m.alert!.until - now)}</b>.</p>}
      <div class="ligne-hommes">
        {m.manIds.map((id, i) => { const man = s.men.find((x) => x.id === id); return man && <span key={id} title={man.name}><Ring small id={id} scar={man.traits.includes('balafre')} value={m.health[i] ?? 1} max={1} /></span>; })}
        <span class="grandit" />
        {bad && <Button kind="plein" onClick={() => goTo(m)}>Y aller</Button>}
        {(m.phase === 'trajet' || m.phase === 'action') && <Button command={back} why={whyNot(s, back)}>Rappeler</Button>}
      </div>
    </article>
  );
}

/** `first` : cible déjà choisie, sur la carte par exemple. Elle passe en tête, même si la liste est coupée. */
function targets(s: GameState, kind: RemoteKind, first: RemoteTarget | null = draft.target): { target: RemoteTarget; reason: RejectReason | null }[] {
  const { map } = store.api;
  const man = s.men.find((m) => isManAvailable(s, m.id))?.id;
  const all: RemoteTarget[] = kind === 'racketter' ? map.shops.map((x) => ({ type: 'commerce', shopId: x.id }))
    : [...(kind === 'cambrioler' ? [] : map.streetIds.map((streetId): RemoteTarget => ({ type: 'rue', streetId }))), ...(HOME_KINDS.has(kind) ? map.homes.map((x): RemoteTarget => ({ type: 'maison', homeId: x.id })) : [])];
  let homes = 0;
  const known = (t: RemoteTarget) => (t.type === 'maison' ? s.homes.list[t.homeId]?.scouted ?? 0 : 0);
  return all.map((target) => {
    const reason = checkCommand(s, { type: 'send_team', plan: { kind, target, manIds: man === undefined ? [] : [man], stance: 'prudent' } });
    // Le manque d'hommes ou d'équipes se dit au bouton, pas sur chaque cible.
    return { target, reason: reason === 'homme_indisponible' || reason === 'equipe_invalide' || reason === 'trop_de_missions' ? null : reason };
  }).filter((x) => x.reason !== 'rue_deja_tenue' && (x.reason !== 'rue_non_tenue' || kind === 'escorter') && x.reason !== 'bien_occupe' && x.reason !== 'deja_connu')
    .sort((a, b) => Number(first !== null && key(b.target) === key(first)) - Number(first !== null && key(a.target) === key(first)) || Number(a.reason !== null) - Number(b.reason !== null) || known(b.target) - known(a.target)).filter((x) => x.target.type !== 'maison' || ++homes <= MOST);
}
function targetNote(s: GameState, t: RemoteTarget): string {
  if (t.type === 'rue') { const foes = watchedFoes(s, t.streetId); return foes ? `En face : ${foesText(foes)}` : `Difficulté ${STREETS[t.streetId].difficulty}`; }
  if (t.type === 'commerce') return s.shops[t.shopId].status === 'protege' ? 'Il paie déjà' : 'Ne paie pas encore';
  const f = homeFacts(s, t.homeId);
  return !f || f.scouted <= 0 ? 'Jamais observée' : f.loot ? `${money(f.loot.value[0])} à ${money(f.loot.value[1])}${f.alarm ? ', alarme' : ''}` : f.alarm ? 'Il y a une alarme' : 'Observée en partie';
}
function Plan({ s }: { s: GameState }) {
  const [, redraw] = useState(0);
  useEffect(() => { changed = () => redraw((n) => n + 1); return () => { changed = () => {}; }; }, []);
  const set = (patch: Partial<typeof draft>) => { draft = { ...draft, ...patch }; store.sound('clic'); redraw((n) => n + 1); };
  const kinds = REMOTE_KINDS.filter((k) => { const u = REMOTE.kinds[k].unlock; return u === null || s.unlocks.includes(u); });
  if (!kinds.includes(draft.kind)) draft = { ...draft, kind: kinds[0]!, target: null };
  const list = targets(s, draft.kind);
  const target = list.find((x) => draft.target && key(x.target) === key(draft.target) && x.reason === null)?.target ?? null;
  const manIds = draft.manIds.filter((id) => isManAvailable(s, id) && !s.mission?.units.some((u) => u.manId === id));
  const plan: RemotePlan | null = target && { kind: draft.kind, target, manIds, stance: draft.stance };
  const command = plan && ({ type: 'send_team', plan } as const);
  const f = plan && manIds.length ? forecast(s, plan) : null;
  return (
    <>
      <h3>Envoyer une équipe <span class="chiffre doux">{running(s).length}/{REMOTE.max}</span></h3>
      <div class="puces" role="group" aria-label="Mission">{kinds.map((k) => <Button key={k} pressed={k === draft.kind} onClick={() => set({ kind: k, target: draft.target && fitsFor(s, draft.target).includes(k) ? draft.target : null })}>{REMOTE_NAMES[k]}</Button>)}</div>
      <ul class="cibles">
        {list.map(({ target: t, reason }) => (
          <li key={key(t)}>
            <button type="button" class="ligne-clic" aria-pressed={target !== null && key(t) === key(target)} aria-disabled={reason ? 'true' : undefined}
              onClick={() => { if (reason) { store.sound('refus'); return; } set({ target: t }); const at = targetPos(t); if (at) store.api.renderer.focusOn(at); }}>
              <span class="grandit">{targetName(store.api.map, t)}</span><small class="doux">{reason ? whyNot(s, { type: 'send_team', plan: { kind: draft.kind, target: t, manIds: manIds.length ? manIds : [s.men[0]?.id ?? 0], stance: draft.stance } }, { say: { deja_fait: 'Déjà prise pour cible' } }) : targetNote(s, t)}</small>
            </button>
          </li>
        ))}
        {!list.length && <li class="doux">Aucune cible pour l'instant.</li>}
      </ul>
      {draft.kind === 'cambrioler' && <p class="pied-note">Observe une maison en ville, ou fais-la surveiller : elle passe en tête, avec ce qu'elle cache.</p>}
      {draft.kind === 'surveiller' && <p class="pied-note">Une rue : combien ils sont, pendant un jour. Une maison : ses habitants, son alarme et ce qu'elle cache.</p>}
      {draft.kind === 'escorter' && <p class="pied-note">Seulement vers une rue à toi.</p>}
      {draft.kind === 'racketter' && <p class="pied-note">{draft.stance === 'prudent' ? `Ils demandent la somme juste, ${money(fairDues())} au plus : il continue de payer.` : `Ils demandent trop : ${pct(greedRisk())} de risque qu'il cherche de l'aide et ne paie plus.`}</p>}
      <div class="hommes-choix" role="group" aria-label="Hommes">
        {s.men.map((m) => {
          const busy = !isManAvailable(s, m.id) || s.mission?.units.some((u) => u.manId === m.id), on = manIds.includes(m.id);
          return (
            <button type="button" key={m.id} aria-pressed={on} aria-disabled={busy ? 'true' : undefined} title={`${m.name}. ${manLine(s, m)}${busy ? '. Pris ou blessé' : ''}`}
              onClick={() => { if (busy || (!on && manIds.length >= REMOTE.menMax)) { store.sound('refus'); return; } set({ manIds: on ? manIds.filter((x) => x !== m.id) : [...manIds, m.id] }); }}>
              <Ring id={m.id} scar={m.traits.includes('balafre')} value={1} max={1} /><small>{m.name.split(' ')[0]}</small>
            </button>
          );
        })}
      </div>
      <div class="duo" role="group" aria-label="Consigne">
        <Button pressed={draft.stance === 'prudent'} onClick={() => set({ stance: 'prudent' })}>Prudent</Button>
        <Button pressed={draft.stance === 'agressif'} onClick={() => set({ stance: 'agressif' })}>Agressif</Button>
      </div>
      {f && (
        <div class="prevision" aria-live="polite">
          <b class={`chiffre ${f.chance >= 0.6 ? 'mieux' : f.chance < 0.35 ? 'moins' : ''}`}>{pct(f.chance)}</b>
          <span><small>Gain</small> <b class="chiffre sale">{f.money[1] < 1 ? 'aucun' : f.money[0] === f.money[1] ? money(f.money[0]) : `${money(f.money[0])} à ${money(f.money[1])}`}</b></span>
          <span><small>Durée</small> <b class="chiffre">{clock(f.duration)}</b></span>
          <span><small>Blessé grave</small> <b class="chiffre">{pct(f.injury)}</b></span>
          <span><small>Mort</small> <b class={`chiffre ${f.death >= 0.05 ? 'moins' : ''}`}>{pct(f.death)}</b></span>
        </div>
      )}
      <Button kind="plein" command={command ?? undefined} why={!target ? 'Choisis une cible' : !manIds.length ? 'Choisis au moins un homme' : whyNot(s, command!)} onClick={() => { draft = { ...draft, target: null, manIds: [] }; redraw((n) => n + 1); }}>Envoyer</Button>
    </>
  );
}
const ENDS = { reussite: 'Réussi', echec: 'Échoué', rappel: 'Rappelés' } as const;
function Past({ s }: { s: GameState }) {
  return (
    <>
      <h3>Déjà fait</h3>
      <ul class="liste-sobre">
        {[...s.remote.history].sort((a, b) => b.endedAt - a.endedAt).slice(0, 4).map((h, i) => (
          <li key={i}><span class="grandit">{REMOTE_NAMES[h.kind]}<small>{targetName(store.api.map, h.target)}{h.lost.length > 0 && <span class="moins">, perdu : {h.lost.join(', ')}</span>}</small></span>
            <span class={h.outcome === 'reussite' ? 'mieux' : h.outcome === 'echec' ? 'moins' : 'doux'}>{ENDS[h.outcome]}{h.money >= 1 && <b class="chiffre sale"> +{money(h.money)}</b>}</span></li>
        ))}
      </ul>
    </>
  );
}
/** En haut de l'écran, tant qu'une équipe a besoin de lui. */
export function TeamAlert() {
  const s = useGame((x) => inTrouble(x).map((m) => m.id + Math.ceil(m.alert!.until - x.time.now)).join() + x.phase);
  if (s.phase === 'bilan') return null;
  return (
    <>
      {inTrouble(s).slice(0, 1).map((m) => (
        <div class="alerte" role="alert" key={m.id}>
          <b class="chiffre compte">{clock(m.alert!.until - s.time.now)}</b>
          <div><b>{REMOTE_NAMES[m.kind]} : ça tourne mal</b><p>{targetName(store.api.map, m.target)}. Rejoins-les avant la fin.</p></div>
          <Button kind="plein" onClick={() => goTo(m)}>Y aller</Button>
        </div>
      ))}
    </>
  );
}
