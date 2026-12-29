import { createServer } from '/Users/baptiste/Desktop/game-solo/node_modules/vite/dist/node/index.js';
const s=await createServer({root:'/private/tmp/claude-501/s/305275674002/scratchpad/integ6/copieE',server:{middlewareMode:true,hmr:false,watch:null},logLevel:'error',cacheDir:'/private/tmp/claude-501/s/305275674002/scratchpad/integ6/viteq'});
const g=await s.ssrLoadModule('/src/core/city/index.ts').catch(()=>({})); const a=await s.ssrLoadModule('/src/app/game.ts').catch(e=>({e:String(e).slice(0,200)}));
console.log(Object.keys(g).join(' ').slice(0,1500),Object.keys(a), a.e); await s.close(); process.exit(0)
