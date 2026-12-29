import { createRequire } from 'node:module'; import { writeFileSync } from 'node:fs';
const { chromium } = createRequire('/Users/baptiste/Desktop/game-solo/package.json')('playwright-core');
const n=x=>+x.toFixed(1), P=(r,a)=>[n(12+r*Math.sin(a*Math.PI/180)),n(12-r*Math.cos(a*Math.PI/180))].join(' ');
const gear=(k,R,r,to,ti,h)=>'M'+Array.from({length:k},(_,i)=>{const a=i*360/k; return [P(r,a-ti),P(R,a-to),P(R,a+to),P(r,a+ti)].join('L');}).join('L')+`zM12 ${12-h}a${h} ${h} 0 1 1 0 ${2*h}a${h} ${h} 0 1 1 0-${2*h}z`;
const ring=(cx,cross,g,r)=>{ const a=[cross+g,cross-g].map(t=>[n(cx+r*Math.sin(t*Math.PI/180)),n(12-r*Math.cos(t*Math.PI/180))].join(' ')); return `M${a[0]}A${r} ${r} 0 1 1 ${a[1]}`; };
const rings=(r,d,g)=>{ const t=Math.acos(d/r)*180/Math.PI; return ring(12-d,90+t,g,r)+ring(12+d,270+t,g,r); };
const L={"crochet": "M10 2v4M7 6h6v3M13 9c5 2 6 6 4 9.500-2.500 4-9 4-11 0-.8-1.600-1-3-.8-4.500L8 16", "engrenage": "M9.9 5.5L9.9 2L14.1 2L14.1 5.5L16.6 6.9L19.6 5.2L21.7 8.8L18.7 10.6L18.7 13.4L21.7 15.2L19.6 18.8L16.6 17.1L14.1 18.5L14.1 22L9.9 22L9.9 18.5L7.4 17.1L4.4 18.8L2.3 15.2L5.3 13.4L5.3 10.6L2.3 8.8L4.4 5.2L7.4 6.9zM12 9.4a2.6 2.6 0 1 1 0 5.2a2.6 2.6 0 1 1 0-5.2z", "losange": "M7 4h10l5 6-10 11L2 10zM2 10h20", "anneau": "M10.1 17.5A6 6 0 1 1 13.3 14.4M13.9 6.5A6 6 0 1 1 10.7 9.6"};
writeFileSync('traces.json',JSON.stringify(L,null,1));
const svg=(d,s)=>`<svg width="${s}" height="${s}" viewBox="0 0 24 24"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="square" stroke-linejoin="miter"/></svg>`;
const b=await chromium.launch({channel:'chrome',headless:true}), p=await b.newPage({viewport:{width:1100,height:330},deviceScaleFactor:1});
await p.setContent(`<body style="background:#0b0b0e;color:#9b6c2c;font:12px sans-serif;margin:12px"><table>${[12,16,24,64].map(s=>`<tr>${Object.values(L).map(d=>`<td style="padding:8px 17px;color:${s<20?'#c9a05a':'#ddd'}">${svg(d,s)}</td>`).join('')}</tr>`).join('')}<tr>${Object.keys(L).map(k=>`<td style="padding:4px 17px">${k}</td>`).join('')}</tr></table>`);
await p.screenshot({path:'embleme.png'}); 
// agrandi x5 de la ligne de 12 px
const buf=(await p.screenshot({clip:{x:0,y:0,width:350,height:75}})).toString('base64'); await p.setContent(`<body style="margin:0;background:#000"><img src="data:image/png;base64,${buf}" style="width:2800px;image-rendering:pixelated">`); await p.setViewportSize({width:2800,height:560}); await p.screenshot({path:'embleme12.png'}); await b.close();
