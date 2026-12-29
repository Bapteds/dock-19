cd /private/tmp/claude-501/s/305275674002/scratchpad/equi6
T=affaires_prise_tresor
s(){ echo "$1"; OV="{\"$T\":{$1}}" bash b.sh 160 26000 $T | grep =; }
s '"watch":{"garde_corps":4,"tireur":2,"mitrailleur":1}'
s '"watch":{"garde_corps":3,"tireur":2,"mitrailleur":1}'
s '"watch":{"garde_corps":3,"tireur":2,"mitrailleur":2}'
s '"watch":{"garde_corps":4,"tireur":2}'
echo TOUTFIN
