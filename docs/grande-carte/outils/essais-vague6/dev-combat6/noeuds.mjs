process.on('exit',()=>{ const l=(globalThis.NOEUDS??[]).map(x=>x[1]).sort((a,b)=>b-a); console.log('recherches',l.length,'plus longues',l.slice(0,60).join(' ')); });
await import('./pas.mjs');
