cd /Users/baptiste/Desktop/game-solo
python3 tools/tour.py photo node tools/shots.mjs --sortie=/private/tmp/claude-501/s/305275674002/scratchpad/equi6/photos "nom=r1 x=430 z=55 vue=40 h=13" "nom=r3 x=503 z=-36 vue=40 h=13"; echo "photo code $?"
for c in "check-quarter.mjs corniche" check-save.mjs check-stability.mjs; do echo "## $c"; python3 tools/tour.py controle node tools/${=c}; echo "code $?"; done
echo TOUTFIN
