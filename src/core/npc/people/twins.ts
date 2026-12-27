/**
 * Parties commencées quand deux membres d'un foyer pouvaient porter le même prénom : le second a changé de nom, les noms déjà écrits le suivent.
 * Contacts, souvenirs et rumeurs ne gardent que l'identifiant : rien à y faire. Une seule fois par partie : `people.memo.prenoms`.
 */
import type { CaseFile, GameState } from '../../types';
import { formerNames } from '../residents';
import { generationOf, idOf, personAt, rosterOf } from './roster';
import { personOfUnit } from './scene';

export function renameTwins(state: GameState): void {
  const { people, crime, npc, city, contracts, mission } = state;
  if (people.memo.prenoms === 1) return;
  people.memo.prenoms = 1;
  const names = new Map<string, string>();
  for (const seat of rosterOf().seats) for (let g = 0; g <= generationOf(state, seat.key); g++) names.set(idOf(seat.key, g), personAt(seat, g).name);
  for (const [id, old] of formerNames) {
    const name = names.get(id);
    if (!name) continue;
    const fix = (text: string) => text.replaceAll(old, name);
    const isVictim = (file: CaseFile) => file.victim?.personId === id;
    for (const file of crime.cases) {
      const mine = isVictim(file), other = !mine && file.victim?.name === old;
      for (const step of file.steps) {
        if (!mine && step.personId !== id) continue;
        // La phrase commence par celui qui agit : ce peut être l'autre, qui garde son nom.
        const lead = step.text.startsWith(old) ? old : '', rest = step.text.slice(lead.length);
        const kept = step.personId !== id && step.personId !== null && names.get(step.personId) === old;
        step.text = (lead && !kept ? name : lead) + (other ? rest : fix(rest));
      }
      const told = file.clues.filter((c) => c.ref === id);
      for (const clue of told) clue.label = fix(clue.label);
      if (mine || told.length) for (const key in file.memo) { const v = file.memo[key]; if (typeof v === 'string') file.memo[key] = fix(v); }
      if (!mine) continue;
      file.victim!.name = name;
      for (const n of city.news) if (n.caseId === file.id) { n.title = fix(n.title); n.body = fix(n.body); }
    }
    const [key] = id.split('~'), rec = people.list[key], dead = rec?.fate === 'mort' && idOf(key, rec.generation) === id;
    for (const b of npc.bodies) {
      if (b.name === old && (crime.cases.some((c) => c.bodyId === b.id && isVictim(c)) || (dead && Math.abs(b.diedAt - rec.since) < 5))) b.name = name;
    }
    for (const u of mission?.units ?? []) if (u.name === old && personOfUnit(state, u.id) === id) u.name = name;
    for (const v of contracts.vengeances) if (v.personId === id) v.name = name;
  }
}
