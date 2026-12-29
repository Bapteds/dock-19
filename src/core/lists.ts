/**
 * Les listes ouvertes de la partie : quartiers, gangs, rues à prendre, commerces, coups, receleurs. Propriétaire : architecte.
 * D'abord celles de la vieille ville, dans leur ordre de toujours, puis celles des quartiers, dans l'ordre de `QUARTERS`. Ce fichier ne lit
 * que des JSON : tout le monde peut l'importer, `types.ts` compris.
 */
import districts from '../data/districts.json';
import finance from '../data/finance.json';
import gangs from '../data/gangs.json';
import { QUARTERS } from '../data/quartiers';
import shops from '../data/shops.json';
import streets from '../data/streets.json';

/**
 * Ce qui existait avant la grande ville. Un but fixé alors (« La ville est à nous », le prestige, les rues prises) ne compte que cela :
 * agrandir la ville ne le repousse pas.
 */
export const ORIGIN: { readonly districts: readonly string[]; readonly streets: readonly string[]; readonly gangs: readonly string[] } = {
  districts: ['banlieue', 'port', 'centre'],
  streets: ['rue_acacias', 'rue_moulin', 'rue_gare', 'quai_brumes', 'rue_docks', 'rue_conteneurs', 'boulevard_lumiere', 'rue_casino', 'place_marche'],
  gangs: ['frappes', 'dockers', 'famille'],
};
const wrong = (text: string): never => { throw new Error(`Quartier mal écrit : ${text}`); };
/** Les anciens d'abord : une clé du JSON qu'on oublierait de citer arrêterait tout. */
function join(what: string, old: readonly string[], data: object, more: readonly string[]): readonly string[] {
  const all = [...old, ...more], known = new Set(Object.keys(data));
  for (const id of old) if (!known.delete(id)) wrong(`${what} absent des données, ${id}`);
  if (known.size) wrong(`${what} hors liste, ${[...known].join(', ')}`);
  const twice = all.find((id, i) => all.indexOf(id) !== i);
  if (twice) wrong(`${what} en double, ${twice}`);
  return all;
}
export const DISTRICT_IDS = join('quartier', ORIGIN.districts, districts, QUARTERS.filter((q) => q.district).map((q) => q.id));
export const GANG_IDS = join('gang', ORIGIN.gangs, gangs, QUARTERS.flatMap((q) => Object.keys(q.gangs ?? {})));
export const STREET_IDS = join('rue à prendre', ORIGIN.streets, streets, QUARTERS.flatMap((q) => Object.keys(q.fronts ?? {})));
export const SHOP_IDS = join('commerce', ['epicerie', 'cantine', 'bar_marins', 'tailleur', 'horloger', 'fleuriste', 'kiosque'], shops, QUARTERS.flatMap((q) => Object.keys(q.shops ?? {})));
/** Lieux des coups signature, en plus de l'épicerie (`map.heist`). Leurs plans sont dans `world/city.ts`. */
/** Un coup qui n'a pas encore de plan n'est pas dans `map.sites` : il n'existe pour personne, sauf dans `state.sites`. */
export const SITE_IDS: readonly string[] = ['entrepot_port', 'bijouterie', 'train_fret', 'coffre_banque', 'vente_encheres'];
export const FENCE_IDS = join('receleur', ['brocanteur', 'marin', 'galeriste', 'bricoleur', 'antiquaire', 'garagiste'], finance.fences, []);

for (const q of QUARTERS) {
  const gang = q.district?.gang;
  if (gang && !GANG_IDS.includes(gang)) wrong(`${q.id}, gang inconnu ${gang}`);
  if ((q.fronts || q.shops) && !q.district) wrong(`${q.id} a des rues à prendre ou des commerces, mais pas de \`district\``);
  for (const [id, f] of Object.entries(q.fronts ?? {})) if (!q.streets.some((s) => s.id === f.street)) wrong(`${q.id}, la rue à prendre ${id} suit une rue absente, ${f.street}`);
  const ids = [...q.buildings ?? [], ...q.objects ?? []].map((b) => b.id), twice = ids.find((id, i) => ids.indexOf(id) !== i);
  if (twice) wrong(`${q.id}, ${twice} écrit deux fois`);
  for (const id of ids) if (!id.startsWith(`${q.id}_`)) wrong(`${q.id}, ${id} doit commencer par « ${q.id}_ »`);
}
