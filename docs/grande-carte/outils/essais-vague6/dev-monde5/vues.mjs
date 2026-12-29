export default async ({ page, shot, wait, view }) => {
  await page.evaluate(async () => { const W = await import('/src/core/world/index.ts'); clan.world = W; clan.plan = () => W.sheetOf(clan.sim().state, clan.api.map); O.meteo = ['degage', 0]; O.heure(15); clan.sim().state.phone.nextIncidentAt = Infinity; const t = clan.api.map.towers[0]; clan.tower = t; O.place(t.door.x, t.door.z); });
  await wait(1500);
  const go = async (floor, by) => { await page.evaluate(([floor, by]) => clan.api.dispatch({ type: 'take_floor', towerId: clan.tower.id, floor, by }), [floor, by]); await wait(2500); };
  const put = (what) => page.evaluate((what) => { const { plan, tower } = clan.plan(), at = what === 'porte' ? plan.flats.find((f) => f.open).home.doorOutside : plan[what].at, u = O.moi(); u.pos = { ...at }; u.prevPos = { ...at }; u.path = []; u.order = null; }, what);
  await go(0, 'porte'); await view(18); await wait(1500); await shot('hall');
  await put('lift'); await go(4, 'ascenseur'); await view(18); await wait(1500); await shot('etage4');
  await put('porte');
  await page.evaluate(() => { const s = clan.sim().state, id = clan.plan().plan.flats.find((f) => f.open).id; s.player.supplies = ['crochets', 'pied_de_biche']; clan.api.dispatch({ type: 'enter_home', homeId: id, way: 'force' }); });
  await wait(7000); console.log(JSON.stringify(await page.evaluate(() => [clan.sim().state.homes.active, clan.sim().state.homes.sheet, O.moi().pos])).slice(0, 600)); await shot('porte_forcee');
};
