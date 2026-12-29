D=/private/tmp/claude-501/s/305275674002/scratchpad/dev-enquete5; cd /Users/baptiste/Desktop/game-solo; T="python3 /private/tmp/claude-501/s/305275674002/scratchpad/outils/tour.py controle"; rm -f $D/j.fin
$T node tools/check-core.mjs > $D/j-core.out 2>&1; echo "code $?" >> $D/j-core.out
$T node tools/check-save.mjs --groupe=anciennes > $D/j-save.out 2>&1; echo "code $?" >> $D/j-save.out; touch $D/j.fin
