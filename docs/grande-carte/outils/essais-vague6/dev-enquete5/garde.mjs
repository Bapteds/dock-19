import { readFileSync } from 'node:fs'; const t = readFileSync(new URL('./six.mjs', import.meta.url), 'utf8'); const i = t.indexOf('let g = 90;');
const { writeFileSync } = await import('node:fs'); writeFileSync(new URL('./six-g.mjs', import.meta.url), t.slice(0, i) + `
for (const id of ['entrepot', 'bijouterie']) { debut(7, id, 14, 1); approche(id); console.log(id, 'gardes', gardes(id).length); const g = gardes(id)[0]; va(equipe(), LIEU.freeSpot(S, map, g.pos, g.pos));
 for (let i = 0; i < 8; i++) { joue(1); console.log(i, gardes(id).map((u) => u.ai.mode + ':' + Math.round(loin(u.pos, moi().pos))).join(' '), S.mission.kind, 'libre', S.sites?.[site(id).id]?.availableAt, S.mission.memo['garni_' + site(id).id], 'moi', JSON.stringify(moi().pos), 'dossier', !!dossier()); }
 const b = boites(id === 'entrepot' ? 'caisse_contrebande' : 'vitrine_bijoux').filter((c) => !c.opened).sort((a, b) => loin(Q.cellCenter(a.cell), moi().pos) - loin(Q.cellCenter(b.cell), moi().pos))[0]; console.log('ordre', ordre(moi(), { type: 'ramasser', containerId: b?.id }));
 for (let i = 0; i < 12; i++) { joue(1); console.log(i, gardes(id).map((u) => u.ai.mode + ':' + Math.round(loin(u.pos, moi().pos)) + (u.weapon.id)).join(' '), S.mission.kind, JSON.stringify(Object.fromEntries(Object.entries(dossier()?.memo ?? {}).filter(([k]) => /gard|yeux|sonne|tete|visage|coup/.test(k))))); } }
process.exit(0);`);
await import('./six-g.mjs');
