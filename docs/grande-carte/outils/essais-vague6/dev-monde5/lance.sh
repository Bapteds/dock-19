cd /Users/baptiste/Desktop/game-solo
D=/private/tmp/claude-501/s/305275674002/scratchpad/dev-monde5/imm.txt
for i in 1 2 3 4 5 6 7 8; do node tools/check-immeuble.mjs --plan > $D 2>&1; grep -q "Build failed" $D || break; sleep 20; done
grep -n "ECHEC\|Error\|MISSING\|FAUTES\|PASSE\|lent" $D; grep -n "logements," $D; grep -A1 "tous arrivés" $D | cut -c1-900
