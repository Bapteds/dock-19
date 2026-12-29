import { open } from './serve.mjs';
const { page, close } = await open(5393);
try { console.log(await page.evaluate(() => { const out = []; for (const h of [12, 20.6, 3]) { const g = ville(); g.heure(h); const ev0 = g.sim.update(0.05); g.pose(g.me ?? { }, g.tower.door); g.sim.dispatch({ type: 'take_floor', towerId: g.tower.id, floor: 0, by: 'porte' }); const ev = g.sim.update(0.05); out.push(h + ' ' + !!g.me + ' ' + ev0.map((e) => e.type) + ' | ' + JSON.stringify(ev.filter((e) => /reject|floor/.test(e.type)))); } return out.join('\n'); })); } finally { await close(); }
