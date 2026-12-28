# Branchement des lieux, à coller par `integrateur` en une seule fois

Écrit par `architecte`, essayé ensemble dans une copie : aucune erreur `tsc` ajoutée. Rien n'a été joué.
Attendre que `src/core/world/venue/` compile (`dev-monde`). `architecte` est d'accord pour les deux fichiers de types.

`src/core/types-v3.ts`, dans `V3Command` (retirer aussi « Pas encore dans `V3Command`… » du commentaire de `VenueCommand`) :
```ts
  | PlayerCommand | SquadCommand | RemoteCommand | HomeCommand | VenueCommand | NpcCommand | FinanceCommand | PropertyCommand | ShakedownCommand;
```
`src/core/types.ts`, `VenueCommand` après `HomeCommand` à deux endroits, l'import de `./types-v3` et l'`Exclude` d'`EconomyCommand` :
```ts
  HomeCommand, VenueCommand, NpcCommand, PlayerCommand, // import, suite inchangée
  | PlayerCommand | SquadCommand | RemoteCommand | HomeCommand | VenueCommand | NpcCommand | PropertyCommand | ShakedownCommand
```
`src/core/sim.ts`, imports :
```ts
import { applyPropertyCommand, applyShowroom, applyTenancyCommand, checkPropertyCommand, checkShowroom, checkTenancyCommand, newEstate, stepProperty } from './property';
import { applyVenueCommand, checkVenueCommand } from './world/venue';
```
`src/core/sim.ts`, dans `checkCommand`, juste avant `case 'demand':` :
```ts
    case 'use_venue':
      return outing(state) ? checkVenueCommand(state, getMap(), command) : 'mauvaise_phase';
    case 'test_drive':
    case 'take_display_car':
    case 'sell_wreck':
      return outing(state) ? checkShowroom(state, command) : 'mauvaise_phase';
```
`src/core/sim.ts`, dans `applyCommand`, juste avant `case 'demand':` :
```ts
      case 'use_venue':
        reason = applyVenueCommand(ctx, command);
        break;
      case 'test_drive':
      case 'take_display_car':
      case 'sell_wreck':
        reason = applyShowroom(ctx, command);
        break;
```
