// node batir.mjs <nom> [dossier crowd de remplacement] : assemble le coeur du jeu.
import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url'; import { existsSync } from 'node:fs'; import { basename } from 'node:path';
const R='/Users/baptiste/Desktop/game-solo/', W=new URL('.',import.meta.url).pathname; const req=createRequire(R+'package.json'); const { rolldown } = await import(pathToFileURL(req.resolve('rolldown')));
const [,,nom,alt]=process.argv;
const { readFileSync } = await import('node:fs');
const b=await rolldown({input:'virtual:x',platform:'node',cwd:R,logLevel:'silent',plugins:[{name:'x',resolveId:(i)=>i==='virtual:x'?i:null,load(id){
  if(id==='virtual:x') return {code:`export * as W from "${R}src/core/world/index.ts"; export * as JEU from "${R}src/core/sim.ts"; export * as TYPES from "${R}src/core/types.ts"; export * as NET from "${R}src/core/crowd/net.ts";`,moduleType:'ts'};
  if(alt&&id.startsWith(R+'src/core/crowd/')) return {code:readFileSync(W+alt+'/'+basename(id),'utf8'),moduleType:'ts'};
  return null;}}]});
await b.write({file:`${W}m-${nom}.mjs`,format:'esm',codeSplitting:false});
