/**
 * V4. Journal et radio. Propriétaire : dev-sauvegarde. Seul fichier à écrire dans `city.news`.
 * Aucune nouvelle sans fait réel : `crime`, `justice` et `contracts` apportent les leurs par `publishNews`, la ville ajoute les
 * verdicts, les rues qui changent de main et une page du matin. Le journal peut se tromper (`errors`), jamais sur un verdict ni sur la ville.
 *
 * Notes dans `city.memo`, gardées par la sauvegarde :
 * - `presse` : faits en attente de parution, en JSON ; `presse_a` : prochaine parution.
 * - `coup_<dossier>` : gros coup découvert, pas encore refermé.
 * - `jour_paru` : dernier matin raconté. `jour_rues`, `jour_affaires`, `jour_orage` : ce qui s'est passé depuis.
 */
import { CITY, GANGS, NEWS, STREETS } from '../../data';
import DATA from '../../data/news.json';
import { V4_OPEN, inSentence, newId } from '../query';
import type { EntityId, GameEvent, GameState, NewsItem, NewsKind, SimContext, StreetId } from '../types';
import { clockOf } from './clock';
import { temperatureOf } from './climate';

export interface NewsFact {
  /** `accident` : personne n'a voulu ce qui est arrivé. Ses titres à lui, rangé avec les nouvelles de la ville : le journal ne s'y trompe jamais. */
  kind: NewsKind | 'accident';
  caseId: EntityId | null;
  streetId: StreetId | null;
  /** Nom de la victime ou du condamné. */
  name: string | null;
  /** Ce qu'on sait vraiment, une phrase. Le journal peut la déformer (`NEWS.wrongChance`). */
  body: string;
  source: NewsItem['source'];
}
type Told = NewsFact & { kind: NewsKind };
/** `detail` : clé de `details`, notée tout de suite, car le dossier ou le procès peut avoir disparu à la parution. */
type Pending = Told & { at: number; detail: string | null };

const { details: DETAILS, unnamed: UNNAMED, errors: ERRORS, rumors: RUMORS, surnames: SURNAMES, texts: TEXTS } = DATA;
const listOf = (table: Record<string, string[]>, key: string | null): string[] | undefined => (key === null ? undefined : table[key]);

/** Fin des clés de `details` pour un gros coup resté sans coupable. */
const CLOSED = '_classe', CLOSED_BODY = "La police n'a trouvé aucun coupable. Le dossier est refermé.";

// --- Mots -------------------------------------------------------------------------

const lower = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);
/** « rue de la Gare ». */
const placeOf = (id: StreetId | null): string => (id ? lower(STREETS[id].name) : TEXTS.town);
const fill = (text: string, words: Record<string, string | number>): string =>
  text.replace(/\{(\w+)\}/g, (whole, key: string) => String(words[key] ?? whole));

// --- Recevoir un fait ---------------------------------------------------------------

/** Un gros coup a ses propres titres, avant ceux du crime. null : dossier ordinaire, ou déjà rangé. */
function heistDetail(state: GameState, caseId: EntityId | null): string | null {
  const memo = state.crime.cases.find((c) => c.id === caseId)?.memo, key = memo?.coupRate === true ? `${memo.coup}_rate` : String(memo?.coup);
  return listOf(DETAILS, key) ? key : null;
}
/** Ce qui distingue deux faits du même genre : le crime, le verdict, la suite de l'enquête. */
function detailOf(state: GameState, { kind, caseId }: Told): string | null {
  const file = state.crime.cases.find((c) => c.id === caseId), old = state.crime.archive.find((c) => c.id === caseId);
  if (kind === 'crime') return heistDetail(state, caseId) ?? file?.kind ?? old?.kind ?? null;
  if (kind === 'proces') return state.justice.trial?.verdict ?? old?.outcome ?? null;
  if (kind === 'enquete') return old ? (old.outcome === 'autre_coupable' ? 'autre_coupable' : 'classe') : file?.status ?? null;
  return null;
}
function readPending(state: GameState): Pending[] {
  const { presse } = state.city.memo;
  return typeof presse === 'string' ? JSON.parse(presse) as Pending[] : [];
}
/** Le plus urgent d'abord. `earliest` : pas avant, pour laisser lire la nouvelle d'avant. */
function writePending(state: GameState, list: Pending[], earliest: number): void {
  const { memo } = state.city;
  if (!list.length) {
    delete memo.presse;
    delete memo.presse_a;
    return;
  }
  list.sort((a, b) => a.at - b.at);
  memo.presse = JSON.stringify(list);
  memo.presse_a = Math.max(earliest, list[0].at);
}

