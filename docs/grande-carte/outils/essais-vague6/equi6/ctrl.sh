cd /Users/baptiste/Desktop/game-solo; T=tools/tour.py; W=/private/tmp/claude-501/s/305275674002/scratchpad/equi6
(for q in fonderies corniche cedres affaires vieille; do echo "## $q"; python3 $T controle node tools/check-quarter.mjs $q 2>&1 | grep -v "^note" | tail -2; done; python3 $T controle node tools/check-streets.mjs --strict 2>&1 | tail -3; python3 $T controle node tools/check-stability.mjs 2>&1 | grep -v "^note" | tail -2 | cut -c1-170; echo FIN) > $W/k1.txt 2>&1 &
(for q in fonderies corniche cedres affaires vieille terrasses; do echo "## $q"; python3 $T controle node tools/check-vie.mjs --quartier=$q 2>&1 | grep -v "^ok\|^---"; done; echo FIN) > $W/k2.txt 2>&1 &
(python3 $T controle node tools/check-save.mjs > $W/k3full.txt 2>&1; grep -v "^ok" $W/k3full.txt | tail -20 > $W/k3.txt; echo FIN >> $W/k3.txt) &
wait
