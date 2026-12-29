cd /Users/baptiste/Desktop/game-solo
python3 tools/tour.py controle node tools/check-core.mjs
for q in terrasses affaires vieille; do echo "## $q"; python3 tools/tour.py controle node tools/check-vie.mjs --quartier=$q; done
echo "## save vie"; python3 tools/tour.py controle node tools/check-save.mjs --groupe=vie
echo TOUTFIN
