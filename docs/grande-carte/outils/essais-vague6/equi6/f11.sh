cd /private/tmp/claude-501/s/305275674002/scratchpad/equi6
T=vieille_prise_poterne
s(){ echo "$1"; OV="{\"$T\":{$1}}" bash b.sh 300 $2 $T | grep =; }
s '"watch":{"garde_corps":5,"tireur":2,"mitrailleur":1}' 50000
s '"watch":{"garde_corps":4,"tireur":2,"mitrailleur":3}' 50000
echo TOUTFIN
