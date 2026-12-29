D=/private/tmp/claude-501/s/305275674002/scratchpad/dev-enquete5; cd /Users/baptiste/Desktop/game-solo; T="python3 /private/tmp/claude-501/s/305275674002/scratchpad/outils/tour.py controle"
rm -f $D/h.fin
$T node tools/check-core.mjs > $D/h-core.out 2>&1; echo "code $?" >> $D/h-core.out
$T node tools/check-save.mjs > $D/h-save.out 2>&1; echo "code $?" >> $D/h-save.out
$T node tools/check-vie.mjs --groupe=coups,vigiles,maisons > $D/h-vie.out 2>&1; echo "code $?" >> $D/h-vie.out
for t in vol feu attaque; do node $D/n-$t.mjs > $D/h-$t.out 2>&1; done; touch $D/h.fin
