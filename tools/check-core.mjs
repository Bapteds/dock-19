// Règles de `src/core` que TypeScript ne voit pas : pas d'aléatoire ni d'horloge du système, pas de rendu.
import { readFileSync, readdirSync } from 'node:fs';

const banned = [
  [/Math\.random\s*\(/, 'Math.random : utiliser ctx.rng'],
  [/\bDate\.now\s*\(|new Date\b|performance\.now/, "horloge du système : utiliser state.time.now"],
  [/from ['"](three|preact)/, 'import de Three.js ou Preact'],
  [/from ['"]\.\.\/(\.\.\/)?(render|ui|audio|save|app)\//, "import d'un module d'affichage"],
];
let errors = 0;
for (const file of readdirSync('src/core', { recursive: true }).filter((f) => f.endsWith('.ts'))) {
  readFileSync(`src/core/${file}`, 'utf8').split('\n').forEach((line, i) => {
    if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
    for (const [pattern, why] of banned) {
      if (pattern.test(line)) { errors++; console.error(`src/core/${file}:${i + 1} ${why}`); }
    }
  });
}
process.exit(errors ? 1 : 0);
