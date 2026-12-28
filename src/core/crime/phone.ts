/**
 * Téléphone, côté police. Propriétaire : dev-enquete. Appelé par `phone` et `nav`, seulement si `PHONE_OPEN`.
 * L'usure du numéro et sa surveillance appartiennent à `state.phone` ; ici, ce que la police en fait.
 *
 * Règle : la police n'écoute qu'un numéro qu'elle a une raison de soupçonner (`tapReason`), et le téléphone ne nomme le joueur que s'il
 * le relie vraiment à ce crime. Une affaire vague ne pèse que là où il est déjà nommé. Une affaire déjà punie n'est plus touchée.
 * Le jetable n'est à aucun nom : on peut l'écouter, jamais remonter au joueur par lui.
 */
import { CRIME, NAV, PHONE } from '../../data';
import { linksOf, personOfUnit } from '../npc';
import { deviceOf, isPhoneLive } from '../phone/read';
import { V4_OPEN, clamp, plateOf } from '../query';
import type { CaseFile, EntityId, GameState, LinkKind, Message, Photo, PhotoSubject, SimContext, Vec2, VictimPhone } from '../types';
import { LINE, addStep, caseOfBody, isAround, isNamed, isOpen, lastAct, makeKnown, num, person, putClue, streetName } from './common';
import { gap, lodgingOf } from './place';
import { putOff, raiseAlarm, victimsOf } from './discover';
import { chargeableIds, inspectorOf, settleNames, startInquiry, take } from './inquiry';

// --- Écoute ------------------------------------------------------------------------

/** Ce qui met la police sur ce numéro, du plus solide au plus faible. */
export const TAP_REASONS = ['nomme', 'connu', 'enquete', 'numero'] as const;
export type TapReason = (typeof TAP_REASONS)[number];
const TAP_WORDS: Record<TapReason, string> = {
  nomme: 'ton nom était déjà dans un dossier', connu: 'la justice te connaît déjà',
  enquete: "ce numéro revenait trop souvent dans le quartier d'une enquête", numero: 'ce numéro revenait trop souvent chez des gens déjà surveillés',
};
const doubtAt = PHONE.line?.doubtAt ?? 50;

/** Celui qui enquête sur un dossier où le joueur est nommé, et que personne n'a payé. */
function hunting(state: GameState): number {
  const own = state.crime.cases.filter((c) => (c.status === 'enquete' || c.status === 'mandat') && isNamed(c)).flatMap((c) => {
    const who = inspectorOf(state, c);
    return who && who.boughtUntil > state.time.now ? [] : [who ? CRIME.inquiry.tempers[who.temper].speed : 1];
  });
  return own.length ? Math.max(...own) : 0;
}
/**
 * Pourquoi la police s'intéresse à ce numéro. null : aucune raison, elle n'écoute pas. Rien ici ne lit qui est le vrai coupable : sans nom
 * au dossier, elle ne tient qu'un numéro qui revient trop. Pure. Pour `phone` et l'interface.
 */
export function tapReason(state: GameState): TapReason | null {
  const device = deviceOf(state);
  if (!device || device.wear < doubtAt) return null;
  if (V4_OPEN && device.model === 'normal') {
    if (hunting(state) > 0) return 'nomme';
    if (state.justice.record.some((r) => r.verdict !== 'relaxe')) return 'connu';
  }
  return V4_OPEN && state.crime.cases.some((c) => c.status === 'enquete' && !CRIME.cases.minor.includes(c.kind)) ? 'enquete' : 'numero';
}
/** Chance, à chaque contrôle (`PHONE.line.checkEvery`), que la surveillance de ce numéro monte d'un cran. Pure, 0 à 1. */
export function tapRisk(state: GameState): number {
  const why = tapReason(state), device = deviceOf(state);
  if (!why || !device) return 0;
  const worn = LINE.wornFrom + (1 - LINE.wornFrom) * clamp((device.wear - doubtAt) / Math.max(1, 100 - doubtAt), 0, 1);
  return clamp(LINE.tap[why] * worn * (why === 'nomme' ? hunting(state) : 1), 0, LINE.tapMax);
}

/** Pourquoi ce numéro a été mis sur écoute, gardé au moment où il l'a été. */
const tapKey = (number: string) => `ecoute_${number}`;
function tapWords(state: GameState, number: string): string {
  const kept = state.crime.memo[tapKey(number)];
  return TAP_WORDS[TAP_REASONS.find((r) => r === kept) ?? tapReason(state) ?? 'numero'];
}

