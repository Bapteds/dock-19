import { writeFileSync } from 'node:fs';
const V=await import('./jeu2.mjs'),map=V.MONDE.getMap(),Q=V.Q,neuf=V.JEU.createNewGame(1),jeu=V.JEU.createSim(neuf),W='/private/tmp/claude-501/s/305275674002/scratchpad/equi6/';
jeu.dispatch({type:'enter_city',streetId:map.hideout.streetId,followerIds:[]});jeu.update(.05);
const P=(p)=>({x:p[0],z:p[1]}),ok=(p)=>V.LIEU.isWalkable(neuf,map,Q.toCell(P(p)))&&V.REMISE.isReached(map,P(p)),gr=(p)=>Q.groundAt(map,p[0],p[1]),los=(a,b)=>V.LIEU.lineOfSight(neuf,map,P(a),P(b)),d=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
const F={
 cedres_prise_ifs:{street:'cedres_ifs',c:[-61.4,-540],auto:1},
 cedres_prise_avenue:{street:'cedres_avenue_4',c:[-159.1,-496.8],auto:1},
 cedres_prise_manoir:{street:'cedres_manoir_1',c:[-275.1,-524.8],auto:1},
 affaires_prise_notaires:{street:'affaires_notaires',c:[319.4,-509.6]},
 affaires_prise_change:{street:'affaires_change_1',c:[276.1,-553.8]},
 affaires_prise_tresor:{street:'affaires_tresor_1',c:[337.3,-402.1]},
 vieille_prise_tisserands:{street:'vieille_tisserands',c:[163.5,-414.5]},
 vieille_prise_chapelle:{street:'vieille_chapelle',c:[49.7,-531.2]},
 vieille_prise_poterne:{street:'vieille_poterne',c:[31.9,-458.4]}};
const rues=map.laid.streets,axes=(s)=>{const l=s.line??s.points??Object.values(s).find(v=>Array.isArray(v)&&v[0]?.x!==undefined);return l.map(p=>[p.x??p[0],p.z??p[1]]);};
const out={};
const seg=(l)=>l.flatMap((p,i)=>{if(!i)return[p];const a=l[i-1],n=Math.max(1,Math.round(d(a,p)/3));return Array.from({length:n},(_,j)=>[a[0]+(p[0]-a[0])*(j+1)/n,a[1]+(p[1]-a[1])*(j+1)/n]);}),pts=rues.flatMap(r=>seg(axes(r)));
for(const f of Object.values(F)){const m=[Math.round(f.c[0]-8)+8,Math.round(f.c[1]-9)+9],V2=pts.filter(p=>{const t=d(p,m);const s2={x:Math.round(p[0]-2)+2,z:Math.round(p[1]-3)+3};return t>61&&t<74&&ok([s2.x,s2.z])&&gr([s2.x,s2.z])==='route'&&!los(m,[s2.x,s2.z]);});
 V2.sort((a,b)=>Math.hypot(...a)-Math.hypot(...b));f.spawn=V2[0].map(x=>+x.toFixed(1));
 if(f.auto){const g=pts.filter(p=>{const t=d(p,m);return t>50&&t<75;}).sort((a,b)=>d(b,f.spawn)-d(a,f.spawn));f.voiture=[g[0],g.find(p=>d(p,g[0])>25)??g[0]];}}

