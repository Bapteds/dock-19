L=/private/tmp/claude-501/s/305275674002/scratchpad/dev-pnj6; cd $L
node lieu.mjs; for v in zone_auto_lilas corniche_salon_auto; do for t in menace arme poings memoire; do node auto.mjs $t $v; done; done | grep "ECHEC\|PASSE\|FAUTES\|^ok"
cd /Users/baptiste/Desktop/game-solo; npx tsc --noEmit | grep -v "^ " | cut -c1-160; echo "tsc fini"
python3 tools/tour.py controle node tools/check-immeuble.mjs > $L/z2.txt 2>&1; grep -E "ECHEC|IMMEUBLES" $L/z2.txt
python3 tools/tour.py controle node tools/check-stability.mjs > $L/z3.txt 2>&1; grep -E "ECHEC|STABLE" $L/z3.txt
echo TERMINE
