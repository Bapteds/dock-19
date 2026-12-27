/**
 * Version 7 : ce qui pèse s'écrit en abrégé. Un souvenir d'habitant et un message de téléphone deviennent des listes de valeurs, sans leurs
 * noms de champs : c'étaient neuf dixièmes d'une grosse partie. L'état en jeu ne change pas, et rien n'est arrondi : ce qu'on relit est
 * exactement ce qu'on avait. Un champ ajouté plus tard à `Memory` ou `Message` va À LA FIN de sa liste ici, jamais au milieu.
 */
import type { GameState, Memory, Message } from '../core/types';

type Row = unknown[];
/** Champs dans l'ordre d'écriture, et valeur la plus courante : à la fin d'une liste, elle ne s'écrit pas. */
const MEMORY: readonly (readonly [keyof Memory, unknown])[] = [
  ['kind', null], ['at', null], ['weight', null], ['aboutPlayer', false], ['hops', 0], ['personId', null], ['caseId', null],
];
/** `text` prend trois valeurs : clé, variante, paramètres. */
const MESSAGE: readonly (readonly [keyof Message, unknown])[] = [
  ['id', null], ['at', null], ['from', 'lui'], ['text', null], ['read', true], ['compromising', false], ['attachment', null], ['repliesUntil', null], ['incidentId', null], ['replies', 'vide'],
];

const plain = (v: unknown): unknown => (v === false ? 0 : v === true ? 1 : v);
function pack<T extends object>(fields: readonly (readonly [keyof T, unknown])[], item: T): Row | T {
  // Un champ de plus que prévu : on écrit l'objet entier plutôt que d'en perdre.
  if (Object.keys(item).length !== fields.length || fields.some(([k]) => !(k in item))) return item;
  const row: Row = fields.map(([k, common]) => {
    const v = item[k];
    if (common === 'vide') return (v as unknown[]).length ? v : null;
    return common === true ? (v ? 0 : 1) : typeof common === 'boolean' ? plain(v) : v === common ? null : v;
  });
  while (row.length && (row.at(-1) === null || (row.at(-1) === 0 && fields[row.length - 1][1] !== null))) row.pop();
  return row;
}
function unpack<T extends object>(fields: readonly (readonly [keyof T, unknown])[], row: Row | T): T {
  if (!Array.isArray(row)) return row;
  const out: Partial<Record<keyof T, unknown>> = {};
  fields.forEach(([k, common], i) => {
    const v = row[i] ?? null;
    out[k] = common === 'vide' ? v ?? [] : common === true ? !v : common === false ? !!v : v ?? common;
  });
  return out as T;
}
const each = <A, B>(list: Record<string, A>, f: (a: A) => B): Record<string, B> => Object.fromEntries(Object.entries(list).map(([k, v]) => [k, f(v)]));

/** `state` tel qu'il s'écrit. Ne le modifie pas. */
export function toCompact(state: GameState): unknown {
  return {
    ...state,
    people: { ...state.people, list: each(state.people.list, (p) => ({ ...p, memories: p.memories.map((m) => pack(MEMORY, m)) })) },
    phone: { ...state.phone, messages: each(state.phone.messages, (list) => list.map((m) => pack(MESSAGE, m))) },
  };
}
/** Le contraire, sur place. Accepte aussi une partie écrite en entier. */
export function fromCompact(state: any): any {
  for (const p of Object.values<any>(state?.people?.list ?? {})) if (Array.isArray(p?.memories)) p.memories = p.memories.map((m: Row | Memory) => unpack(MEMORY, m));
  const messages = state?.phone?.messages;
  if (messages) for (const id of Object.keys(messages)) messages[id] = messages[id].map((m: Row | Message) => unpack(MESSAGE, m));
  return state;
}
