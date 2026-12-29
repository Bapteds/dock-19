// Chaque module d'entrée, chargé seul par vite comme les contrôles : l'ordre des imports croisés tient-il ?
import { createServer } from '/Users/baptiste/Desktop/game-solo/node_modules/vite/dist/node/index.js';
let bad=0; for (let r=0;r<+process.argv[2];r++) for (const p of ['sim','world/index','npc/index','economy/index','economy/finance','property/index','world/venue/index','npc/people/index']) {
 const v=await createServer({root:'/Users/baptiste/Desktop/game-solo',configFile:false,cacheDir:'/private/tmp/claude-501/s/305275674002/scratchpad/dev-economie5/vc',appType:'custom',logLevel:'silent',optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,hmr:false,ws:false,watch:null}});
 try { await v.ssrLoadModule(`/src/core/${p}.ts`); } catch(e){ bad++; console.log(r,p,e.message.split('\n')[0]); } await v.close(); }
console.log('échecs',bad); process.exit();
