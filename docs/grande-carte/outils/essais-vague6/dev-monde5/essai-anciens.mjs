import { readFileSync, writeFileSync } from 'node:fs';
let s = readFileSync(new URL('./check-vie.mjs', import.meta.url), 'utf8');
const m = s.match(/await partie\('taxi'/), j = m.index;
s = s.slice(0, j) + `
await partie('coups', () => {
  const heure = (h) => { do S.time.now += 5; while (Math.abs(HEURE.clockOf(S.time.now).hour - h) > 0.2); };
  const equipe = () => S.mission.units.filter((u) => u.faction === 'equipe' && u.life === 'actif'), va = (p) => { for (const u of equipe()) { u.pos = { ...p }; u.prevPos = { ...p }; u.path = []; u.order = null; } };
  for (const id of ['bijouterie', 'entrepot_port']) for (const cas of ['réussi', 'repli', 'assaut']) for (const graine of [91, 92]) {
    S = JEU.createNewGame(graine); heure(14); if (!S.unlocks.includes(id)) S.unlocks.push(id); if (!S.unlocks.includes('entrepot_port')) S.unlocks.push('entrepot_port');
    while (S.men.length < 4) S.men.push({ ...structuredClone(S.men.find((m) => m.id !== TYPES.PLAYER_ID)), id: S.nextId++ });
    const st = map.sites.find((x) => x.id === id), door = Q.cellCenter(st.doors[0]), mid = { x: st.interior.cx + st.interior.w / 2, z: st.interior.cz + st.interior.d / 2 }, dehors = { x: door.x + (door.x - mid.x) * 1.2, z: door.z + (door.z - mid.z) * 1.2 };
    sim = JEU.createSim(S); sim.dispatch({ type: 'enter_city', streetId: map.hideout.streetId, followerIds: S.men.filter((m) => m.id !== TYPES.PLAYER_ID).slice(0, 2).map((m) => m.id) }); joue(0.1); S.phone.nextIncidentAt = Infinity;
    for (const u of equipe()) { u.hp = 1e5; u.weapon.ammo = 999; }
    const ev = []; const t = (n) => { for (let k = 0; k < n; k++) for (const e of joue(1)) if (['alarm_started', 'action_started', 'action_ended', 'loot', 'container_opened', 'objective'].some((x) => e.type.includes(x))) ev.push(e.type); };
    let loinP = null; for (let r = 48; r < 75 && !loinP; r += 3) for (let a = 0; a < 6.28 && !loinP; a += 0.3) { const p = { x: mid.x + Math.cos(a) * r, z: mid.z + Math.sin(a) * r }; if (libre(p)) loinP = p; } va(loinP); t(4);
    const boites = () => S.mission.containers.filter((c) => c.kind === (id === 'bijouterie' ? 'vitrine' : 'caisse_entrepot') || inside(c)), inside = (c) => { const p = Q.cellCenter(c.cell); return p.x >= st.interior.cx && p.x < st.interior.cx + st.interior.w && p.z >= st.interior.cz && p.z < st.interior.cz + st.interior.d; };
    const depart = [boites().length, S.mission.units.filter((u) => u.faction !== 'equipe' && u.faction !== 'civil' && inside({ cell: Q.toCell(u.pos) })).map((u) => u.model + '/' + u.ai?.role + '/' + u.pos.x.toFixed(1)).join(' ')];
    if (cas !== 'assaut') for (const u of S.mission.units) if (u.faction !== 'equipe' && u.faction !== 'civil' && inside({ cell: Q.toCell(u.pos) })) { u.life = 'mort'; u.hp = 0; }
    va(door); t(2);
    for (let k = 0; k < (cas === 'repli' ? 12 : 90) && S.mission; k++) { for (const u of equipe()) if (u.order?.type !== 'ramasser') { const pris = new Set(equipe().map((o) => o.order?.containerId)), c = boites().filter((x) => !x.opened && !pris.has(x.id)).sort((a, b) => a.id - b.id)[0]; if (c) sim.dispatch({ type: 'order', unitIds: [u.id], order: { type: 'ramasser', containerId: c.id } }); } t(1); if (!boites().some((c) => !c.opened)) break; }
    va(libre(dehors) ? dehors : door); t(8);
    console.log(JSON.stringify({ id, cas, graine, depart, fin: S.mission?.sortie?.actions, ouverts: boites().filter((c) => c.opened).length, butin: S.mission?.loot, sac: S.player.bag, police: [S.police.level, S.police.heat], site: S.sites[id], memo: Object.fromEntries(Object.entries(S.mission?.memo ?? {}).filter(([k]) => /alarme|garni|gardes/.test(k))), ev: ev.join(',') }));
  }
});
` + s.slice(s.indexOf("oublie(file);"));
writeFileSync(new URL('./essai-anciens2.mjs', import.meta.url), s);
