D=/private/tmp/claude-501/s/305275674002/scratchpad/dev-ia6; cd $D; rm -f r-*; T="python3 /Users/baptiste/Desktop/game-solo/tools/tour.py controle"
$T bash pareil.sh 6 > r-pareil.txt 2>&1 &
for r in stade genets cytises; do $T node prises.mjs --projet $D/jeu --essais 200 --rues terrasses_prise_$r --tout $D/t > r-$r.txt 2>&1 & done
wait
python3 bilan.py stade genets cytises > r-bilan.txt
