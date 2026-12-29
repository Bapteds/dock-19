L=/private/tmp/claude-501/s/305275674002/scratchpad/dev-pnj6; cd /Users/baptiste/Desktop/game-solo
while ! grep -q FINI $L/fin.txt; do sleep 2; done
npx tsc --noEmit | grep -v "^ " | cut -c1-160; echo "tsc fini"
(cd $L; node auto.mjs disparu corniche_salon_auto; node auto.mjs disparu | tail -11) | cut -c1-200
node tools/check-lieux.mjs > $L/z1.txt 2>&1; grep -E "ECHEC|PASSE|FAUTES" $L/z1.txt
python3 tools/tour.py controle node tools/check-immeuble.mjs > $L/z2.txt 2>&1; grep -E "ECHEC|IMMEUBLES" $L/z2.txt
python3 tools/tour.py controle node tools/check-stability.mjs > $L/z3.txt 2>&1; grep -E "ECHEC|STABLE" $L/z3.txt
echo TERMINE
