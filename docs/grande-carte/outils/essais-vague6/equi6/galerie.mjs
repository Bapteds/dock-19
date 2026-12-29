const V=await import('./jeu.mjs');
const {JEU,TYPES,Q,VENUES,NPC,MONDE:W}=V,map=W.getMap(),id='terrasses_grande_galerie';
let S,sim;const joue=(s)=>{for(let i=0;i<s*20;i++)sim.update(0.05+1e-9);},moi=()=>S.mission.units.find(u=>u.manId===TYPES.PLAYER_ID),pose=(u,p)=>{u.pos={...p};u.prevPos={...p};u.path=[];u.order=null;};
function entre(seed){S=JEU.createNewGame(seed);sim=JEU.createSim(S);sim.dispatch({type:'enter_city',streetId:map.hideout.streetId,followerIds:[]});joue(.1);S.phone.nextIncidentAt=Infinity;moi().weapon.id='poings';
 for(const o of [true,false])for(let i=0;i<2000&&W.isVenueOpen(S,id)!==o;i++)S.time.now+=5;S.time.now+=90;joue(.5);
 const t=map.towers.find(t=>t.id===id);pose(moi(),t.door);sim.dispatch({type:'enter_home',homeId:id,way:'force'});sim.update(.05);for(let i=0;i<30&&S.homes.hall;i++)joue(1);
 pose(moi(),t.door);sim.dispatch({type:'take_floor',towerId:id,floor:0,by:'porte'});joue(.2);if(!S.homes.sheet)throw Error('pas dedans');return t;}
const [mode,L='1',P='90']=process.argv.slice(2);NPC.vision.indoorLit=+L;
const venue=V.NAPPE.sheetLayout(map.towers.find(t=>t.id===id),0).venue,shops=venue.shops.filter(s=>s.shutter.length);
const vig=()=>S.mission.units.filter(u=>u.life==='actif'&&S.npc.minds[u.id]?.memo.lieu==='vigile');
if(mode==='fenetres'){NPC.vision.perSecond=0;entre(+P);const H=Object.fromEntries(shops.map(s=>[s.id,[]])),loin=shops[0].home;const porte=moi().pos;joue(3);
 NPC.vision.perSecond=0;console.log('vigiles',vig().length,'gens',S.mission.units.filter(u=>S.npc.minds[u.id]?.memo.lieu).length);
 const range=16*(.55+.45*L),run={};
 for(let i=0;i<600*4;i++){joue(.25);
  for(const s of shops){const p=s.home.doorOutside;const seen=vig().some(u=>{const g=Q.distance(u.pos,p);if(g>range*.6&&g>2)return false;const a=Math.abs(Q.angleDelta(u.heading,Q.headingTo(u.pos,p)));return(g<=2||a<=55*Math.PI/180)&&W.lineOfSight(S,map,u.pos,p);});H[s.id].push(seen);}}
 for(const [k,l] of Object.entries(H)){const w=[];let n=0;for(const x of l){if(x){if(n)w.push(n/4);n=0;}else n++;}w.push(n/4);w.sort((a,b)=>b-a);const tot=l.length/4,vu=l.filter(Boolean).length/4;const p=(d)=>(w.reduce((s,x)=>s+Math.max(0,x-d),0)/tot*100).toFixed(0);console.log(k.padEnd(14),`vu ${(vu/tot*100).toFixed(0)} %  calme 6 s ${p(6)} %, 10 s ${p(10)} %, 15 s ${p(15)} %, 25 s ${p(25)} %  plus long ${w.slice(0,4)}`);}
}else{for(const s of shops){const out=[];for(let k=0;k<8;k++){entre(31+k);joue(5+k*3);for(const u of vig()){const m=S.npc.minds[u.id];m.suspicion=0;m.mode='calme';}
 pose(moi(),s.home.doorOutside);moi().crouched=true;let t=0;for(;t<40;t+=.25){joue(.25);moi().crouched=true;if(vig().some(u=>S.npc.minds[u.id].mode==='alerte'))break;}out.push(t);}console.log(s.id.padEnd(14),out.map(x=>x>=40?'--':x.toFixed(0)).join(' '));}}
