/**
 * Mini-carte et grande carte. Propriétaire : dev-carte. Le reste de `src/ui` n'importe que ce fichier, jamais un autre de ce dossier.
 * On ne montre que ce que l'équipe voit ou sait. Toute position passe par `toMap` et `fromMap` de `src/core/nav`.
 * `base` : couleurs et fond gardé. `marks` : symboles. `blips` : repères. `draw` : rues, noms, trajet. `plan` : intérieur d'un bâtiment.
 * `facts` : fiches et recherche. `act` : destinations et envois. `land` : eau, parcs, contours. `loop` : une image. `mini`, `big` : écrans.
 */
import './map.css';

export { sendThere } from './act';
export { NOTICE } from './base';
export { BigMap, MapOptions, frameMaps, mapKey, mapKeyUp, mapOpening, setMap } from './big';
export { goalOf, placeWorth } from './facts';
export { cost, refresh, rewarm } from './loop';
export { DistrictBanner, MiniMap, currentDistrict, discovered, meters, watchDistrict } from './mini';
