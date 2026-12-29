import { createServer } from 'vite'; import { writeFileSync } from 'node:fs';
const ROOT=process.argv[2]; const vite=await createServer({root:ROOT,configFile:false,cacheDir:`${process.argv[3]}.vite`,server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom',logLevel:'error',optimizeDeps:{noDiscovery:true}});
const w=await vite.ssrLoadModule('/src/core/world/index.ts'),m=w.getMap();
const P=(b)=>[b.rect.cx,b.rect.cz,b.rect.w,b.rect.d];
writeFileSync(process.argv[3],JSON.stringify({b:Object.fromEntries(m.buildings.map(b=>[b.id,P(b)])),o:Object.fromEntries(m.objects.map(b=>[b.id,P(b)])),h:Object.fromEntries(m.homes.map(h=>[h.id,[h.interior.cx,h.interior.cz]])),t:m.towers.map(t=>t.id),l:m.lanes?.length??0,s:Object.keys(w.newPlaces().streets).length,shops:m.shops.map(s=>s.id),estate:m.properties?.map(p=>p.id)}));
await vite.close();process.exit(0)
