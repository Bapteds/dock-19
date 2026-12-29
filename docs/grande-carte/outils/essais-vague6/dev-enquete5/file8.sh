D=/private/tmp/claude-501/s/305275674002/scratchpad/dev-enquete5; cd /Users/baptiste/Desktop/game-solo; T="python3 /private/tmp/claude-501/s/305275674002/scratchpad/outils/tour.py controle"; rm -f $D/k.fin
$T node tools/check-core.mjs > $D/k-core.out 2>&1; echo "code $?" >> $D/k-core.out
$T node tools/check-vie.mjs --groupe=coups > $D/k-vie.out 2>&1; echo "code $?" >> $D/k-vie.out; touch $D/k.fin
