import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url';
const W=new URL('.',import.meta.url).pathname, nom=process.argv[2], R=`${W}${nom}/`; const req=createRequire('/Users/baptiste/Desktop/game-solo/package.json'); const { rolldown } = await import(pathToFileURL(req.resolve('rolldown')));
const b=await rolldown({input:'virtual:x',platform:'node',cwd:R,logLevel:'silent',plugins:[{name:'x',resolveId:(i)=>i==='virtual:x'?i:null,load(id){ if(id==='virtual:x') return {code:`export * as W from "${R}src/core/world/index.ts"; export * as JEU from "${R}src/core/sim.ts"; export * as TYPES from "${R}src/core/types.ts";`,moduleType:'ts'}; return null;}}]});
await b.write({file:`${W}m-${nom}.mjs`,format:'esm',codeSplitting:false});
