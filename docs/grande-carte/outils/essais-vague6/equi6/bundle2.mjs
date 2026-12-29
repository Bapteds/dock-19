import { copyFileSync } from 'node:fs';
import { charge } from '/private/tmp/claude-501/s/305275674002/scratchpad/equi6/copie/tools/check-ville.mjs';
const src=(p)=>JSON.stringify(`/private/tmp/claude-501/s/305275674002/scratchpad/equi6/copie/src/core/${p}`);
const {file}=await charge({plus:`export * as JEU from ${src('sim.ts')};export * as TYPES from ${src('types.ts')};export * as Q from ${src('query.ts')};export * as NAPPE from ${src('world/sheet.ts')};export {findCover} from ${src('world/index.ts')};export * as LIEU from ${src('world/geometry.ts')};export * as REMISE from ${src('world/settle.ts')};export {VENUES,HOMES,NPC,STREETS,GANGS,ENEMIES,AI} from ${src('../data/index.ts')};`});
copyFileSync(file,'/private/tmp/claude-501/s/305275674002/scratchpad/equi6/jeu2.mjs');console.log('ok',file);