/** L'affaire du joueur dont on parle avec ce contact : son homme y était, son commanditaire l'a demandée, son receleur en achète le butin. */
function talkedAbout(state: GameState, what: 'appel' | 'message' | 'marche', contactId: string): CaseFile | null {
  const contact = state.phone.contacts.find((c) => c.id === contactId), { now } = state.time;
  if (!contact) return null;
  const { ref } = contact;
  const about = (c: CaseFile): boolean => {
    if (ref.type === 'homme') return c.manIds.includes(ref.manId);
    if (ref.type === 'client') return state.contracts.list.some((k) => k.clientId === ref.clientId && k.target.name === c.victim?.name);
    return what === 'marche' && contact.kind === 'receleur' && isTheft(c);
  };
  return [...state.crime.cases].reverse().find((c) => canTouch(state, c) && now - lastAct(c) <= LINE.fresh && about(c)) ?? null;
}
/** Une affaire a été dite sur une ligne écoutée : un indice au dossier dont on parlait. Un seul par numéro et par affaire. */
export function overhear(ctx: SimContext, what: 'appel' | 'message' | 'marche', contactId: string): void {
  const { state } = ctx, device = deviceOf(state);
  if (!V4_OPEN || device?.watch !== 'ecoute') return;
  const own = device.model === 'normal', file = talkedAbout(state, what, contactId) ?? (own ? namedCase(state) : null);
  const ref = `ligne:${device.number}`;
  if (!file || file.clues.some((c) => c.kind === 'telephone' && c.ref === ref) || !ctx.rng.chance(LINE.heard[what])) return;
  const sure = talkedAbout(state, what, contactId) === file;
  putClue(ctx, file, {
    kind: 'telephone', ref, strength: sure ? LINE.strength.ligne : LINE.strength.vague,
    label: sure ? `Une conversation écoutée parlait de cette affaire${own ? '' : ', sur un numéro sans nom'}.` : "Ta ligne écoutée parlait d'affaires louches.",
    link: sure && own ? 'ta ligne était écoutée et tu en as parlé au téléphone' : null,
  });
  addStep(ctx, file, 'indice', null, `Un numéro était sur écoute : ${tapWords(state, device.number)}. ${sure ? 'On y a parlé de cette affaire.' : "On y parlait d'affaires louches."}`);
}

// --- Traçage -----------------------------------------------------------------------

const NO_TRACE = { radius: 1, growth: 1 } as const;
/** Écart en mètres sous lequel la zone est à sa taille. */
const CLOSE = 0.5;

/**
 * Traçage : pendant une forte recherche, un téléphone allumé resserre la zone (`nav.search`) et ralentit sa croissance. L'éteindre la rend :
 * elle reprend en quelques secondes la taille qu'elle aurait eue. Un jetable que personne ne surveille n'est relié à personne : rien à tracer.
 * `growth` est négatif tant que la zone se referme. Pure.
 */
export function traceZone(state: GameState): { radius: number; growth: number } {
  const T = PHONE.trace, zone = state.nav.search, S = NAV.search, device = deviceOf(state);
  const traced = isPhoneLive(state) && state.police.level >= (T?.minLevel ?? 2) && (device?.model === 'normal' || device?.watch === 'ecoute');
  const mult = traced ? { radius: T?.radiusMult ?? 0.55, growth: T?.growthMult ?? 0.5 } : NO_TRACE;
  if (!zone) return mult;
  // Depuis combien de temps la police ne l'a pas vu, donc quelle taille la zone devrait avoir.
  const since = Math.max(0, state.time.now - (zone.until - S.duration));
  const goal = Math.min(S.maxRadius, S.radius * mult.radius + S.growPerSecond * mult.growth * since), gap = goal - zone.radius;
  return Math.abs(gap) <= CLOSE ? mult : { radius: mult.radius, growth: (Math.sign(gap) * LINE.zoneSpeed) / S.growPerSecond };
}

// --- Preuves dans l'appareil ---------------------------------------------------------

const isTheft = (c: CaseFile): boolean => c.kind === 'cambriolage' || c.memo.vol === true;
/** Arrêté, puis puni sur le moment pour ce que la jauge avait compté : ces affaires-là ne se jugent plus par le téléphone. */
const isSettled = ({ player }: GameState): boolean => player.status.kind !== 'arrete' && typeof player.memo.prise === 'number';
/** Affaire du joueur que le téléphone peut encore toucher. */
function canTouch(state: GameState, c: CaseFile): boolean {
  return c.byPlayer && isOpen(c) && c.memo.puni !== true && !(c.heatPaid && isSettled(state));
}
/** L'affaire la plus avancée où il est déjà nommé : là seulement, une affaire vague pèse un peu. */
const namedCase = (state: GameState): CaseFile | null => state.crime.cases
  .filter((c) => canTouch(state, c) && (c.status === 'enquete' || c.status === 'mandat') && isNamed(c)).sort((a, b) => b.progress - a.progress || a.id - b.id)[0] ?? null;

