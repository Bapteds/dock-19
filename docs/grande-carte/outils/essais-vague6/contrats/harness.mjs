// Charge une copie de src par Vite, comme check-save. `patch` : remplacements sur la copie seulement.
import { cpSync, mkdtempSync, realpathSync, rmSync, symlinkSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const P='/Users/baptiste/Desktop/game-solo';
export async function load(patch=[]) {
  const C=realpathSync(mkdtempSync('/private/tmp/claude-501/s/305275674002/scratchpad/contrats/copie-'));
  cpSync(`${P}/src`,`${C}/src`,{recursive:true}); for(const f of ['package.json','tsconfig.json','tsconfig.core.json','vite.config.ts'])cpSync(`${P}/${f}`,`${C}/${f}`); symlinkSync(`${P}/node_modules`,`${C}/node_modules`);
  for(const [f,a,b] of patch){const t=readFileSync(`${C}/${f}`,'utf8'); if(!t.includes(a))throw new Error('patch '+f+' : '+a); writeFileSync(`${C}/${f}`,t.replace(a,()=>b));}
  process.chdir(C);
  const {createServer}=await import(pathToFileURL(createRequire(`${P}/package.json`).resolve('vite')).href.replace('index.cjs','dist/node/index.js'));
  const v=await createServer({root:C,cacheDir:`${C}/.vite`,server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom',logLevel:'error',optimizeDeps:{noDiscovery:true}});
  await v.watcher.close();
  return {L:(p)=>v.ssrLoadModule(p), close:async()=>{await v.close(); process.chdir(P); rmSync(C,{recursive:true,force:true});}};
}
