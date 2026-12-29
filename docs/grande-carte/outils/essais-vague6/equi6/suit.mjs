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
NPC.vision.perSecond=0;entre(31);const t0=S.time.now;
for(let i=0;i<150;i+=5){joue(5);console.log((S.time.now-t0).toFixed(0),S.mission?.stage,moi()?.life,S.homes.sheet?.towerId??'-',S.homes.active?.alarm,S.mission.units.filter(u=>u.faction==='police').length,vig().map(u=>{const m=S.npc.minds[u.id];return [u.pos.x.toFixed(0),u.pos.z.toFixed(0),m.mode,m.reaction,m.cause,m.suspicion.toFixed(0),u.life,JSON.stringify(m.memo).slice(0,140)].join(' ')}).join(' | '));}
