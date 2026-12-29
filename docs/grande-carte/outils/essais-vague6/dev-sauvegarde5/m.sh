cd /Users/baptiste/Desktop/game-solo; node tools/check-save.mjs > /private/tmp/claude-501/s/305275674002/scratchpad/dev-sauvegarde5/m1.txt 2>&1; grep "^code\|ECHEC\|TOUT\|Error\|pire cas" /private/tmp/claude-501/s/305275674002/scratchpad/dev-sauvegarde5/m1.txt
echo "== stability"; node tools/check-stability.mjs --seul 2>&1 | grep "ECHEC\|TOUT\|ok"
echo "== tsc"; npx tsc --noEmit; echo "tsc sortie $?"; echo FINI
