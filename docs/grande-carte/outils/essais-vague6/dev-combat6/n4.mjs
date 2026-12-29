process.on('exit',()=>{ console.log((globalThis.NOEUDS??[]).map(x=>x.join(':')).join(' ')); });
await import('./pas.mjs');
