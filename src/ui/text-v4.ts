/** Mots de la V4 : affaires, contrats, procès, prison. Rien ici ne s'affiche tant que `V4_OPEN` est faux. */
import { clockOf } from '../core/city/clock';
import { isOpen, personOf } from '../core/npc/people';
import { isServiceOpen } from '../core/player';
import { V4_OPEN, placeOf } from '../core/query';
import type {
  ApproachId, CaseActionId, CaseFile, CaseSummary, ClueKind, ContractGoal, CrimeKind, GameState, LinkKind, PrisonActId, ServiceDef, SquatStage, TargetFact, TargetKind,
  TenantRole, TrialStep, Vec2, Vengeance, VengeanceKind, Verdict,
} from '../core/types';
import { CLOCK, STREETS } from '../data';
import type { IconId } from './icons';
import { floorName, floorOf, getMap } from '../core/world';
import { isFlat } from './text';

export const CRIMES: Record<CrimeKind, string> = {
  meurtre: 'Meurtre', agression: 'Agression', cambriolage: 'Cambriolage', braquage: 'Braquage', vol_voiture: 'Vol de voiture', incendie: 'Incendie', enlevement: 'Enlèvement',
};
export const CASE_STATUS: Record<CaseFile['status'], string> = {
  cache: 'Pas encore signalé', signale: 'La police est prévenue', enquete: 'Enquête ouverte', mandat: 'Mandat signé', juge: 'Jugé', classe: 'Classé',
};
export const OUTCOME: Record<CaseSummary['outcome'], string> = {
  classe: 'Classé sans suite', relaxe: 'Relaxe', amende: 'Amende', peine: 'Prison', oublie: 'Oublié', autre_coupable: 'Un autre a payé',
};
export const VERDICTS: Record<Verdict, string> = { relaxe: 'Relaxe', amende: 'Amende', peine: 'Prison' };
export const CLUES: Record<ClueKind, { name: string; icon: IconId; actions: CaseActionId[] }> = {
  temoin: { name: 'Témoin', icon: 'hommes', actions: ['intimider', 'payer'] },
  camera: { name: 'Caméra', icon: 'camera', actions: [] },
  arme: { name: 'Arme', icon: 'tirer', actions: ['jeter_arme'] },
  voiture: { name: 'Voiture', icon: 'monter', actions: ['repeindre'] },
  objet_revendu: { name: 'Objet revendu', icon: 'stock', actions: [] },
  corps: { name: 'Corps', icon: 'mort', actions: [] },
  trace: { name: 'Trace', icon: 'ramasser', actions: [] },
  vetement: { name: 'Vêtement', icon: 'sang', actions: [] },
  telephone: { name: 'Téléphone', icon: 'telephone', actions: [] },
};
/** Ce qu'on en a fait. */
export const DONE: Record<CaseActionId, string> = {
  intimider: 'Tu l\'as menacé', payer: 'Tu l\'as payé', jeter_arme: 'Tu l\'as jetée', repeindre: 'Tu l\'as repeinte', accuser: 'Un rival est accusé', corrompre: 'L\'inspecteur est payé',
};
export const ACTION_RESULT: Record<CaseActionId, readonly [good: string, bad: string]> = {
  intimider: ['Le témoin ne dira plus rien', 'Le témoin a tout répété à la police'],
  payer: ['Le témoin a pris l\'argent', 'Le témoin a pris l\'argent, et il a parlé'],
  jeter_arme: ['L\'arme a disparu', 'On t\'a vu avec l\'arme'],
  repeindre: ['La voiture ne se reconnaît plus', 'La peinture n\'a trompé personne'],
  accuser: ['La police regarde ailleurs', 'Ta fausse piste s\'est retournée contre toi'],
  corrompre: ['L\'inspecteur a pris l\'enveloppe', 'L\'inspecteur a refusé l\'enveloppe'],
};
export const GOALS: Record<ContractGoal, IconId> = { eliminer: 'tirer', faire_peur: 'alerte', voler: 'ramasser', enlever_preuve: 'dossier', ramener: 'hommes', faire_partir: 'fuir' };
export const TARGETS: Record<TargetKind, string> = { chef_de_gang: 'Chef de gang', affairiste: 'Homme d\'affaires', traitre: 'Traître', temoin: 'Témoin' };
export const FACT_NAMES: Record<TargetFact, string> = { routine: 'Ses heures', gardes: 'Ses gardes', faiblesse: 'Sa faiblesse' };
export const APPROACH_NOTES: Record<ApproachId, string> = {
  discrete: 'Sans témoin, sans bruit', frontale: 'Tu y vas de face, ils t\'attendent', indirecte: 'Un piège, un complice, une rumeur',
};
export const LINKS: Record<LinkKind, string> = { famille: 'de la famille', voisin: 'un voisin', collegue: 'un collègue' };
export const WARNINGS: Record<NonNullable<Vengeance['warning']>, string> = {
  regard: 'On te suit du regard dans la rue', message: 'Un mot t\'attendait sous la porte', voiture: 'Une voiture tourne près de chez toi',
};
export const STRIKES: Record<VengeanceKind, string> = {
  denonciation: 'Il a tout raconté à la police', embuscade: 'Ils t\'attendent dans la rue', tueur: 'Un tueur est sur ta trace', alliance: 'Un gang rival a pris son parti',
};
export const TRIAL_ASKS: Record<TrialStep, string> = { defense: 'Que réponds-tu à l\'accusation ?', preuve: 'On montre une preuve. Et maintenant ?', parole: 'Tu as la parole une dernière fois' };
export const ACT_ICONS: Record<PrisonActId, IconId> = {
  parler: 'bulle', aider: 'main', defier: 'alerte', travailler: 'materiaux', telephoner: 'telephone', recruter: 'hommes', preparer_evasion: 'cadenas', s_evader: 'fuir',
};
export const ACT_DONE: Record<PrisonActId, readonly [good: string, bad: string]> = {
  parler: ['Vous avez parlé', 'Il t\'a tourné le dos'], aider: ['Il te revaudra ça', 'Il n\'en voulait pas'], defier: ['On te laisse passer, maintenant', 'Il ne s\'est pas laissé faire'],
  travailler: ['Un peu de peine en moins', 'Tu t\'es fait renvoyer de l\'atelier'], telephoner: ['Ton équipe attend tes ordres', 'Personne n\'a répondu'],
  recruter: ['Il te rejoindra à la planque', 'Il refuse'], preparer_evasion: ['Le plan avance', 'Un gardien a failli te voir'], s_evader: ['Te voilà dehors', 'Repris'],
};
export const STAGE_NOTES: Record<SquatStage, string> = {
  vide: 'Des murs et de la poussière', nettoye: 'Propre, mais rien pour dormir', amenage: 'On peut y vivre', confortable: 'Personne ne dirait que c\'est un squat',
};
export const ROLES: Record<TenantRole, readonly [name: string, note: string]> = {
  informateur: ['Informateur', 'Il te dit ce qui se raconte dans le quartier'],
  recrue: ['Prêt à te suivre', 'Il t\'attend parmi les candidats, gratuitement. Il garde son logement'],
  temoin: ['Témoin pour toi', 'Il se porte garant de toi devant la justice'],
};

