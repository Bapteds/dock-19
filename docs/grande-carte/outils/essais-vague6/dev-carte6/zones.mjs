import { ROOT, charge, oublie } from '/Users/baptiste/Desktop/game-solo/tools/check-ville.mjs';
const { ville: V, file } = await charge({ plus: '' });const map=V.MONDE.getMap();
for(const id of map.streetIds){const s=map.streets[id],z=s.captureZone,c={x:z.cx+z.w/2,z:z.cz+z.d/2},d=(p)=>Math.hypot(p.x-c.x,p.z-c.z).toFixed(0);console.log(id,'zone',z.w+'x'+z.d,'postes',s.enemySpawns.map(d).join(),'rondes',s.patrol.map(d).join(),'joueur',d({x:s.playerSpawn.cx,z:s.playerSpawn.cz}));}
oublie?.(file);process.exit(0);
