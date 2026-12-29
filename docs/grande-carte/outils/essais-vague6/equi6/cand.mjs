const V=await import('./jeu2.mjs'),map=V.MONDE.getMap(),Q=V.Q,S=V.JEU.createNewGame(1),j=V.JEU.createSim(S);j.dispatch({type:'enter_city',streetId:map.hideout.streetId,followerIds:[]});j.update(.05);
for(const r of process.argv.slice(2)){const f=map.streets[r],z=f.captureZone,m=Q.rectCenter(z);S.mission.area={cx:Math.round(m.x)-90,cz:Math.round(m.z)-90,w:180,d:180};
 const len=(p)=>{const w=V.LIEU.findPath(S,map,m,p);let l=0,a=m;for(const q of w??[]){l+=Q.distance(a,q);a=q;}return w?+l.toFixed(0):null;};
 console.log(r,'actuels',f.reinforcementSpawns.map(p=>[p.x,p.z,len(p),V.LIEU.lineOfSight(S,map,p,m)].join()).join(' | '),'postes',f.enemySpawns.map(p=>[p.x,p.z,len(p)].join()).join(' | '));
 const o=[];for(let x=-36;x<37;x+=2)for(let y=-36;y<37;y+=2){const p={x:Math.floor(m.x)+x+.5,z:Math.floor(m.z)+y+.5},d=Q.distance(p,m);if(d<23||d>34||!V.LIEU.isWalkable(S,map,Q.toCell(p))||!V.REMISE.isReached(map,p)||Q.groundAt(map,p.x,p.z)==='route'||V.LIEU.lineOfSight(S,map,p,m))continue;const l=len(p);if(l<38)o.push([p.x,p.z,l]);}
 console.log('  cachés',o.sort((a,b)=>a[2]-b[2]).filter((p,i,l)=>l.slice(0,i).every(q=>Math.hypot(p[0]-q[0],p[1]-q[1])>5)).map(p=>p.join()).join(' | '));}
