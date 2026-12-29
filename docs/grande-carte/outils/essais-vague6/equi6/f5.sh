cd /private/tmp/claude-501/s/305275674002/scratchpad/equi6
T=affaires_prise_tresor
s(){ echo "$1"; OV="{\"$T\":{$1}}" bash b.sh 160 24000 $T | grep =; }
s '"watch":{"garde_corps":4,"tireur":1,"mitrailleur":1},"gang":{"garde_corps":7,"tireur":2,"mitrailleur":5,"capo":1}'
s '"watch":{"garde_corps":4,"tireur":1,"mitrailleur":2},"gang":{"garde_corps":6,"tireur":2,"mitrailleur":4,"capo":1}'
s '"watch":{"garde_corps":4,"tireur":1,"mitrailleur":1},"gang":{"garde_corps":6,"tireur":2,"mitrailleur":4,"capo":1}'
echo DEFENSE; export DEF=1
echo actuel; bash b.sh 160 25000 $T,vieille_prise_poterne | grep =
s '"gang":{"garde_corps":7,"tireur":2,"mitrailleur":5,"capo":1}'
s '"gang":{"garde_corps":6,"tireur":2,"mitrailleur":4,"capo":1}'
echo TOUTFIN
