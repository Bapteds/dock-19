cd /Users/baptiste/Desktop/game-solo; B=/private/tmp/claude-501/s/305275674002/scratchpad/equi6
C="python3 tools/tour.py controle node $B/prises3.mjs --projet $B/voies --fils 7 --essais 300 --rues cedres_prise_avenue"
eval $C --decalage 2000 | grep "^= \|erreur"; DEF=1 eval $C --decalage 2000 | grep "^= \|erreur"
python3 tools/tour.py controle node tools/check-core.mjs; echo "core $?"