const isVictim = (c: CaseFile, personId: string): boolean => c.victim?.personId === personId || c.memo[`victime_${personId}`] === true;
const caseAt = (list: CaseFile[], pos: Vec2, at: number): CaseFile | null => list
  .find((c) => gap(c.pos, pos) <= CRIME.cases.mergeRange && Math.abs(at - lastAct(c)) <= LINE.around) ?? null;

interface Tie { file: CaseFile; link: string }
/** L'affaire de cette liste que ce sujet montre, et ce qui la relie à celui qui a la photo. */
function tieOf(state: GameState, list: CaseFile[], subject: PhotoSubject, taken: { pos: Vec2; at: number } | null): Tie | null {
  const tie = (file: CaseFile | null | undefined, link: string): Tie | null => (file ? { file, link } : null);
  switch (subject.type) {
    case 'scene':
    case 'joueur': {
      const file = subject.caseId !== null ? list.find((c) => c.id === subject.caseId) : taken && caseAt(list, taken.pos, taken.at);
      return tie(file, subject.type === 'scene' ? 'ton téléphone gardait une photo du lieu du crime' : 'ton téléphone gardait une photo de toi sur les lieux');
    }
    case 'maison': return tie(list.find((c) => lodgingOf(c) === subject.homeId || c.memo.origine === subject.homeId), 'ton téléphone gardait une photo de la maison');
    case 'cible': {
      const name = state.contracts.list.find((k) => k.id === subject.contractId)?.target.name;
      return tie(name === undefined ? null : list.find((c) => c.victim?.name === name), 'ton téléphone gardait une photo de la victime');
    }
    case 'personne': return tie(subject.personId === null ? null : list.find((c) => isVictim(c, subject.personId!)), 'ton téléphone gardait une photo de la victime');
    case 'voiture': {
      const { objectId } = subject;
      if (typeof objectId !== 'number') return null;
      return tie(list.find((c) => c.clues.some((k) => k.kind === 'voiture' && (k.ref === plateOf(objectId) || k.ref === String(objectId)))), 'ton téléphone gardait une photo de la voiture recherchée');
    }
    case 'objet': {
      const good = [...state.finance.goods, ...state.player.bag].find((g) => g.id === subject.goodId), at = good?.takenAt ?? taken?.at;
      if (at === undefined) return null;
      const near = list.filter((c) => isTheft(c) && Math.abs(lastAct(c) - at) <= LINE.around).sort((a, b) => Math.abs(lastAct(a) - at) - Math.abs(lastAct(b) - at));
      return tie(near[0], "ton téléphone gardait une photo d'un objet volé");
    }
  }
}
/** Un message relie s'il montre l'affaire, donne son lieu, ou nomme sa victime ou sa rue au moment des faits. */
function tieOfMessage(ctx: SimContext, list: CaseFile[], m: Message): Tie | null {
  const { attachment: a } = m;
  if (a?.type === 'photo') { const tie = tieOf(ctx.state, list, a.subject, null); if (tie) return tie; }
  if (a?.type === 'lieu') {
    const { target } = a;
    const file = target.type === 'batiment' ? list.find((c) => (c.buildingId === target.buildingId || c.homeId === target.buildingId) && Math.abs(m.at - lastAct(c)) <= LINE.around)
      : target.type === 'point' ? caseAt(list, target.pos, m.at) : null;
    if (file) return { file, link: 'un message de ton téléphone donnait le lieu du crime' };
  }
  const words = Object.values(m.text.params);
  const named = list.find((c) => c.victim !== null && !/^Une? /.test(c.victim.name) && words.includes(c.victim.name));
  if (named) return { file: named, link: 'un message de ton téléphone parlait de la victime' };
  const there = list.find((c) => words.includes(streetName(ctx.map, c)) && Math.abs(m.at - lastAct(c)) <= LINE.sameTime);
  return there ? { file: there, link: "un message de ton téléphone en parlait à l'heure du crime" } : null;
}

