cd /Users/baptiste/Desktop/game-solo; echo "== check-save complet"; node tools/check-save.mjs | grep "^code\|ECHEC\|TOUT\|Error"
echo "== stability"; node tools/check-stability.mjs --seul 2>&1 | tail -3
echo "== tsc"; npx tsc --noEmit; echo "tsc sortie $?"
echo "== contre-epreuve, settle de 3fb4f68"; cd /private/tmp/claude-501/s/305275674002/scratchpad/dev-sauvegarde5/p7; node tools/check-save.mjs --groupe=places | grep "^code\|ECHEC\|TOUT"
echo FINI
