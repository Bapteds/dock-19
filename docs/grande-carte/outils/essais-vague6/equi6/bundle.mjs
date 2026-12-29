import { copyFileSync } from 'node:fs';
import { charge } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const src=(p)=>JSON.stringify(`/Users/baptiste/Desktop/game-solo/src/core/${p}`);
const {file}=await charge({plus:`export * as JEU from ${src('sim.ts')};export * as TYPES from ${src('types.ts')};export * as Q from ${src('query.ts')};export * as NAPPE from ${src('world/sheet.ts')};export * as LIEU from ${src('world/geometry.ts')};export * as REMISE from ${src('world/settle.ts')};export {VENUES,HOMES,NPC,STREETS,GANGS,ENEMIES,AI} from ${src('../data/index.ts')};`});
copyFileSync(file,'/private/tmp/claude-501/s/305275674002/scratchpad/equi6/jeu.mjs');console.log('ok',file);
