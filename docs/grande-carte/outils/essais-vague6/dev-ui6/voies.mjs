import { pathToFileURL } from 'node:url'; const R='/Users/baptiste/Desktop/game-solo';
const { createServer } = await import(pathToFileURL(R+'/node_modules/vite/dist/node/index.js'));
const v=await createServer({root:R,configFile:false,cacheDir:import.meta.dirname+'/vite-v',server:{middlewareMode:true,hmr:false,watch:null},logLevel:'error',optimizeDeps:{noDiscovery:true}});
const W=await v.ssrLoadModule('/src/core/world/index.ts'), Q=await v.ssrLoadModule('/src/core/query.ts'), D=await v.ssrLoadModule('/src/data/index.ts'), SI=await v.ssrLoadModule('/src/core/world/sites.ts'); const M=W.getMap();
const g=(w,p)=>Math.min(...(w.points??w.path??[]).slice(1).map((b,i)=>{const a=(w.points??w.path)[i],dx=b.x-a.x,dz=b.z-a.z,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz||1)));return Math.hypot(p.x-a.x-dx*t,p.z-a.z-dz*t);}));
console.log(Object.keys(M.ways[0]));
for(const s of [...M.sites,{id:'epicerie',streetId:M.heist.streetId,heist:1}]){ const p=s.heist?(M.shops.find(x=>x.id==='epicerie')?.door):SI.siteSpot(s), e=M.entrances.find(e=>e.buildingId===(s.buildingId??M.heist.buildingId)); console.log(s.id,JSON.stringify(p),'| data',D.STREETS[s.streetId].name,'| placeAt',Q.placeAt(M,p),'| wayAt',Q.wayAt(M,p)?.name,'| entrée',JSON.stringify(e?.pos),e&&Q.wayAt(M,e.pos)?.name,'| près',M.ways.map(w=>{let r=1;while(r<150&&!Q.wayAt({...M,ways:[w]},p,r))r+=1;return [w.name,r,JSON.stringify(w.band)];}).filter(x=>x[1]<120).sort((a,b)=>a[1]-b[1]).slice(0,4).map(x=>x.join(' ')).join(', ')); }
await v.close();
