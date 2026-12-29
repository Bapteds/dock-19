cd /private/tmp/claude-501/s/305275674002/scratchpad/equi6
export OV='{"corniche_prise_mouettes":{"watch":{"soldat":2,"tireur":1},"gang":{"soldat":5,"garde_corps":2}},"corniche_prise_palmes":{"watch":{"soldat":2,"tireur":1},"gang":{"soldat":5,"garde_corps":3}},"corniche_prise_voiles":{"watch":{"soldat":3,"garde_corps":1}},"cedres_prise_manoir":{"watch":{"soldat":3,"tireur":1,"garde_corps":1},"gang":{"soldat":6,"tireur":1,"garde_corps":5,"capo":1}}}'
bash b.sh 200 81000 corniche_prise_mouettes,corniche_prise_palmes,corniche_prise_voiles,cedres_prise_manoir | grep =
echo DEFENSE; DEF=1 bash b.sh 200 81000 corniche_prise_mouettes,corniche_prise_palmes,cedres_prise_manoir | grep =
unset OV; rsync -a --delete copie/src/data/ temoin/src/data/
echo TEMOIN ancien code, donnees actuelles; DEF=1 bash b.sh 120 81000 corniche_prise_mouettes,corniche_prise_palmes temoin | grep "=\|rror"
echo TOUTFIN
