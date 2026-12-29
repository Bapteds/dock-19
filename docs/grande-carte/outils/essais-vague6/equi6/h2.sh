cd /private/tmp/claude-501/s/305275674002/scratchpad/equi6
export OV='{"corniche_prise_mouettes":{"gang":{"soldat":5,"tireur":1,"garde_corps":1},"reinforcement":{"soldat":3}},"corniche_prise_palmes":{"gang":{"soldat":4,"tireur":1,"garde_corps":3},"reinforcement":{"soldat":3}},"corniche_prise_voiles":{"reinforcement":{"soldat":3}},"cedres_prise_avenue":{"watch":{"soldat":3,"tireur":1,"garde_corps":1}},"cedres_prise_manoir":{"watch":{"soldat":3,"tireur":1,"garde_corps":1}}}'
bash b.sh 200 80000 corniche_prise_mouettes,corniche_prise_palmes,corniche_prise_voiles,cedres_prise_avenue,cedres_prise_manoir | grep =
echo DEFENSE; DEF=1 bash b.sh 200 80000 corniche_prise_mouettes,corniche_prise_palmes | grep =
echo TOUTFIN
