import { execSync } from 'node:child_process'; import { rolldown } from 'rolldown'; import { pathToFileURL } from 'node:url';
const R='/Users/baptiste/Desktop/game-solo/', out=[];
for (const old of [true,false]) {
  const b=await rolldown({input:'virtual:x',platform:'node',cwd:R,logLevel:'silent',plugins:[{name:'x',resolveId:(i)=>i==='virtual:x'?i:null,load(id){ if(id==='virtual:x')return{code:`export {CITY} from "${R}src/core/world/city.ts"; export {layoutOf} from "${R}src/core/world/home/interior.ts";`,moduleType:'ts'}; if(old&&id.endsWith('/world/home/interior.ts'))return{code:execSync('git show HEAD:src/core/world/home/interior.ts',{cwd:R}).toString(),moduleType:'ts'}; return null;}}]});
  const f=`${process.argv[2]}/plans-${old}.mjs`; await b.write({file:f,format:'esm',codeSplitting:false}); const m=await import(pathToFileURL(f)); out.push(JSON.stringify(m.CITY.homes.map((h)=>m.layoutOf(h))));
}
console.log(out[0]===out[1]?'plans des maisons inchangés':'PLANS CHANGES', out[0].length);
