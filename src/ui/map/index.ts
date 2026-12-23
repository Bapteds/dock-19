/**
 * Mini-carte et grande carte. Propriétaire : dev-carte. Le reste de `src/ui` n'importe que ce fichier, jamais un autre de ce dossier.
 * On ne montre que ce que l'équipe voit ou sait. `base` : fond. `blips` : repères. `draw` : dessin. `canvas` : souris. `mini`, `big` : écrans.
 *
 * Aujourd'hui, à l'identique de la V3 : nord en haut, conversion `(pos - vue) × échelle` dans `draw.ts` et `canvas.tsx`. À remplacer en
 * vague 2 par `toMap` et `fromMap` de `src/core/nav`, la seule conversion permise.
 */
export { NOTICE } from './base';
export { BigMap } from './big';
export { sendThere } from './canvas';
export { MiniMap, currentDistrict } from './mini';
