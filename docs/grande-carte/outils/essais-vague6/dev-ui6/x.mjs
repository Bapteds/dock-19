const tied=t=>t.includes(' ')?t.replace(/ (?=[:;!?%$»])/g,'·').replace(/« /g,'«·'):t; const h=x=>x.replace(/(^|>)([^<]+)/g,(_,e,t)=>e+tied(t));
console.log(tied('Marcel tient : mets-le ! « Sac et tenue » 5 % 12 $ ?'),h('<b style="a : b">x : y</b> : z <i>« </i>'));
