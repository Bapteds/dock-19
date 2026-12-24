/** V4. Contrats, dossiers et journal, dans un seul panneau. En ville, le même contenu s'ouvre dans une fenêtre. */
import { contractById } from '../core/contracts';
import { V4_OPEN } from '../core/query';
import type { EntityId, GameState } from '../core/types';
import { CaseSheet, Cases, caseOpen, openCases } from './cases';
import { ContractSheet, Contracts, offersOpen, openVengeance, threats } from './contracts';
import { PanelHead } from './hideout';
import { Icon } from './icons';
import { Journal } from './journal';
import { Button } from './parts';
import { managementKey, store, useGame, useLocal, type AffairTab } from './store';
import { clock } from './text';
import { caseTitle } from './text-v4';

/** Dernière nouvelle lue, pour la pastille du journal. */
let readUpTo = -1;
const fresh = (s: GameState): number => (readUpTo < 0 ? 0 : s.city.news.filter((n) => n.id > readUpTo).length);
export function forgetNews(s: GameState): void { readUpTo = s.city.news.at(-1)?.id ?? 0; }
/** À décider : offres, vengeances, mandats. */
export const affairAlerts = (s: GameState): number => (V4_OPEN ? offersOpen(s) + threats(s).length + openCases(s).filter((c) => c.warrant && !c.warrant.done).length : 0);

const TABS: { id: AffairTab; name: string }[] = [{ id: 'contrats', name: 'Contrats' }, { id: 'dossiers', name: 'Dossiers' }, { id: 'journal', name: 'Journal' }];
function Body({ s }: { s: GameState }) {
  const { affair, caseId, contractId } = useLocal((l) => `${l.affair}|${l.caseId}|${l.contractId}`);
  const file = caseOpen(s, caseId), contract = contractId === null ? null : contractById(s, contractId);
  if (file) return <CaseSheet s={s} c={file} />;
  if (contract) return <ContractSheet s={s} c={contract} />;
  if (affair === 'journal') forgetNews(s);
  const counts: Record<AffairTab, number> = { contrats: offersOpen(s), dossiers: openCases(s).length, journal: fresh(s) };
  return (
    <>
      <nav class="sous-onglets" aria-label="Affaires">
        {TABS.map((t) => <button type="button" key={t.id} aria-pressed={affair === t.id} onClick={() => { store.sound('clic'); store.set({ affair: t.id }); }}>{t.name}{counts[t.id] > 0 && <small class="chiffre"> {counts[t.id]}</small>}</button>)}
      </nav>
      {threats(s).map((v) => (
        <button type="button" class="ligne-clic menace-ligne" key={v.id} onClick={() => openVengeance(v.id)}><Icon id="alerte" /><span class="grandit"><b>{v.name} veut se venger</b><small>Répondre avant {v.nextAt > s.time.now ? <span class="chiffre">{clock(v.nextAt - s.time.now)}</span> : 'de sortir'}</small></span></button>
      ))}
      {affair === 'contrats' ? <Contracts s={s} /> : affair === 'dossiers' ? <Cases s={s} /> : <Journal s={s} />}
    </>
  );
}
const back = () => store.set({ caseId: null, contractId: null });
const titleOf = (s: GameState): string | null => {
  const file = caseOpen(s, store.local.caseId);
  return file ? caseTitle(file) : s.contracts.list.find((c) => c.id === store.local.contractId)?.title ?? null;
};

/** Panneau de la planque. */
export function Affairs() {
  const s = useGame(managementKey);
  useLocal((l) => `${l.caseId}|${l.contractId}`);
  const title = titleOf(s);
  return <><PanelHead title={title ?? 'Affaires'} back={title ? back : undefined} /><div class="defile" key={title}><Body s={s} /></div></>;
}
function InTown() {
  const s = useGame(managementKey);
  useLocal((l) => `${l.caseId}|${l.contractId}`);
  const title = titleOf(s);
  return (
    <div class="pile-fiche affaires-ville">
      {title && <button type="button" class="lien" onClick={() => { store.sound('ferme'); back(); }}><Icon id="retour" /> <b>{title}</b></button>}
      <Body s={s} />
      <div class="actions"><Button onClick={() => store.closeModal()}>Fermer</Button></div>
    </div>
  );
}
/** Partout : la touche, les alertes et le journal passent par ici. */
export function openAffairs(affair: AffairTab = store.local.affair, open: { caseId?: EntityId; contractId?: EntityId } = {}): void {
  const s = store.api.getState();
  if (!V4_OPEN || !s || s.phase === 'bilan') return;
  store.set({ affair, caseId: open.caseId ?? null, contractId: open.contractId ?? null });
  if (s.phase === 'planque') { store.sound('ouvre'); store.set({ panel: 'affaires', prep: null }); } else store.openModal({ title: 'Affaires', body: () => <InTown /> });
}
