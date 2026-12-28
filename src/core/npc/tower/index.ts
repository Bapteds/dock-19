/**
 * Vague 5. La vie d'un immeuble : qui habite derrière chaque porte, qui l'on croise au palier et dans le hall, le gardien, les voisins.
 * Un seul étage existe à la fois : ailleurs, tout se déduit de l'heure et ne coûte rien.
 *
 * `names.ts` : boîtes aux lettres, occupants. `floor.ts` : allées et venues. `guard.ts` : le gardien du hall. `neighbours.ts` : ceux qui entendent
 * à travers les murs, et les portes restées ouvertes.
 *
 * Clés de `npc.memo`, effacées quand l'immeuble se ferme : `im_etage` (étage peuplé), `im_tourA` (prochaine sortie de palier), `im_monte_<habitant>` (descendu
 * chercher son courrier, il remonte à cet instant), `im_porte_<logement>` (secondes de porte ouverte, sans bruit), `im_dit_<logement>` (déjà raconté au joueur).
 * Gardées jusqu'au bout : `im_appel_<logement>` (fin de l'appel d'un voisin), `im_voix` (numéro du prochain appel), `im_releve_<immeuble>` (gardien mort, remplacé à cet instant),
 * `im_su_<logement>` (un voisin a déjà prévenu, jusqu'à cet instant), `im_alerte_<immeuble>` (porte de la rue forcée, il l'a entendue).
 */
export { closeTower, leaveFloor, stepTower } from './floor';
export { guardDied, isGuard } from './guard';
export { mailboxes } from './names';
export { callHome } from './floor';
export { reachDoor } from './doorstep';
export { isTravelling } from './trips';
