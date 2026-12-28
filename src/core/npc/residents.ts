/** Qui habite où, et quand il y est. Pur : la graine vient de l'identifiant de la maison, jamais de `ctx.rng`. */
import { ENEMIES, HOMES, NPC } from '../../data';
import DATA from '../../data/people.json';
import { clockOf } from '../city';
import { createRng, seedRng } from '../rng';
import type { CharacterModelId, HomeDef, Resident, Rng, TowerDef } from '../types';
import { getMap, homeById, towerById } from '../world';

const LAST = [
  'Marchetti', 'Keller', 'Novak', 'Delmas', 'Ortega', 'Brandt', 'Rossi', 'Lindqvist', 'Moreau', 'Vasseur', 'Kowalski', 'Santoro',
  'Haddad', 'Berger', 'Costa', 'Petrov', 'Lambert', 'Fischer', 'Amara', 'Doyle',
];
const MEN = ['Paul', 'Victor', 'Hugo', 'Sami', 'Karl', 'Enzo', 'Marc', 'Yanis', 'Leon', 'Oscar', 'Bruno', 'Ivan'];
const WOMEN = ['Nora', 'Alice', 'Irina', 'Clara', 'Salma', 'Judith', 'Elena', 'Mona', 'Greta', 'Louise', 'Carla', 'Ines'];

/** Écart de chacun avec l'horaire type, en heures : deux voisins ne partent pas à la même minute. */
const SHIFT = 0.75;
/** Une nuit sur huit, il ne dort pas. */
const SLEEPLESS = 0.12;
/** Au-delà, son absence n'a rien d'une habitude. En dessous de deux heures, elle ne sert à personne. */
const RARE = 0.5, WORTH = 2;
/** Qui travaille la nuit dort une heure après son retour, aussi longtemps que les autres. */
const AFTER_WORK = 1;

function seedOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h | 0;
}
/** Générateur propre à un texte : même texte, mêmes tirages. Ne touche jamais `state.rng`. */
export function rngOf(text: string): Rng {
  const state = seedRng(seedOf(text));
  return createRng(() => state);
}
const weights = <K extends string>(table: Record<K, { weight: number }>) => Object.fromEntries(
  Object.entries<{ weight: number }>(table).map(([id, { weight }]) => [id, weight]),
) as Record<K, number>;
/** Poids de chaque caractère, pour un passant tiré au hasard. */
export const TEMPERS = weights(NPC.tempers);
export const JOBS = weights(NPC.jobs);

/** Nom d'avant, pour ceux qui portaient le prénom d'un autre membre du foyer. Rempli en même temps que les noms. Pour `people/twins.ts`. */
export const formerNames = new Map<string, string>();
/** Un prénom par personne sous un même toit : le second prend le suivant libre de la liste, sans nouveau tirage. Les autres gardent le leur. */
export function distinct(picked: readonly { given: string; list: readonly string[] }[]): string[] {
  const used = new Set(picked.map((p) => p.given));
  return picked.map(({ given, list }, i) => {
    if (!picked.slice(0, i).some((p) => p.given === given)) return given;
    const at = list.indexOf(given), next = list.map((_, k) => list[(at + k) % list.length]).find((n) => !used.has(n)) ?? given;
    used.add(next);
    return next;
  });
}

const cached = new Map<string, Resident[]>();

/** Habitants d'une maison, ou commerçants d'une boutique : toujours les mêmes. Pure. */
export function residentsOf(homeId: string): Resident[] {
  let list = cached.get(homeId);
  if (!list) {
    const home = homeById(getMap(), homeId);
    if (!home) return [];
    const tower = towerById(getMap(), home.towerId);
    // Chambre d'hôtel ou boutique d'un lieu : personne n'y habite. Ses employés viennent de `venue/`.
    if (tower?.venue) return [];
    cached.set(homeId, (list = build(home, tower ? familiesOf(tower).get(homeId) : undefined)));
  }
  return list;
}

const families = new Map<string, ReadonlyMap<string, string>>();
/** Nom de chaque logement d'un immeuble, fermés compris, étage par étage : jamais deux fois le même tant que la liste suffit. Vide pour un lieu. Pure. */
export function familiesOf(tower: TowerDef): ReadonlyMap<string, string> {
  let list = families.get(tower.id);
  if (!list) {
    const out = new Map<string, string>(), used = new Set<string>();
    if (!tower.venue) for (let floor = 1; floor <= tower.floors; floor++) {
      const doors = tower.grand && floor === tower.floors ? 2 : tower.flats;
      for (const door of 'abcd'.slice(0, doors)) {
        const id = `${tower.id}/${floor}/${door}`, free = DATA.names.last.filter((n) => !used.has(n));
        const name = rngOf(`boite:${id}`).pick(free.length ? free : DATA.names.last);
        used.add(name);
        out.set(id, name);
      }
    }
    families.set(tower.id, (list = out));
  }
  return list;
}
const shut = new Map<string, Resident[]>();
/** Gens d'un logement qui reste fermé : on les croise et ils entendent, mais ils ne sont pas du recensement et rien n'est gardé d'eux. Pure. */
export function shutFolk(tower: TowerDef, homeId: string): Resident[] {
  if (tower.venue) return [];
  let list = shut.get(homeId);
  if (!list) shut.set(homeId, (list = build({ id: homeId, level: tower.level, kind: 'logement' }, familiesOf(tower).get(homeId))));
  return list;
}

