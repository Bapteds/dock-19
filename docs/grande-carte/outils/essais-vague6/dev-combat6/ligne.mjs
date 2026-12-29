// node ligne.mjs <fonction> <graine> <pas> : répète la fonction pendant ce pas et donne le temps par ligne.
import fs from 'node:fs'; import {spawnSync} from 'node:child_process';
const [,,f,g,at,n='apres']=process.argv; let s=fs.readFileSync(`m-${n}.mjs`,'utf8'); const e=f.replace('$','\\$');
s=s.replace(new RegExp(`^function ${e}\\(`,'m'),()=>`function ${f}(...a){if(globalThis.HOT){globalThis.HOT=0;const p=${JSON.stringify(f)};globalThis.SE.post('Profiler.start');const c=process.threadCpuUsage();for(let k=0;k<150;k++)${f}__(...a);const d=process.threadCpuUsage(c);console.log(p,((d.user+d.system)/150000).toFixed(2)+' ms par appel');}return ${f}__(...a)}\nfunction ${f}__(`);
fs.writeFileSync('m-ligne.mjs',s);
let j=fs.readFileSync('jeu-t.mjs','utf8').replace(/IDX=new Set\(\[.*?\]\)/,'IDX=new Set()').replace('const c0=',`globalThis.HOT=i===${at};const c0=`);
j=j.replace("let se,debut=[];",`const {Session}=await import('node:inspector');const SE=globalThis.SE=new Session();SE.connect();SE.post('Profiler.enable');SE.post('Profiler.setSamplingInterval',{interval:200});let se,debut=[];`);
j=j.replace('console.log(JSON.stringify(R));',`SE.post('Profiler.stop',(er,{profile:p})=>{const L=new Map(),src=fs.readFileSync('m-ligne.mjs','utf8').split('\\n');let t=0;for(const n of p.nodes)for(const q of n.positionTicks??[]){if(!n.callFrame.url.includes('m-ligne'))continue;const k=n.callFrame.functionName+' '+q.line+' '+(src[q.line-1]??'').trim().slice(0,110);L.set(k,(L.get(k)??0)+q.ticks);t+=q.ticks;}for(const [k,v] of [...L].sort((a,b)=>b[1]-a[1]).slice(0,32))console.log((100*v/t).toFixed(1),k);});`);
fs.writeFileSync('jeu-l.mjs',"import fs from 'node:fs';"+j);
const r=spawnSync('node',['jeu-l.mjs','ligne','tirs',g,String(+at+1)],{encoding:'utf8',maxBuffer:1e8}); console.log(r.stdout,r.stderr.slice(0,1500));
