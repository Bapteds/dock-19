import { readFileSync } from 'node:fs'; const s = readFileSync(new URL('./achat.mjs', import.meta.url), 'utf8'), i = s.indexOf('{ const g = dedans(14)');
const { writeFileSync } = await import('node:fs'); writeFileSync(new URL('./vendeur2.mjs', import.meta.url), s.slice(0, i) + `
const L = W.sheetLayout(t, 0).venue; console.log(L.counters.map((x) => x.id + ':' + x.use + ':' + (x.clerk ? 'c' : '-')).join(' '));
for (const h of [10, 14, 18]) { const g = partie(h); g.va(t.door); g.envoie({ type: 'take_floor', towerId: G, floor: 0, by: 'porte' }); for (const [s, ou] of [[2, 'entree'], [20, 'entree'], [5, 'comptoir'], [30, 'comptoir']]) { if (ou === 'comptoir') g.va(c.pos); g.joue(s); console.log(h, ou, s, 'employes', g.S.mission.units.filter((u) => g.S.npc.minds[u.id]?.memo.lieu === 'employe').length, 'tenus', L.counters.filter((x) => x.clerk && NPC.clerkAt(g.S, x)).map((x) => x.id).join(','), DEV.checkBuy(g.S, 'jetable')); } } process.exit(0);`);
await import('./vendeur2.mjs');