/** « Cambriolage, Promenade de la Baie, 4e étage » : l'étage, si c'était dans un immeuble. */
export function caseTitle(c: { kind: CrimeKind; streetId: CaseFile['streetId']; pos?: Vec2; homeId?: string; memo?: CaseFile['memo'] }): string {
  const floor = c.homeId?.endsWith('/0/maison') ? null : (c.pos && floorOf(c.pos)) ?? (c.homeId && isFlat(c.homeId) ? Number(c.homeId.split('/')[1]) : null);
  // La vraie voie d'un gros coup. Les anciens dossiers n'en ont pas.
  const place = typeof c.memo?.voie === 'string' ? c.memo.voie : placeOf(getMap(), c);
  return `${CRIMES[c.kind]}, ${place}${floor === null ? '' : `, ${floorName(floor)}`}`;
}
/** « Jour 3, 14:20 ». */
export function when(at: number): string {
  const { day, hour } = clockOf(at);
  return `Jour ${day + 1}, ${hourOf(hour)}`;
}
/** Dizaines de minutes : une seconde de jeu vaut une minute, les unités défileraient. */
export const hourOf = (hour: number): string => `${String(Math.floor(hour)).padStart(2, '0')}:${String(Math.floor((hour % 1) * 6) * 10).padStart(2, '0')}`;
const closing = new Map<string, { at: number; note: string | null }>();
/** « Fermé, ouvre à 09:00 », ou null si c'est ouvert. S'il n'ouvre plus de la journée, on ne sait pas quand. Relu toutes les 10 minutes du jeu. */
function hours(s: GameState, key: string, open: (at: GameState) => boolean): string | null {
  if (!V4_OPEN) return null;
  const at = Math.floor(s.time.now / 10), known = closing.get(key);
  if (known?.at === at) return known.note;
  let note: string | null = null;
  if (!open(s)) {
    note = 'Fermé pour l\'instant';
    for (let t = (at + 1) * 10 + 0.5; t < s.time.now + CLOCK.dayLength; t += 10) if (open({ ...s, time: { ...s.time, now: t } })) { note = `Fermé, ouvre à ${hourOf(clockOf(t).hour)}`; break; }
  }
  closing.set(key, { at, note });
  return note;
}
export const closedNote = (s: GameState, buildingId: string): string | null => hours(s, buildingId, (x) => isOpen(x, buildingId));
/** Un receleur fermé achète quand même : seul son matériel attend. */
export const serviceNote = (s: GameState, service: ServiceDef): string | null => hours(s, `service:${service.id}`, (x) => isServiceOpen(x, service));
/** Nom d'un habitant, ou null si l'on ne le retrouve pas. */
export const nameOf = (s: GameState, personId: string | null): string | null => (personId ? personOf(s, personId)?.name ?? null : null);