/** Range une preuve de l'appareil au dossier. Faux : elle n'apprend rien à personne. */
function keep(ctx: SimContext, ref: string, what: 'message' | 'photo', tie: Tie | null): boolean {
  const { state } = ctx, file = tie?.file ?? namedCase(state);
  if (!file) return false;
  // Crime encore inconnu de la police, mais déjà compté par la jauge qui le fait arrêter : il ne se paie pas deux fois.
  if (file.status === 'cache' && file.heatPaid && state.player.status.kind !== 'arrete') return false;
  const old = file.clues.find((c) => c.kind === 'telephone' && c.ref === ref);
  if (!old && file.clues.filter((c) => c.kind === 'telephone' && /^(message|photo):/.test(c.ref ?? '')).length >= LINE.itemsMax) return false;
  const clue = old ?? putClue(ctx, file, {
    kind: 'telephone', ref, known: true, strength: tie ? LINE.strength[what] : LINE.strength.vague, link: tie?.link ?? null,
    label: tie ? `${what === 'photo' ? 'Une photo' : 'Un message'} dans ton téléphone.` : "Ton téléphone parlait d'affaires louches.",
  });
  if (!clue) return false;
  if (old) return true;
  if (tie) addStep(ctx, file, 'indice', null, `Ton téléphone a été saisi : ${tie.link}.`, true);
  // Personne n'a encore découvert ce crime : l'indice attend dans un tiroir. Sinon l'inspecteur le relève aussitôt.
  if (file.status === 'cache') return true;
  startInquiry(ctx, file);
  take(ctx, file, clue);
  if (tie) makeKnown(ctx, file);
  return true;
}
/**
 * Arrêté avec ce téléphone : messages et photos `compromising` encore présents deviennent des indices de genre `telephone`. Rend combien.
 * Peut être appelé deux fois pour le même appareil : à la prise, puis quand `phone` le retire. Rien n'est compté en double au dossier.
 */
export function seizePhone(ctx: SimContext, messages: readonly Message[], photos: readonly Photo[]): number {
  if (!V4_OPEN) return 0;
  const { state } = ctx, own = [...state.crime.cases].reverse().filter((c) => canTouch(state, c));
  let kept = 0;
  // Ce qui relie passe avant ce qui est vague.
  const found = [
    ...photos.filter((p) => p.compromising).map((p) => ({ ref: `photo:${p.id}`, what: 'photo' as const, tie: tieOf(state, own, p.subject, p) })),
    ...messages.filter((m) => m.compromising).map((m) => ({ ref: `message:${m.id}`, what: 'message' as const, tie: tieOfMessage(ctx, own, m) })),
  ].sort((a, b) => Number(b.tie !== null) - Number(a.tie !== null));
  for (const f of found) if (keep(ctx, f.ref, f.what, f.tie)) kept++;
  // Tout de suite : c'est au pas suivant que se décide s'il passe au tribunal.
  if (kept) settleNames(ctx);
  return kept;
}

/**
 * Ce que vaut une photo. `caseId` : l'affaire qu'elle prouve ; du joueur, la garder est dangereux (`compromising`), d'un autre, c'est un moyen
 * de pression. `personId` : la personne qu'elle permet de presser, un témoin par exemple. Les deux vides : cible d'un contrat confirmée.
 * null : elle ne prouve rien. Pure.
 */
export function photoValue(state: GameState, subject: PhotoSubject): { caseId: EntityId | null; personId: string | null } | null {
  if (!V4_OPEN) return null;
  const open = [...state.crime.cases].reverse().filter(isOpen), own = open.filter((c) => c.byPlayer);
  if (subject.type === 'personne' && subject.personId !== null) {
    const { personId } = subject;
    // Seulement un témoin que le joueur connaît.
    const file = own.find((c) => c.known && c.clues.some((k) => k.kind === 'temoin' && k.known && k.ref === personId));
    if (file) return { caseId: file.id, personId };
  }
  const tie = tieOf(state, subject.type === 'scene' ? open : own, subject, null);
  if (tie) return { caseId: tie.file.id, personId: null };
  return subject.type === 'cible' && state.contracts.list.some((k) => k.id === subject.contractId && k.status === 'accepte') ? { caseId: null, personId: null } : null;
}

// --- Téléphone d'une victime -----------------------------------------------------------

