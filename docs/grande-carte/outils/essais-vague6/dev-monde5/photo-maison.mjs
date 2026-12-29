export default async ({ page, shot, wait }) => {
  const go = async (id, way, nom) => {
    await page.evaluate(([id]) => { const t = clan.api.map.towers.find((x) => x.id === id); O.heure(14); O.place(t.door.x, t.door.z); O.avance(1); }, [id]);
    await wait(1500); await shot(`${nom}-rue`);
    const r = await page.evaluate(([id, way]) => { const s = clan.api.getState(); s.homes.list ??= {}; clan.api.dispatch({ type: 'enter_home', homeId: `${id}/0/maison`, way }); O.avance(14); const u = s.mission.units.find((x) => x.manId === 'player' || x.manId === 0) ?? s.mission.units[0]; return JSON.stringify([s.homes.sheet, s.homes.active?.enteredBy, u.pos]); }, [id, way]);
    console.log(r); await wait(2500); await shot(`${nom}-dedans`);
  };
  await go('lilas_maison_1', 'force', 'm1');
};
