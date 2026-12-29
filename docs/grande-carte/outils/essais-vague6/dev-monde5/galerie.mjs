export default async ({ page, shot, wait, view }) => {
  await page.evaluate(async () => { const W = await import('/src/core/world/index.ts'); clan.world = W; O.meteo = ['degage', 0]; O.heure(15); clan.sim().state.phone.nextIncidentAt = Infinity; });
  const id = 'terrasses_grande_galerie';
  const put = (x, z) => page.evaluate(([x, z]) => { const { plan, tower } = clan.world.sheetOf(clan.sim().state, clan.api.map), r = plan.interior, u = O.moi(); u.pos = { ...clan.world.ontoMap(tower, { x: r.cx + r.w * x, z: r.cz + r.d * z }), level: 10 }; u.prevPos = { ...u.pos }; u.path = []; }, [x, z]);
  const dit = async (n) => console.log(n, JSON.stringify(await page.evaluate(() => { const r = clan.renderer.stats(), s = clan.sim().state; return [r.calls, r.triangles, s.mission.units.length]; })));
  await page.evaluate((id) => { const t = clan.api.map.towers.find((o) => o.id === id), u = O.moi(); u.weapon = { ...u.weapon, id: 'poings' }; O.place(t.door.x, t.door.z); }, id); await wait(2500);
  await page.evaluate((id) => clan.api.dispatch({ type: 'take_floor', towerId: id, floor: 0, by: 'porte' }), id); await wait(12000);
  await put(0.5, 0.68); await view(46); await wait(3500); await dit('jour'); await shot('galerie-jour');
  await page.evaluate(() => { const s = clan.sim().state; O.heure(23); s.mission.units = s.mission.units.filter((u) => u.manId === -1); }); await wait(4000); await dit('nuit'); await shot('galerie-nuit');
};
