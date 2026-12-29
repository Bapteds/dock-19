export default async ({ page, shot, wait, view }) => {
  await page.evaluate(() => { O.meteo = ['degage', 0]; O.immortels = true; const s = clan.sim().state; s.phone.nextIncidentAt = Infinity; const u = O.moi(); u.weapon = { ...u.weapon, id: 'poings' };
    window.pose = async (asset, near, gap) => { const { U } = await import('/src/render/shared.ts'), v = U.uShift.value, l = Math.hypot(v.x, v.y), map = clan.api.map, W = await import('/src/core/world/index.ts');
      const list = map.objects.filter((o) => o.asset === asset).map((o) => ({ o, x: o.rect.cx + o.rect.w / 2, z: o.rect.cz + o.rect.d / 2, a: o.rot * Math.PI / 2 + (o.angle ?? 0) })).filter((q) => Math.abs(Math.sin(q.a) * v.x / l + Math.cos(q.a) * v.y / l) > (asset === 'fonderies_wagon' ? .5 : .85)).sort((p, q) => Math.hypot(p.x - near[0], p.z - near[1]) - Math.hypot(q.x - near[0], q.z - near[1]));
      for (const q of list) { const p = { x: q.x + v.x / l * gap, z: q.z + v.y / l * gap }; if (!W.isWalkable(clan.sim().state, map, { cx: Math.floor(p.x), cz: Math.floor(p.z) })) continue; for (const u of clan.sim().state.mission.units.filter((u) => u.faction === 'equipe')) { u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; u.order = null; } window.la = p; return `${asset} ${q.o.id} ${p.x.toFixed(1)},${p.z.toFixed(1)}`; } return asset + ' : introuvable, ' + list.length; };
  });
  for (const [n, asset, near, gap, h] of [['1-haie', 'haie_haute', [-200, -540], 1.1, 14], ['2-cloture', 'cloture_bois', [-60, -100], .8, 14], ['3-palissade', 'palissade', [0, 0], .8, 14], ['4-wagon', 'fonderies_wagon', [-221, 117], 3, 23]]) {
    await page.evaluate((h) => O.heure(h), h); console.log(await page.evaluate(([a, b, c]) => pose(a, b, c), [asset, near, gap])); await view(15); await wait(6500);
    await page.evaluate(([a, b, c]) => pose(a, b, c), [asset, near, gap]); await wait(900); console.log(await page.evaluate(() => { const r = clan.renderer.stats(); return `${r.calls} appels`; })); await shot(n);
  }
  console.log('TOUT');
};
