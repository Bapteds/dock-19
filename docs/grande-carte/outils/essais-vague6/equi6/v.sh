cd /Users/baptiste/Desktop/game-solo; B=/private/tmp/claude-501/s/305275674002/scratchpad/equi6; P=$B/voies
python3 tools/tour.py controle node $B/prises3.mjs --projet $P --fils 7 --essais 300 --decalage 0 --rues corniche_prise_mouettes,cedres_prise_avenue,cedres_prise_ifs,cedres_prise_manoir,fonderies_prise_fourneaux > $B/v-prise.txt 2>&1
DEF=1 python3 tools/tour.py controle node $B/prises3.mjs --projet $P --fils 7 --essais 300 --decalage 0 --rues corniche_prise_mouettes,cedres_prise_avenue > $B/v-def.txt 2>&1
echo FIN > $B/v-fin.txt
