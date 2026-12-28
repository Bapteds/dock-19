/**
 * Les quartiers de la grande ville, un fichier chacun, puis la couronne qui les entoure. Mode d'emploi : docs/grande-carte/QUARTIERS.md.
 * Dans l'ordre où ils sont construits : en ajouter à la fin, jamais au milieu. Le contrôle est fait au démarrage par `core/lists.ts`.
 * Chacun passe par `developper` (`parcelles.ts`) : ce qu'on lit ici n'a plus ni parcelles ni clôtures, seulement des bâtiments, des objets et des terrains.
 * `ancienne` : les rues de l'ancienne ville, dont les bâtiments restent dans `src/data/ville/`.
 * `reseau` : l'autoroute, les échangeurs et les rues qui passent d'un quartier à l'autre, avec la mer et la rivière.
 */
import type { QuarterData } from '../../core/types';
import ancienne from './ancienne.json';
import reseau from './reseau.json';
import lilas from './lilas.json';
import cedres from './cedres.json';
import vieille from './vieille.json';
import affaires from './affaires.json';
import terrasses from './terrasses.json';
import corniche from './corniche.json';
import zone from './zone.json';
import fonderies from './fonderies.json';
import peripherie from './peripherie.json';
import cote_ouest from './cote_ouest.json';
import campagne from './campagne.json';
import bois from './bois.json';
import cote_est from './cote_est.json';
import { developper } from './parcelles';

/** Une autre ville, pour les outils : ils la posent ici avant de charger le jeu (`tools/quartiers/essai.json`). */
const given = (globalThis as { CLAN_QUARTIERS?: QuarterData[] }).CLAN_QUARTIERS;

export const QUARTERS: QuarterData[] = (given
  ?? ([ancienne, reseau, lilas, cedres, vieille, affaires, terrasses, corniche, zone, fonderies, peripherie, cote_ouest, campagne, bois, cote_est] as unknown as QuarterData[])).map(developper);
