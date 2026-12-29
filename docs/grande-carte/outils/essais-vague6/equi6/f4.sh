cd /private/tmp/claude-501/s/305275674002/scratchpad/equi6
T=affaires_prise_tresor
s(){ echo "$1"; OV="{\"$T\":{$1}}" bash b.sh 140 23000 $T | grep =; }
s '"watch":{"garde_corps":4,"mitrailleur":2},"gang":{"garde_corps":7,"tireur":2,"mitrailleur":5,"capo":1}'
s '"watch":{"garde_corps":4,"tireur":1,"mitrailleur":2},"gang":{"garde_corps":7,"tireur":2,"mitrailleur":5,"capo":1}'
s '"watch":{"garde_corps":5,"tireur":1,"mitrailleur":2},"gang":{"garde_corps":7,"tireur":2,"mitrailleur":4,"capo":1}'
s '"watch":{"garde_corps":5,"tireur":1,"mitrailleur":2},"gang":{"garde_corps":8,"tireur":2,"mitrailleur":5,"capo":1}'
echo TOUTFIN
