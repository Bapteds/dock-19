# b.sh essais decalage rues [projet]
cd /private/tmp/claude-501/s/305275674002/scratchpad/equi6; P=$PWD/${4:-copie}; B=$PWD
cd /Users/baptiste/Desktop/game-solo; python3 tools/tour.py controle node $B/prises3.mjs --projet $P --fils 7 --essais $1 --decalage $2 --rues $3 | grep "^= \|erreurs"
echo FIN
