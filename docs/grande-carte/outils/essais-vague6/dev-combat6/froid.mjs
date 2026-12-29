import fs from 'node:fs'; import {execFile} from 'node:child_process'; import {promisify} from 'node:util'; const run=promisify(execFile);
let s=fs.readFileSync('m-apres.mjs','utf8');
const rep=(f,pure)=>{const e=f.replace('$','\\$'); s=s.replace(new RegExp(`^function ${e}\\(`,'m'),()=>`function ${f}(...a){const T=[];let r;for(let k=0;k<${pure?4:1};k++){const c=process.threadCpuUsage();globalThis.N={pop:0,solid:0};r=${f}__(...a);const d=process.threadCpuUsage(c);T.push(((d.user+d.system)/1000).toFixed(2)+'/'+N.pop+'/'+N.solid);}if(globalThis.LOG)LOG.push('${f} '+T.join(' '));return r}\nfunction ${f}__(`);};
rep('streetPath',1);rep('manoeuvre',1);rep('laneTrip',0);rep('lookAhead',0);
s=s.replace(/^function pop(\$\d)?\(\) \{/m,m=>m+'if(globalThis.N)N.pop++;').replace(/^function solid\$1\(ctx, cx, cz\) \{/m,m=>m+'if(globalThis.N)N.solid++;');
fs.writeFileSync('m-froid.mjs',s);
let j=fs.readFileSync('jeu-t.mjs','utf8').replace(/IDX=new Set\(\[.*?\]\)/,'IDX=new Set()').replace('const c0=','globalThis.LOG=[];const c0=').replace("tirs+=ev","if(LOG.length&&(LOG.some(l=>+l.split(' ')[1].split('/')[0]>1)))console.log('#'+i,LOG.join(' | '));tirs+=ev"); fs.writeFileSync('jeu-f.mjs',j);
for(const g of [1,3]) console.log((await run('node',['jeu-f.mjs','froid','tirs',String(g),'1500'],{maxBuffer:1e8})).stdout);
