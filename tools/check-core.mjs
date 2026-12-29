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
// Données : `JSON.parse` garde la dernière clé en double sans rien dire.
for (const file of readdirSync('src/data', { recursive: true }).filter((f) => f.endsWith('.json'))) {
  const text = readFileSync(`src/data/${file}`, 'utf8');
  const open = [];
  let line = 1;
  let key = null;
  for (const [token] of text.matchAll(/"(?:[^"\\]|\\.)*"|[{}[\]:,\n]/g)) {
    if (token === '\n') line++;
    else if (token === '{' || token === '[') open.push(token === '{' ? new Set() : null);
    else if (token === '}' || token === ']') open.pop();
    else if (token[0] === '"') key = token;
    else if (token === ':') {
      if (open.at(-1).has(key)) { errors++; console.error(`src/data/${file}:${line} clé en double : ${key}`); }
      open.at(-1).add(key);
    }
  }
}
process.exit(errors ? 1 : 0);
