import fs from 'node:fs';
for(const d of process.argv.slice(2)){const r=JSON.parse(fs.readFileSync(d+'/resume.json'));console.log('#',d,'jour',r.jour.toFixed(2));
console.log(Object.entries(r.act).filter(([k])=>!k.startsWith('cmd/')).map(([k,v])=>k+' '+v).join(' | '));
console.log('PART',Object.entries(r.part).map(([k,c])=>`${k}: ${c.n}x ${Math.round(c.s)}s ${Math.round(c.gain)}+${Math.round(c.objets)}$ = ${c.s?Math.round((c.gain+c.objets)/c.s*60):0}/min${c.passif?' passif '+Math.round(c.passif):''}`).join('\n     '));
console.log('REFUS',Object.entries(r.refus).sort((a,b)=>b[1]-a[1]).slice(0,25).map(([k,v])=>k+' '+v).join(' | '));
console.log('ANOM',r.anom.map(a=>a.key+' x'+a.n).join('\n     ')); console.log('PERTES',JSON.stringify(r.pertes).slice(0,1200));
const J=fs.readFileSync(d+'/jours.jsonl','utf8').trim().split('\n').map(JSON.parse);for(const j of J)console.log(j.jour,'propre',j.propre,'sale',j.sale,'poche',j.poche,'h',j.hommes,'rues',j.rues,'biens',j.biens,j.busi,'ko',j.ko,'pas',j.ville.moy,j.ville.p99,j.ville.max,'heap',j.heapMo);}