const CLOSEST: LinkKind[] = ['famille', 'collegue', 'voisin'];
/** Le corps a un téléphone que personne n'a pris : à qui, et qui appellera. null : rien. Pure. */
export function victimPhoneOf(state: GameState, bodyId: EntityId): Pick<VictimPhone, 'personId' | 'caseId' | 'callerId'> | null {
  const body = V4_OPEN ? state.npc.bodies.find((b) => b.id === bodyId) : null;
  if (!body) return null;
  const file = caseOfBody(state, bodyId);
  // La police est déjà là : le téléphone est à elle.
  if (file?.discovery.stage === 'trouve') return null;
  const personId = (body.unitId !== null ? personOfUnit(state, body.unitId) : null)
    ?? (file ? victimsOf(file).find((id) => person(state, id)?.name === body.name) ?? (file.bodyId === bodyId ? file.victim?.personId ?? null : null) : null);
  if (personId === null || state.phone.victims.some((v) => v.personId === personId)) return null;
  const kin = linksOf(state, personId).filter((l) => l.personId !== personId && isAround(state, l.personId))
    .sort((a, b) => CLOSEST.indexOf(a.kind) - CLOSEST.indexOf(b.kind) || (a.personId < b.personId ? -1 : 1));
  return { personId, caseId: file?.id ?? null, callerId: kin[0]?.personId ?? null };
}
/** Le proche est rassuré : la découverte attend `seconds` de plus. Une fois par appel. Faux : trop tard, plus de dossier, ou il n'y croit plus. */
export function stallDiscovery(ctx: SimContext, caseId: EntityId, seconds: number): boolean {
  const { state } = ctx, { now } = state.time, file = state.crime.cases.find((c) => c.id === caseId);
  if (!V4_OPEN || !file || !(seconds > 0)) return false;
  const { memo } = file, left = LINE.stallMax - num(memo, 'calmeTotal');
  if (left <= 0 || now - num(memo, 'calmeA', -Infinity) < LINE.stallGap) return false;
  const gain = Math.min(seconds, left), callerId = state.phone.victims.find((v) => v.caseId === caseId)?.callerId ?? null;
  if (!putOff(ctx, file, gain, callerId)) return false;
  memo.calmeA = now;
  memo.calmeTotal = num(memo, 'calmeTotal') + gain;
  return true;
}
/** Le proche doute pour de bon : il prévient la police. Il sait que ce n'était pas la victime, pas qui c'était. */
export function relativeWarns(ctx: SimContext, victim: VictimPhone): void {
  const { state } = ctx, file = state.crime.cases.find((c) => c.id === victim.caseId), who = person(state, victim.callerId);
  if (!V4_OPEN || !file || !who || !isAround(state, who.id) || !raiseAlarm(ctx, file, who)) return;
  putClue(ctx, file, { kind: 'telephone', ref: `victime:${victim.personId}`, strength: LINE.strength.proche, label: 'Quelqu’un a répondu au téléphone de la victime.' });
}

// --- Un pas --------------------------------------------------------------------------------

/** Appelé par `stepCrime` si `PHONE_OPEN` : retient pourquoi un numéro est écouté, ce qu'il a sur lui quand on le prend, et ce qui est déjà puni. */
export function stepPhoneTrail(ctx: SimContext): void {
  const { state } = ctx, { crime, phone, time, justice } = state, { memo } = crime;
  for (const d of [phone.main, phone.burner]) {
    if (d?.watch === 'ecoute' && memo[tapKey(d.number)] === undefined) memo[tapKey(d.number)] = tapReason(state) ?? 'numero';
  }
  if (time.tick % 200 === 0) for (const key in memo) {
    if (key.startsWith('ecoute_') && key !== tapKey(phone.main?.number ?? '') && key !== tapKey(phone.burner?.number ?? '')) delete memo[key];
  }
  for (const e of ctx.events) {
    // Lu dès la prise : ce qui relie l'appareil à un crime se juge avec le reste, au même procès. Un jetable en main se range : c'est le sien qu'on trouve.
    if (e.type === 'player_caught' && phone.main) seizePhone(ctx, Object.values(phone.messages).flat(), phone.photos);
    if (e.type !== 'player_status') continue;
    if (e.status === 'arrete') {
      // Aucun dossier contre lui : la peine de la jauge vaut pour tout ce qu'elle a compté.
      if (chargeableIds(state).length) delete memo.peineA; else memo.peineA = time.now;
    } else if (typeof memo.peineA === 'number') {
      const at = memo.peineA;
      delete memo.peineA;
      if ((justice.record.at(-1)?.at ?? -Infinity) >= at) continue;
      for (const c of crime.cases) {
        if (!c.byPlayer || !c.heatPaid || !isOpen(c) || c.at > at) continue;
        c.memo.puni = true;
        for (const k of c.clues) if (k.kind === 'telephone' && !k.collected) delete c.memo[`lien_${k.id}`];
      }
    }
  }
}
