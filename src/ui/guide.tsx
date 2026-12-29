/**
 * Conseils courts, une seule fois par partie : les touches, la voiture, la ville, puis le premier cambriolage et la première
 * vente. Un seul conseil à l'écran à la fois. Ils s'effacent seuls et rien ne s'arrête. La suite (blanchir, acheter) se lit dans « À faire », à la planque.
 */
import type { ComponentChildren } from 'preact';
import { driveSettings } from '../app/api';
import type { KeyAction } from '../app/keys';
import { isPhoneOut } from '../core/phone';
import { distance, isActive, isUpstairs, vehicleById } from '../core/query';
import type { Command, GameState, Unit } from '../core/types';
import { homeState, isVenueOpen, streetHomesOf, venueAt } from '../core/world';
import { VENUES } from '../data';
import { isAlerted } from './blame';
import { ride } from './cars';
import { hero, isDirectView, others, proposal } from './direct';
import { isBurglar, isGuest, isWelcome } from './guest';
import { keyLabel, keyNames, moveLabel } from './keyboard';
import { currentDistrict } from './map';
import { adviceLine, strolling } from './places';
import { inPrison } from './prison';
import { store, useGame, useLocal, type GuideId } from './store';
import { v3Open } from './text';
import { atDeadCounter } from './venues';

const KEY = 'clan.guides';
/** Les touches du volant se relisent aux premiers trajets, une fois par trajet. */
const TRIPS = 3;
let trip = false;
/** Millisecondes avant qu'il s'efface tout seul. */
const STAY = 16000;
let seen: { seed: number; ids: GuideId[] } | null = null;
let timer = 0;

