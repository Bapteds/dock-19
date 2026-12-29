// node ordre2.mjs <avec|sans> <tours> : charge traffic/index en premier, comme check-save ; `sans` retire les nouveaux imports de finance.ts.
import { createServer } from '/Users/baptiste/Desktop/game-solo/node_modules/vite/dist/node/index.js'; import { readFileSync } from 'node:fs';
const [,,k,n]=process.argv; let bad=0; const msgs=new Set();
const plug={name:'x',enforce:'pre',load(id){ if(k==='sans'&&id.endsWith('core/economy/finance.ts')) return readFileSync(id,'utf8').replace("import { clerkAt } from '../npc';","const clerkAt: any = null;").replace("import { counterNear, isVenueOpen, venueState } from '../world/venue';","const counterNear: any = null, isVenueOpen: any = null, venueState: any = null;"); }};
for(let r=0;r<+n;r++) for (const p of ['traffic/index']) { const v=await createServer({root:'/Users/baptiste/Desktop/game-solo',configFile:false,plugins:[plug],cacheDir:`/private/tmp/claude-501/s/305275674002/scratchpad/dev-economie5/vc-${k}${process.pid}`,appType:'custom',logLevel:'silent',optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,hmr:false,ws:false,watch:null}});
 try { await v.ssrLoadModule(`/src/core/${p}.ts`); } catch(e){ bad++; msgs.add(p+' '+e.message.split('\n')[0]); } await v.close(); }
console.log(k,'échecs',bad,'sur',+n,[...msgs]); process.exit();
