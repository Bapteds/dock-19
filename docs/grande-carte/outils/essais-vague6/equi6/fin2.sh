W=/private/tmp/claude-501/s/305275674002/scratchpad/equi6; cd $W/copie; T=/Users/baptiste/Desktop/game-solo/tools/tour.py
for q in cedres affaires vieille; do python3 $T controle node tools/check-quarter.mjs $q 2>&1 | grep -v "^note" | tail -2; python3 $T controle node tools/check-vie.mjs --quartier=$q --groupe=donnees,ouverture,identites 2>&1 | grep -v "^---" | tail -11; done
python3 $T controle node tools/check-streets.mjs --strict 2>&1 | tail -3
python3 $T controle node tools/check-stability.mjs 2>&1 | grep -v "^note" | tail -4 | cut -c1-170
npx tsc --noEmit -p . | head -5; echo FIN