function known(s: GameState): GuideId[] {
  if (seen?.seed !== s.seed) {
    seen = { seed: s.seed, ids: [] };
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
      if (saved?.seed === s.seed && Array.isArray(saved.ids)) seen.ids = saved.ids;
    } catch { /* stockage refusé : le conseil reviendra à la prochaine visite */ }
  }
  return seen.ids;
}
/** Le retire sans le compter comme lu : il reviendra. */
export function closeGuide(): void {
  clearTimeout(timer);
  if (store.local.guide) store.set({ guide: null });
}
/** Fermé par le joueur ou resté assez longtemps : il ne reviendra plus. */
function finishGuide(): void {
  const { guide } = store.local;
  const s = store.api.getState();
  if (guide && s) {
    known(s).push(guide);
    try { localStorage.setItem(KEY, JSON.stringify(seen)); } catch { /* idem */ }
  }
  closeGuide();
}
/** Action en cours, équipe repérée ou assaut annoncé : la place et l'attention vont au combat. */
function busy(s: GameState): boolean {
  const m = s.mission!;
  return m.stage !== 'approche' || (m.sortie?.actionStartedAt ?? null) !== null
    || Object.values(s.streets).some((x) => x.attack?.warned);
}
/** À appeler souvent : ne fait rien si le conseil a déjà été lu. */
export function watchGuides(s: GameState): void {
  // La séance finie, son conseil est lu : il ne revient pas à la suivante.
  if (store.local.guide === 'prison' && !inPrison(s)) finishGuide();
  if (s.phase !== 'mission' || !s.mission?.sortie || busy(s)) { closeGuide(); return; }
  const me = hero(s);
  if (me && !isActive(me)) { closeGuide(); return; }
  // Le téléphone sorti a ses propres conseils.
  if (isPhoneOut(s)) { closeGuide(); return; }
  // Passager, d'un taxi ou d'un de ses hommes : rien à conduire. Les touches utiles sont près de la voiture.
  if (me && me.vehicleId !== null && vehicleById(s, me.vehicleId)?.seats[0] !== me.id) { trip = false; closeGuide(); return; }
  const jail = inPrison(s);
  // Les mains vides, entre des murs : les conseils de la rue attendent la sortie.
  if (jail && store.local.guide !== 'prison') closeGuide();
  const driving = me ? me.vehicleId !== null : !!ride()?.driver;
  if (!driving) trip = false;
  // Au volant, les touches de la marche n'aident plus, et l'inverse.
  // Sorti du magasin ou passé client : ce conseil ne parle plus de ce qu'il a devant lui.
  if ((store.local.guide === 'dedans' && !isBurglar(s)) || (store.local.guide === 'client' && !isCustomer(s)) || (store.local.guide === 'invite' && !isGuest(s))) closeGuide();
  // Entré quelque part : il parlait de la porte d'un logement, vu de la rue. Cambriolé, c'est lu ; dans une boutique ou un hall, il reviendra devant une autre.
  if (store.local.guide === 'maison' && me && (isUpstairs(me.pos) || s.homes.active?.enteredBy)) { if (isBurglar(s) && !venueAt(s, store.api.map)) finishGuide(); else closeGuide(); }
  if (me && store.local.guide === (driving ? 'perso' : 'volant')) finishGuide();
  // L'annonce de la sortie dit déjà quoi faire : le reste attend qu'elle soit lue.
  if (store.local.guide || store.local.announce) return;
  const wanted: (GuideId | false)[] = jail ? ['prison'] : [me !== null && !driving && 'perso', driving && !trip && known(s).filter((x) => x === 'volant').length < TRIPS && 'volant', ...(me && v3Open(store.api.map) ? theft(s, me) : []), currentDistrict(s) !== 'banlieue' && 'ville'];
  const id = wanted.find((x): x is GuideId => x !== false && (x === 'volant' || !known(s).includes(x)));
  if (!id) return;
  if (id === 'volant') trip = true;
  store.set({ guide: id });
  clearTimeout(timer);
  timer = window.setTimeout(finishGuide, STAY);
}
/** Le premier vol, au moment où chaque chose se présente. */
function theft(s: GameState, me: Unit): (GuideId | false)[] {
  const inside = isBurglar(s);
  // La soirée d'un ami : rien d'autre, ni vol ni receleur.
  if (isGuest(s)) return ['invite'];
  const near = !inside && me.vehicleId === null && !isUpstairs(me.pos) && streetHomesOf(store.api.map).some((h) => h.kind === 'logement' && distance(h.doorOutside, me.pos) < DOOR && homeState(s, h.id).restUntil <= s.time.now && !isWelcome(s, h.id));
  return [isCustomer(s) && 'client', near && 'maison', inside && 'dedans', !inside && s.player.bag.length > 0 && 'vendre'];
}
/** Dans un lieu ouvert où un comptoir vend, sans avoir forcé la porte. Devant un comptoir qui ne vend rien, le conseil se tait. */
function isCustomer(s: GameState): boolean {
  const here = venueAt(s, store.api.map);
  return !!here && !!VENUES[here.id]?.menu?.length && isVenueOpen(s, here.id) && !isBurglar(s) && !atDeadCounter(s);
}
/** Mètres d'une porte où le conseil du premier cambriolage arrive. */
const DOOR = 6;
const K = ({ of }: { of: KeyAction }) => <kbd>{keyLabel(of)}</kbd>;
type Now = 'agir' | 'autre' | 'plus_loin' | 'en_cours' | null;
/** Où est « observer » en ce moment : sous la touche Agir, un appui plus loin, plusieurs, déjà lancé, ou pas proposé. */
function watching(s: GameState): Now {
  if (s.homes.scoutingId !== null) return 'en_cours';
  const scouts = (o: { command: Command | null } | null | undefined) => o?.command?.type === 'scout_home';
  if (scouts(proposal(s))) return 'agir';
  const at = others(s).findIndex(scouts);
  return at < 0 ? null : at === 0 ? 'autre' : 'plus_loin';
}
/** Ce qu'il peut faire de cette maison, avec la touche qui le fait vraiment ici. */
function HomeLine() {
  const s = useGame((g) => [watching(g), proposal(g)?.command?.type].join());
  const now = watching(s), enter = proposal(s)?.command?.type === 'enter_home';
  switch (now) {
    case 'en_cours': return <>Reste près d'elle : tu apprends ce qu'elle cache</>;
    case 'agir': return <><K of="agir" /> l'observer, puis va à la porte</>;
    case 'autre': case 'plus_loin': return <>{enter && <><K of="agir" /> entrer, </>}<K of="autre" /> {now === 'autre' ? 'l\'observer' : 'plusieurs fois : l\'observer'}</>;
    default: return enter ? <><K of="agir" /> entrer</> : <>Tourne-toi vers elle pour l'observer</>;
  }
}
/** Le conseil affiché. Les touches du personnage ne servent pas en pause. */
const shownGuide = (s: GameState): GuideId | null => {
  const { guide } = store.local;
  return guide && (hero(s) === null || guide === 'ville' || isDirectView(s)) ? guide : null;
};
/** La phrase « quoi faire » de l'écran des ordres : elle laisse passer l'annonce qui la dit, et le conseil de passage. */
export function orderTip(s: GameState): string | null {
  const tip = isAlerted(s) || !strolling(s.mission!) ? null : adviceLine(s);
  return tip && !shownGuide(s) && store.local.announce?.detail !== tip ? tip : null;
}
/** Un conseil est à l'écran : les autres attendent leur tour. */
export const advised = (s: GameState): boolean => shownGuide(s) !== null || (s.phase === 'mission' && !isDirectView(s) && orderTip(s) !== null);
export function GuideCard() {
  const { guide } = useLocal((l) => l.guide), me = hero() !== null;
  useGame((s) => `${isDirectView(s)}${driveSettings(store.api.settings).steering}`);
  if (!guide || !shownGuide(store.api.getState()!)) return null;
  const k = keyNames;
  const lines: Record<GuideId, ComponentChildren[]> = {
    perso: [<><kbd>{moveLabel()}</kbd> bouger, <K of="courir" /> courir</>, <><kbd>Clic</kbd> tirer, <kbd>Clic droit</kbd> viser</>, <><K of="agir" /> agir, <K of="pause" /> pause</>],
    volant: me ? [
      driveSettings(store.api.settings).steering === 'volant'
        ? <><K of="haut" /> accélérer, <K of="bas" /> freiner, <kbd>{keyLabel('gauche')} {keyLabel('droite')}</kbd> tourner</>
        : <><kbd>{moveLabel()}</kbd> pousser vers un côté de l'écran</>,
      <><K of="courir" /> frein à main, <K of="klaxon" /> klaxon</>,
      <><K of="diriger" /> diriger, <K of="camera_voiture" /> caméra, <K of="reglage_voiture" /> réglage</>,
    ]
      : [<><kbd>Clic droit</kbd> la voiture y va seule</>, <><kbd>{k.KeyW} {k.KeyA} {k.KeyS} {k.KeyD}</kbd> conduire, <kbd>Maj</kbd> frein à main, <kbd>{k.KeyY}</kbd> descendre</>],
    ville: ['Ici, un autre gang tient les rues', <><K of="carte" /> la carte de la ville</>],
    maison: ['Cette maison se cambriole', <HomeLine />, 'La nuit, ou quand il n\'y a personne'],
    dedans: [<>Devant un meuble, <K of="agir" /> fouiller</>, <><K of="accroupi" /> te baisser, sans bruit</>, <><K of="sac" /> ton sac : prends ce qui vaut le plus</>],
    invite: ['Passe la soirée, puis repars par la porte'],
    client: [<>Au comptoir, <K of="agir" /> pour acheter</>],
    prison: ['Gagne des alliés, ou travaille à l\'atelier', 'Prépare ton évasion dans les cellules'],
    vendre: ['Un receleur rachète ça contre de l\'argent sale', <><K of="carte" /> pour le trouver</>],
  };
  return <aside class="guide" key={guide} data-hud><ul>{lines[guide].map((x, i) => <li key={i}>{x}</li>)}</ul></aside>;
}
