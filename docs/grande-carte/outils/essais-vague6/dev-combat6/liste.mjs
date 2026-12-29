import {pathToFileURL} from 'node:url'; const {W:V,DATA}=await import(pathToFileURL(new URL(`m-${process.argv[2]}.mjs`,import.meta.url).pathname)); const map=V.getMap();
for(const id of map.streetIds){const d=DATA.STREETS[id]; if(['corniche','cedres'].includes(d.district)) console.log(id,d.district,JSON.stringify({g:DATA.DISTRICT_PLAN?.[d.district]?.gang,gang:d.gang,renf:d.reinforcement,w:d.reinforcementWaves}),JSON.stringify(map.streets[id].captureZone),JSON.stringify(map.streets[id].reinforcementSpawns));}
process.exit()
