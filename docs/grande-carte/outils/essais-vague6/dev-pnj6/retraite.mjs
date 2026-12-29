const racine = process.argv[2]; const { charge, oublie } = await import(`${racine}/tools/check-ville.mjs`); const src = (p) => JSON.stringify(`${racine}/src/core/${p}`);
const { ville: V, file } = await charge({ plus: `export * as D from ${src('npc/people/day.ts')}; export * as R from ${src('npc/people/roster.ts')}; export * as RES from ${src('npc/residents.ts')};` }); oublie(file);
const { D, R, RES, MONDE: W } = V, seats = R.rosterOf().seats, by = {}; for (const s of seats.slice(400)) by[s.buildingId] = (by[s.buildingId] ?? 0) + 1; console.log(by, W.getMap().towers.length, 'tours');
for (const s of seats.filter((x) => x.first)) { const a = new Set(), w = []; for (let d = 0; d < 6; d++) { for (const l of D.planOf(s, R.personAt(s, 0), d)) a.add(l.activity); w.push(!!RES.awayWindow(R.personAt(s, 0), d)); } if (a.size < 3) console.log(s.key, s.job, [...a].join(), 'absences', w.join()); }
process.exit(0);