/** Le même fait envoyé deux fois ne paraît qu'une fois. */
function queue(ctx: SimContext, fact: Told, detail: string | null): void {
  const { state, rng } = ctx, { kind, caseId, streetId, name, body, source } = fact, list = readPending(state);
  if (list.some((p) => p.kind === kind && p.caseId === caseId && p.streetId === streetId && p.body === body)) return;
  const at = state.time.now + rng.range(...NEWS.delay) * (source === 'radio' ? DATA.radioShare : 1);
  list.push({ kind, caseId, streetId, name, body, source, at, detail });
  const last = state.city.news.at(-1);
  writePending(state, list, last ? last.at + DATA.spacing : 0);
}
/**
 * Fait paraître une nouvelle, `NEWS.delay` secondes plus tard ; la radio va plus vite. Pour `crime`, `justice` et `contracts`, dans
 * un pas ou une commande. Le titre s'accorde au dossier (`caseId`) ou au procès en cours.
 */
export function publishNews(ctx: SimContext, fact: NewsFact): void {
  if (!V4_OPEN) return;
  if (fact.kind === 'accident') { queue(ctx, { ...fact, kind: 'ville' }, 'accident'); return; }
  const told = fact as Told;
  queue(ctx, told, detailOf(ctx.state, told));
}

// --- Paraître -----------------------------------------------------------------------

/** Une erreur qui se voit dans le texte : mauvaise rue du quartier, mauvais nom, fausse piste. Rend le fait tel que raconté. */
function mistake(ctx: SimContext, fact: Pending): Pending {
  const { rng } = ctx, { streetId, name, body } = fact, versions: Pending[] = [];
  for (const kind of ERRORS[fact.kind] as string[]) {
    if (kind === 'rue' && streetId) {
      const near = (Object.keys(STREETS) as StreetId[]).filter((id) => id !== streetId && STREETS[id].district === STREETS[streetId].district);
      if (!near.length) continue;
      const other = rng.pick(near), right = placeOf(streetId);
      // La phrase et le titre se trompent ensemble.
      versions.push({ ...fact, streetId: other, body: body.replaceAll(STREETS[streetId].name, STREETS[other].name).replaceAll(right, placeOf(other)) });
    } else if (kind === 'nom' && name?.includes(' ')) {
      const [first, ...rest] = name.split(' '), wrong = `${first} ${rng.pick(SURNAMES.filter((s) => s !== rest.join(' ')))}`;
      versions.push({ ...fact, name: wrong, body: body.replaceAll(name, wrong) });
    } else if (kind === 'piste') {
      const rumors = listOf(RUMORS, fact.kind);
      if (rumors) versions.push({ ...fact, body: `${body} ${rng.pick(rumors)}` });
    }
  }
  return versions.length ? rng.pick(versions) : fact;
}
function titleOf(ctx: SimContext, { kind, detail, name, streetId }: Pending): string {
  const { rng, state } = ctx, blank = name === null ? listOf(UNNAMED, kind) : undefined;
  const words = { nom: name ?? TEXTS.unknown, lieu: placeOf(streetId) };
  const titles = (blank ?? listOf(DETAILS, detail) ?? NEWS.titles[kind]).map((t) => fill(t, words));
  // Pas deux fois le même gros titre d'affilée.
  const fresh = titles.filter((t) => !state.city.news.some((n) => n.title === t));
  return rng.pick(fresh.length ? fresh : titles);
}
function print(ctx: SimContext, fact: Pending): void {
  const { state, rng } = ctx, { city, time } = state;
  // Le coup a pu réussir ou échouer depuis que la nouvelle est partie : son titre se choisit maintenant.
  if (fact.kind === 'crime') fact.detail = heistDetail(state, fact.caseId) ?? fact.detail;
  // Une affaire classée l'est vraiment : pas de fausse piste ensuite.
  const told = !fact.detail?.endsWith(CLOSED) && rng.chance(NEWS.wrongChance) ? mistake(ctx, fact) : fact;
  const { source, kind, body, caseId, streetId } = told;
  const news: NewsItem = { id: newId(state), at: time.now, source, kind, title: titleOf(ctx, told), body, caseId, streetId };
  city.news.push(news);
  if (city.news.length > NEWS.max) city.news.splice(0, city.news.length - NEWS.max);
  ctx.emit({ type: 'news_published', news });
}

// --- Ce que la ville raconte d'elle-même ----------------------------------------------

