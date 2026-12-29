import { createServer } from '/Users/baptiste/Desktop/game-solo/node_modules/vite/dist/node/index.js';
const s=await createServer({root:'/private/tmp/claude-501/s/305275674002/scratchpad/integ6/copieE',server:{middlewareMode:true,hmr:false,watch:null},logLevel:'error',cacheDir:'/private/tmp/claude-501/s/305275674002/scratchpad/integ6/viteq'});
const D=await s.ssrLoadModule('/src/data/index.ts');
for(const k of Object.keys(D)) if(/map|city/i.test(k)) console.log(k,typeof D[k]);
globalThis.D=D; const m=D.MAP??D.map??D.cityMap; 
const f=process.argv[2]; if(m&&f) console.log(eval(f)(m)); await s.close(); process.exit(0)
