import { createRequire } from 'node:module'; import { writeFileSync } from 'node:fs';
const { chromium } = createRequire('/Users/baptiste/Desktop/game-solo/package.json')('playwright-core');
const n=x=>+x.toFixed(1), P=(r,a)=>[n(12+r*Math.sin(a*Math.PI/180)),n(12-r*Math.cos(a*Math.PI/180))].join(' ');
const gear=(k,R,r,to,ti,h)=>'M'+Array.from({length:k},(_,i)=>{const a=i*360/k; return [P(r,a-ti),P(R,a-to),P(R,a+to),P(r,a+ti)].join('L');}).join('L')+`zM12 ${12-h}a${h} ${h} 0 1 1 0 ${2*h}a${h} ${h} 0 1 1 0-${2*h}z`;
const ring=(cx,cross,g,r)=>{ const a=[cross+g,cross-g].map(t=>[n(cx+r*Math.sin(t*Math.PI/180)),n(12-r*Math.cos(t*Math.PI/180))].join(' ')); return `M${a[0]}A${r} ${r} 0 1 1 ${a[1]}`; };
const rings=(r,d,g)=>{ const t=Math.acos(d/r)*180/Math.PI; return ring(12-d,90+t,g,r)+ring(12+d,270+t,g,r); };
const L={ crochet:'M10 2v4M7 6h6v3M13 9c5 2 6 6 4 9.500-2.500 4-9 4-11 0-.8-1.600-1-3-.8-4.500L8 16',
 g8:gear(8,10.2,7,8,13,2.6), g6:gear(6,10.2,6.8,12,18,2.6), g6b:gear(6,10.4,7,11,17,2.2),
 l1:'M12 2l8 10-8 10L4 12zM4 12h16', l2:'M7.500 3.500h9L22 10 12 21 2 10zM2 10h20M8.500 10L12 20l3.500-10', l3:'M7 4h10l5 6-10 11L2 10zM2 10h20', l4:'M12 2l8.500 8L12 22 3.500 10zM3.500 10h17M12 2v8',
 a1:rings(5.4,3.6,20), a2:rings(5.8,4,24), a3:rings(6,3.8,28) };
writeFileSync('traces.json',JSON.stringify(L,null,1));
const svg=(d,s)=>`<svg width="${s}" height="${s}" viewBox="0 0 24 24"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="square" stroke-linejoin="miter"/></svg>`;
const b=await chromium.launch({channel:'chrome',headless:true}), p=await b.newPage({viewport:{width:1100,height:330},deviceScaleFactor:1});
await p.setContent(`<body style="background:#0b0b0e;color:#9b6c2c;font:12px sans-serif;margin:12px"><table>${[12,16,24,64].map(s=>`<tr>${Object.values(L).map(d=>`<td style="padding:8px 17px;color:${s<20?'#c9a05a':'#ddd'}">${svg(d,s)}</td>`).join('')}</tr>`).join('')}<tr>${Object.keys(L).map(k=>`<td style="padding:4px 17px">${k}</td>`).join('')}</tr></table>`);
await p.screenshot({path:'embleme.png'}); 
// agrandi x5 de la ligne de 12 px
const buf=(await p.screenshot({clip:{x:0,y:0,width:1100,height:80}})).toString('base64'); await p.setContent(`<body style="margin:0;background:#000"><img src="data:image/png;base64,${buf}" style="width:3300px;image-rendering:pixelated">`); await p.setViewportSize({width:3000,height:240}); await p.screenshot({path:'embleme12.png'}); await b.close();
