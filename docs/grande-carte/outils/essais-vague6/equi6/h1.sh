cd /private/tmp/claude-501/s/305275674002/scratchpad/equi6
A=corniche_prise_mouettes,corniche_prise_palmes,cedres_prise_ifs,cedres_prise_avenue; C=corniche_prise_voiles,cedres_prise_manoir
ls -d copie >/dev/null; echo PRISE; bash b.sh 150 70000 $A | grep = ; bash b.sh 300 70000 $C | grep =
echo DEFENSE; export DEF=1; bash b.sh 150 70000 $A | grep = ; bash b.sh 300 70000 $C | grep =
echo TOUTFIN
