export default async ({page})=>{
 console.log(await page.evaluate(async()=>{
  const M=await import('/src/core/world/missions.ts'),C=await import('/src/core/world/city.ts'),R=await import('/src/core/nav/route.ts'),m=clan.api.map,h=m.hideout.vehicleSpawn.pos;
  const out=['même carte : '+(C.CITY===m)];
  const T=(n,f)=>{const t=performance.now(),r=f();out.push(n+' '+(performance.now()-t).toFixed(1)+' ms -> '+r.toFixed(4));};
  for(const id of m.streetIds){const z=m.streets[id].captureZone,p={x:z.cx+z.w/2,z:z.cz+z.d/2};T('driveTime '+id,()=>R.driveTime(m,h,p));}
  for(const id of m.streetIds)T('alertOf '+id,()=>M.alertOf(id));
  return out.join('\n');}));
};