function build(home: Pick<HomeDef, 'id' | 'level' | 'kind'>, name?: string): Resident[] {
  const rng = rngOf(`habitants:${home.id}`);
  const count = rng.int(...HOMES.levels[home.level].residents);
  const drawnName = rng.pick(LAST), family = name ?? drawnName;
  const models = rng.shuffle(ENEMIES.habitant.models as CharacterModelId[]);
  const drawn = Array.from({ length: count }, (_, i) => {
    const model = models[i % models.length], list = model.startsWith('passante') ? WOMEN : MEN;
    return {
      list, given: rng.pick(list), id: `${home.id}:${i}`, homeId: home.id, model,
      temper: rng.weighted(TEMPERS), job: home.kind === 'commerce' ? 'boutique' as const : rng.weighted(JOBS),
    };
  });
  const names = distinct(drawn);
  return drawn.map(({ list: _, given, ...r }, i) => {
    if (names[i] !== given) formerNames.set(r.id, `${given} ${family}`);
    return { ...r, name: `${names[i]} ${family}` };
  });
}

const within = (hour: number, from: number, to: number) => (from <= to ? hour >= from && hour < to : hour >= from || hour < to);
const wrap = (hour: number) => ((hour % 24) + 24) % 24;
/** Un appartement n'est jamais une boutique. */
const isShop = (r: Resident) => !r.homeId.includes('/') && homeById(getMap(), r.homeId)?.kind === 'commerce';

const shiftOf = (r: Resident): number => rngOf(`horaire:${r.id}`).range(-SHIFT, SHIFT);

/**
 * Absence qui commence ce jour-là, en heures depuis minuit (`to` dépasse 24 si elle finit le lendemain). null : exception du
 * jour, il reste chez lui. Pour l'emploi du temps des 400.
 */
export function awayWindow(r: Resident, day: number): { from: number; to: number } | null {
  const { away, exception } = NPC.jobs[r.job], shift = shiftOf(r);
  if (rngOf(`jour:${r.id}:${day}`).chance(exception)) return null;
  const from = wrap(away[0] + shift), to = wrap(away[1] + shift);
  return { from, to: from > to ? to + 24 : to };
}
/** Sommeil qui commence ce jour-là, mêmes heures que `awayWindow`. null : nuit blanche. */
export function sleepWindow(r: Resident, day: number): { from: number; to: number } | null {
  const [bed, up] = NPC.sleep;
  if (rngOf(`nuit:${r.id}:${day}`).chance(SLEEPLESS)) return null;
  const from = wrap((r.job === 'nuit' ? NPC.jobs.nuit.away[1] + AFTER_WORK : bed) + shiftOf(r));
  return { from, to: from + wrap(up - bed) };
}

/** Parti travailler à cette heure. L'exception du jour se compte depuis le jour où l'absence commence. */
function isAway(r: Resident, now: number): boolean {
  const { day, hour } = clockOf(now), { away, exception } = NPC.jobs[r.job];
  const shift = shiftOf(r);
  const from = wrap(away[0] + shift), to = wrap(away[1] + shift);
  if (!within(hour, from, to)) return false;
  const start = from > to && hour < to ? day - 1 : day;
  return !rngOf(`jour:${r.id}:${start}`).chance(exception);
}

export function isAtHome(r: Resident, now: number): boolean {
  // Une boutique vit à l'envers d'un logement : le commerçant y est quand il travaille.
  return isShop(r) === isAway(r, now);
}
/** Chez eux à cet instant, selon leur travail et les exceptions du jour. Pure. */
export function residentsAtHome(homeId: string, now: number): Resident[] {
  return residentsOf(homeId).filter((r) => isAtHome(r, now));
}

/**
 * Heures où ces gens sont d'habitude tous partis (une boutique : fermée), en heures rondes, jamais plus que le vrai. null : il y a
 * presque toujours quelqu'un. `to` peut passer minuit. Pure, et sans les exceptions du jour.
 */
export function emptyHours(residents: readonly Resident[]): { from: number; to: number } | null {
  const out = Array.from({ length: 24 }, (_, hour) => residents.every((r) => {
    const { away, exception } = NPC.jobs[r.job], shift = shiftOf(r), from = wrap(away[0] + shift), to = wrap(away[1] + shift);
    const gone = isShop(r) ? !within(hour, from, to) && !within(hour + 0.99, from, to) : within(hour, from, to) && within(hour + 0.99, from, to);
    return gone && (isShop(r) || exception < RARE);
  }));
  let best = { from: 0, to: 0 };
  for (let from = 0; from < 24; from++) {
    let length = 0;
    while (length < 24 && out[(from + length) % 24]) length++;
    if (length > best.to - best.from) best = { from, to: from + length };
  }
  return best.to - best.from >= WORTH ? { from: best.from, to: best.to % 24 } : null;
}

/** Dort-il à cette heure ? Pure. */
export function isAsleep(r: Resident, now: number): boolean {
  if (isShop(r)) return false;
  const { day, hour } = clockOf(now), [bed, up] = NPC.sleep;
  const shift = shiftOf(r);
  const from = wrap((r.job === 'nuit' ? NPC.jobs.nuit.away[1] + AFTER_WORK : bed) + shift), to = wrap(from + wrap(up - bed));
  if (!within(hour, from, to)) return false;
  const night = from > to && hour < to ? day - 1 : day;
  return !rngOf(`nuit:${r.id}:${night}`).chance(SLEEPLESS);
}