function count(state: GameState, key: 'jour_rues' | 'jour_affaires' | 'jour_orage'): void {
  state.city.memo[key] = Number(state.city.memo[key] ?? 0) + 1;
}
function gangNews(ctx: SimContext, streetId: StreetId, detail: string, body: string): void {
  queue(ctx, { kind: 'gang', caseId: null, streetId, name: null, body, source: 'radio' }, detail);
}
function listen(ctx: SimContext, event: GameEvent): void {
  const { state } = ctx;
  switch (event.type) {
    case 'clash_ended': {
      const { streetId, winner } = event, { gang, owner } = state.streets[streetId];
      // Prise par le joueur entre-temps : `street_captured` l'a déjà raconté. `world` ne change le gang qu'au pas suivant.
      if (owner === 'joueur') return;
      const taken = winner !== gang, words = { lieu: placeOf(streetId), gang: GANGS[winner].name, autre: GANGS[gang].name };
      if (taken) count(state, 'jour_rues');
      gangNews(ctx, streetId, clockOf(state.time.now).night ? 'gang_nuit' : 'gang_jour', fill(taken ? TEXTS.clashTaken : TEXTS.clashHeld, words));
      return;
    }
    case 'street_captured':
    case 'street_lost': {
      const { streetId } = event, gang = GANGS[state.streets[streetId].gang].name;
      count(state, 'jour_rues');
      gangNews(ctx, streetId, 'rue_prise', fill(event.type === 'street_captured' ? TEXTS.captured : TEXTS.lost, { rue: inSentence(STREETS[streetId].name), gang, autre: gang }));
      return;
    }
    case 'trial_ended': {
      const body = fill(TEXTS.verdicts[event.verdict], { montant: Math.round(event.fine) });
      queue(ctx, { kind: 'proces', caseId: null, streetId: null, name: null, body, source: 'journal' }, event.verdict);
      return;
    }
    case 'case_closed': {
      const { id, outcome, streetId } = event.summary, key = `coup_${id}`, detail = `${state.city.memo[key]}${CLOSED}`;
      delete state.city.memo[key];
      // Aucun nom : la police n'a pas trouvé qui.
      if (outcome === 'classe' && listOf(DETAILS, detail)) queue(ctx, { kind: 'enquete', caseId: id, streetId, name: null, body: CLOSED_BODY, source: 'journal' }, detail);
      return;
    }
    case 'case_reported': count(state, 'jour_affaires'); return;
    case 'weather_changed': if (event.to === 'orage') count(state, 'jour_orage'); return;
    default:
  }
}
/** Les gros coups découverts : un dossier sans suites est retiré dans le pas même où il se ferme, il est trop tard pour le lire. */
function noteHeists({ crime, city }: GameState): void {
  for (const { id, memo, discovery } of crime.cases) {
    if (memo.coup !== undefined && memo.resume !== true && discovery.stage === 'trouve' && listOf(DETAILS, String(memo.coup))) city.memo[`coup_${id}`] = String(memo.coup);
  }
}
/** Une page par matin : ce qui s'est passé depuis la veille, et le temps qu'il fait. */
function morningPage(ctx: SimContext): void {
  const { state } = ctx, { memo, weather: { current } } = state.city, { day, hour } = clockOf(state.time.now), [from, to] = DATA.morning;
  // Partie neuve ou venue de la V3 : première page le matin suivant.
  memo.jour_paru ??= hour < from ? day - 1 : day;
  if (day === memo.jour_paru || hour < from) return;
  memo.jour_paru = day;
  const streets = Number(memo.jour_rues ?? 0), cases = Number(memo.jour_affaires ?? 0), storm = Number(memo.jour_orage ?? 0);
  delete memo.jour_rues;
  delete memo.jour_affaires;
  delete memo.jour_orage;
  // Matin passé en mission du menu : trop tard pour la page de ce jour-là.
  if (hour >= to) return;
  const many = ([one, more]: string[], n: number) => (n > 0 ? fill(n === 1 ? one : more, { n }) : null);
  const facts = [many(TEXTS.streets, streets), many(TEXTS.cases, cases), storm && current !== 'orage' ? TEXTS.storm : null].filter((t) => t !== null);
  const sky = fill(TEXTS.weather, { temps: lower(CITY.weather.types[current].name), degres: Math.round(temperatureOf(state)) });
  print(ctx, {
    kind: 'ville', caseId: null, streetId: null, name: null, source: 'journal', at: state.time.now,
    body: [...facts, sky].join(' '),
    detail: streets ? 'ville_rues' : cases ? 'ville_affaires' : current === 'orage' ? 'ville_gronde' : storm ? 'ville_orage' : `ville_${current}`,
  });
}

/** Un pas, à la fin de `stepCity`, seulement si `V4_OPEN`. `frozen` : mission du menu, on note les faits, rien ne paraît. */
export function stepNews(ctx: SimContext, frozen: boolean): void {
  const { state } = ctx, { memo } = state.city, { now } = state.time;
  for (const event of ctx.events) listen(ctx, event);
  noteHeists(state);
  if (frozen) return;
  morningPage(ctx);
  if (typeof memo.presse_a !== 'number' || now < memo.presse_a) return;
  const [next, ...rest] = readPending(state);
  print(ctx, next);
  writePending(state, rest, now + DATA.spacing);
}