for(const [k,f] of Object.entries(F)){const C=f.c,[X,Z]=C,z={cx:Math.round(X-8),cz:Math.round(Z-9),w:16,d:18},mid=[z.cx+8,z.cz+9];neuf.mission.area={cx:Math.round(X)-90,cz:Math.round(Z)-90,w:180,d:180};
 const line=axes(rues.find(s=>s.id===f.street)),s=[];
 for(let i=1;i<line.length;i++){const L=d(line[i-1],line[i]);for(let t=0;t<L;t+=1)s.push([line[i-1][0]+(line[i][0]-line[i-1][0])*t/L,line[i-1][1]+(line[i][1]-line[i-1][1])*t/L,(line[i][0]-line[i-1][0])/L,(line[i][1]-line[i-1][1])/L]);}
 if(d(s.at(-1),f.spawn)<d(s[0],f.spawn)){s.reverse();for(const p of s){p[2]*=-1;p[3]*=-1;}}
 const m0=s.reduce((b,p,i)=>d(p,C)<d(s[b],C)?i:b,0);
 const side=(i,e)=>{for(const j of [0,1,-1,2,-2,3,-3,5,-5]){const p=s[i+j];if(!p)continue;for(const w of [4.6,5,5.5,6,6.6,7.2,7.8,8.5,9.2]){const q=[Math.floor(p[0]-p[3]*w*e)+.5,Math.floor(p[1]+p[2]*w*e)+.5];if(ok(q)&&gr(q)!=='route')return q;}}return null;};
 const uniq=(l)=>l.filter((p,i)=>p&&l.findIndex(q=>q&&d(p,q)<3)===i),take=(l)=>uniq(l.map(([i,e])=>side(m0+i,e)));
 const lim=(i)=>Math.max(3,Math.min(s.length-4,m0+i))-m0;
 const lane=(i,e)=>{const p=s[m0+i],w=1.9;return{p:[p[0]-p[3]*w*e,p[1]+p[2]*w*e],ax:Math.abs(p[2])>Math.abs(p[3]),dx:p[2],dz:p[3]};};
 const box=(o,w,h)=>({cx:Math.round(o.p[0]-w/2),cz:Math.round(o.p[1]-h/2),w,d:h});
 const cars=[[lim(-28),1,1],[lim(28),-1,-1]].map(([i,e,b])=>{const o=lane(i,e);return{rect:o.ax?box(o,5,2):box(o,2,5),rot:o.ax?(o.dx*b>0?1:3):(o.dz*b>0?0:2)};});
 const blocks=[-1,1].map(e=>{const o=lane(lim(-33),e);return{rect:o.ax?box(o,1,3):box(o,3,1),rot:o.ax?3:0};});
 // hommes en place
 const cand=[];for(let x=Math.floor(X)-23;x<X+23;x++)for(let y=Math.floor(Z)-23;y<Z+23;y++){const p=[x+.5,y+.5],r=d(p,mid);if(r>21||!ok(p)||gr(p)==='route')continue;const n=[[1,0],[-1,0],[0,1],[0,-1]].filter(([a,b])=>['basse','haute'].includes(Q.cellAt(map,p[0]+a,p[1]+b))).length;if(n)cand.push([...p,r]);}
 const away=(p)=>{const a=[f.spawn[0]-mid[0],f.spawn[1]-mid[1]],b=[p[0]-mid[0],p[1]-mid[1]];return -(a[0]*b[0]+a[1]*b[1])/(Math.hypot(...a)*Math.hypot(...b));};
 cand.sort((a,b)=>a[2]-b[2]);
 const chef=[...cand].filter(p=>p[2]>7&&p[2]<17).sort((a,b)=>away(b)-away(a))[0]??cand[0],E=[chef];for(const gap of [5,4,3])for(const p of cand)if(E.length<10&&E.every(q=>d(p,q)>=gap))E.push(p);
 if(E.length<10){const c=[];for(let x=Math.floor(X)-26;x<X+26;x++)for(let y=Math.floor(Z)-26;y<Z+26;y++){const p=[x+.5,y+.5],r=d(p,mid);if(r>24||r<6||!ok(p)||gr(p)==='route')continue;if([[1,0],[-1,0],[0,1],[0,-1]].some(([a,b])=>['basse','haute','mur'].includes(Q.cellAt(map,p[0]+a,p[1]+b))))c.push([...p,r]);}c.sort((a,b)=>a[2]-b[2]);for(const gap of [5,3.5])for(const p of c)if(E.length<10&&E.every(q=>d(p,q)>=gap))E.push(p);}
 // seconde ligne et renforts
 const grown=(p)=>p[0]>z.cx-3&&p[0]<z.cx+z.w+3&&p[1]>z.cz-3&&p[1]<z.cz+z.d+3,R=[];
 const metres=(path)=>{const o=[];path.forEach((p,i)=>{const a=path[i-1]??p,n=Math.max(1,Math.round(Q.distance(a,p)));for(let j=1;j<=n;j++)o.push({x:a.x+(p.x-a.x)*j/n,z:a.z+(p.z-a.z)*j/n});});return o;};
 for(let x=Math.floor(X)-52;x<X+52;x+=3)for(let y=Math.floor(Z)-52;y<Z+52;y+=3){const p=[x+.5,y+.5],r=d(p,mid);if(r<26||r>50||!ok(p)||gr(p)==='route'||los(p,mid)||d(p,f.spawn)<45||away(p)<-.35)continue;
  const path=V.LIEU.findPath(neuf,map,P(mid),P(p));if(!path?.length||Q.distance(path.at(-1),P(p))>1.5)continue;const way=metres([P(mid),...path]);if(way.length>75)continue;let best=0;for(const at of [20,17,14]){const q=way.find(o=>Q.distance(o,P(mid))>=at);if(!q||grown([q.x,q.z]))continue;const seats=V.findCover(neuf,map,q,[P(mid)],8).filter(c=>!grown([c.cx+.5,c.cz+.5])&&los([c.cx+.5,c.cz+.5],mid)).length;best=Math.max(best,seats);}
  R.push([...p,r,best,way.length]);}
 R.sort((a,b)=>Math.min(b[3],8)-Math.min(a[3],8)||a[4]-b[4]);const r=[];
 let auto=null;
 if(f.voiture){const v=[];for(const st of rues)for(const q of axes(st).flatMap((p,i,l)=>i?[p,[(p[0]+l[i-1][0])/2,(p[1]+l[i-1][1])/2]]:[p]))for(let a=0;a<6.3;a+=.5)for(const w of [5,7,9]){const p=[Math.floor(q[0]+Math.cos(a)*w)+.5,Math.floor(q[1]+Math.sin(a)*w)+.5],t=d(p,mid);if(t<46||t>80||!ok(p)||gr(p)!=='trottoir'||d(p,f.spawn)<60)continue;const coins=[mid,[z.cx+1,z.cz+1],[z.cx+15,z.cz+1],[z.cx+1,z.cz+17],[z.cx+15,z.cz+17]];if(coins.some(c=>los(p,c)))continue;const path=V.LIEU.findPath(neuf,map,P(mid),P(p));v.push([...p,t,Math.min(...f.voiture.map(g=>d(p,g)))]);}
  v.sort((a,b)=>a[3]-b[3]);auto=v.length;for(const g of f.voiture){const b=v.filter(p=>r.every(q=>d(p,q)>12)).sort((p,q)=>d(p,g)-d(q,g))[0];if(b)r.push(b);}}
 for(const p of R)if(r.length<4&&r.every(q=>d(p,q)>12))r.push(p);
 const civ=take([[-24,1],[-12,-1],[8,1],[18,-1],[26,1]]),pat=take([[-16,-1],[11,1],[19,1],[-9,1],[14,-1]]).slice(0,4),pol=take([[lim(-44),1],[lim(-42),-1],[lim(44),1],[lim(42),-1]]);
 if(pol.length<4){const v=[];for(let x=-62;x<62;x++)for(let y=-62;y<62;y++){const p=[Math.floor(X)+x+.5,Math.floor(Z)+y+.5],t=d(p,mid);if(t<44||t>58||!ok(p)||gr(p)!=='trottoir')continue;v.push([...p,t]);}v.sort((a,b)=>a[2]-b[2]);for(const p of v)if(pol.length<4&&pol.every(q=>d(p,q)>12))pol.push([p[0],p[1]]);}
 const near=(p,l,m)=>l.some(q=>d(p,q)<m),cont=[];
 for(const gap of [12,8])for(let q=9;q<27;q++)for(let a=0;a<6.28;a+=.2){const p=[Math.floor(X+Math.cos(a)*q)+.5,Math.floor(Z+Math.sin(a)*q)+.5];if(cont.length>=4||!ok(p)||['route','trottoir'].includes(gr(p))||near(p,[...E,...r,...civ,...pat],2.2)||near(p,cont,gap))continue;const n=[[1,0],[-1,0],[0,1],[0,-1]].filter(([x,y])=>Q.cellAt(map,p[0]+x,p[1]+y)!=='libre').length;if(n===1||n===2)cont.push(p);}
 let ab=0;for(let x=z.cx-6;x<z.cx+z.w+6;x++)for(let y=z.cz-6;y<z.cz+z.d+6;y++)if(['basse','haute'].includes(Q.cellAt(map,x+.5,y+.5)))ab++;
 const spawn={cx:Math.round(f.spawn[0]-2),cz:Math.round(f.spawn[1]-3),w:4,d:6},exit={cx:spawn.cx-1,cz:spawn.cz-4,w:5,d:14},c2=(l)=>l.map(p=>[p[0],p[1]]);
 const all=[...E,...r,...civ,...pat,...pol,...cont,[spawn.cx-4,spawn.cz-6],[spawn.cx+7,spawn.cz+12]],b=(i,fn)=>fn(...all.map(p=>p[i])),x0=Math.floor(b(0,Math.min))-6,x1=Math.ceil(b(0,Math.max))+6,z0=Math.floor(b(1,Math.min))-6,z1=Math.ceil(b(1,Math.max))+6;
 out[k]={street:f.street,area:{cx:x0,cz:z0,w:x1-x0,d:z1-z0},spawn,exit,capture:z,enemies:c2(E),reinforcements:c2(r),police:pol,cars,blocks,civilians:civ,patrol:pat,containers:cont.map(p=>[Math.floor(p[0]),Math.floor(p[1])])};
 console.log(k,'depart',f.spawn.join(),'abris',ab,'zone',JSON.stringify(z),'spawn',ok([spawn.cx+2,spawn.cz+3]),gr([spawn.cx+2,spawn.cz+3]),d([spawn.cx+2,spawn.cz+3],mid).toFixed(0),d([exit.cx+2.5,exit.cz+7],mid).toFixed(0),'voitures',cars.concat(blocks).map(c=>gr([c.rect.cx+c.rect.w/2,c.rect.cz+c.rect.d/2])).join());
 console.log('  chef',chef,'hommes',E.length,E.slice(1).map(p=>p.slice(0,2)).join(' | '));console.log('  renforts',r.map(p=>p.map(x=>+(+x).toFixed(1)).join(',')).join(' | '),'candidats',R.length,auto??'');console.log('  police',pol.join(' | '),'civils',civ.length,'ronde',pat.length,'caisses',cont.length);}
writeFileSync(W+'fronts3.json',JSON.stringify(out));
