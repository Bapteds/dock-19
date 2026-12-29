// node comparer.mjs <passages> <pas> <bundles...> : mêmes graines, processus neufs alternés, meilleur temps de chaque pas.
import { execFile } from 'node:child_process'; import { promisify } from 'node:util'; const run=promisify(execFile), W=new URL('.',import.meta.url).pathname;
const [,,P,N,...noms]=process.argv, sc=[['sauts',1],['sauts',2],['marche',1]], best={}, hs={};
for(let p=0;p<+P;p++) for(const n of noms) await Promise.all(sc.map(async([s,g])=>{ const o=JSON.parse((await run('node',[W+'jeu.mjs',n,s,g,N],{maxBuffer:1e8})).stdout), k=`${s}-${g} ${n}`; best[k]=best[k]?.map((x,i)=>Math.min(x,o.t[i]))??o.t; (hs[k]??=new Set()).add(o.h); }));
const q=(l,n)=>{const s=[...l].sort((a,b)=>a-b);return `${n} : médiane ${s[s.length>>1].toFixed(2)} 99% ${s[Math.floor(s.length*.99)].toFixed(2)} pire ${s.at(-1).toFixed(1)} | au-dessus de 8 ms ${l.filter(x=>x>8).length} | `+l.map((d,i)=>[d,i]).sort((a,b)=>b[0]-a[0]).slice(0,6).map(([d,i])=>`#${i} ${d.toFixed(1)}`).join(' ');};
for(const [s,g] of sc) for(const n of noms){const k=`${s}-${g} ${n}`; console.log(q(best[k],k),[...hs[k]].join());} for(const n of noms) console.log(q(sc.flatMap(([s,g])=>best[`${s}-${g} ${n}`]),'TOUT '+n));
