export default async ({ page, shot, wait, view }) => {
  for (const id of ['corniche_bloc_immeuble_1', 'affaires_bloc_tour_1', 'vieille_bloc_ville_37']) {
    await page.evaluate(async (id) => { const W = await import('/src/core/world/index.ts'); O.meteo = ['degage', 0]; O.heure(15); const s = clan.sim().state; s.phone.nextIncidentAt = Infinity; delete s.homes.sheet; const u = O.moi(); delete u.pos.level; const t = clan.api.map.towers.find((o) => o.id === id); O.place(t.door.x, t.door.z); globalThis.leT = t; globalThis.leW = W; }, id);
    await wait(2500); await page.evaluate(() => clan.api.dispatch({ type: 'take_floor', towerId: leT.id, floor: 0, by: 'porte' })); await wait(1500);
    await page.evaluate(() => { const p = leW.sheetOf(clan.sim().state, clan.api.map)?.plan, u = O.moi(); if (!p) return; u.pos = { ...p.lift.at }; u.prevPos = { ...u.pos }; u.path = []; u.order = null; });
    await view(id.startsWith('affaires') ? 26 : 18); await wait(3000); await shot(id);
  }
};
