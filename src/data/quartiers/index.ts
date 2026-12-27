/**
 * Les quartiers de la grande ville, un fichier chacun. Mode d'emploi : docs/grande-carte/ETAT-FONDATIONS.md, « Fait à la vague 2 ».
 * Dans l'ordre où ils sont construits : en ajouter à la fin, jamais au milieu. Le contrôle est fait au démarrage par `core/lists.ts`.
 */
import type { QuarterData } from '../../core/types';
import essai from './essai.json';
import reseau from './reseau.json';

export const QUARTERS = [essai, reseau] as unknown as QuarterData[];
