import { createServer } from '/Users/baptiste/Desktop/game-solo/node_modules/vite/dist/node/index.js';
const I='/private/tmp/claude-501/s/305275674002/scratchpad/integ6';
const s=await createServer({root:I+'/copieE',server:{middlewareMode:true,hmr:false,watch:null},logLevel:'error',cacheDir:I+'/viteq'});
const W=await s.ssrLoadModule('/src/core/world/index.ts'); const D=await s.ssrLoadModule('/src/data/index.ts');
const F=Object.keys(W).filter(k=>/map|gener|build/i.test(k)); console.log(F.join(' '));
const g=W.getMap; const m=g(); const re=new RegExp(process.argv[2]);
console.log(m.hideout);
const pos=(o)=>{const r=o.rect;if(r)return [r.cx+r.w/2,r.cz+r.d/2].map(Math.round);const f=o.pos??o.at??o.center??o.cell??o;return f.cx!==undefined?[f.cx,f.cz]:[Math.round(f.x),Math.round(f.z)]};
for(const l of [m.objects,m.buildings]) for(const o of l??[]) if(re.test(o.asset)||re.test(o.id)) console.log(o.id,o.asset,JSON.stringify(pos(o)),o.rot??o.angle);

await s.close(); process.exit(0)
