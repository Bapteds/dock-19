D=/private/tmp/claude-501/s/305275674002/scratchpad/dev-enquete5; cd /Users/baptiste/Desktop/game-solo; T="python3 /private/tmp/claude-501/s/305275674002/scratchpad/outils/tour.py controle"
$T node tools/check-core.mjs > $D/g-core.out 2>&1; echo "code $?" >> $D/g-core.out
$T node tools/check-vie.mjs --groupe=coups,vigiles,maisons > $D/g-vie.out 2>&1; echo "code $?" >> $D/g-vie.out
for t in vol feu attaque; do node $D/n-$t.mjs > $D/g-$t.out 2>&1; done; touch $D/fini3
