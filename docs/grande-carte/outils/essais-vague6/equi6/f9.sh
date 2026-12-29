cd /private/tmp/claude-501/s/305275674002/scratchpad/equi6
T=affaires_prise_tresor
s(){ echo "$1"; OV="{\"$T\":{$1}}" bash b.sh 300 31000 $T | grep =; }
s '"watch":{"garde_corps":3,"tireur":2},"reinforcement":{"garde_corps":2},"reinforcementWaves":1'
s '"watch":{"garde_corps":4,"tireur":1,"mitrailleur":3}'
s '"watch":{"garde_corps":3,"tireur":1,"mitrailleur":3}'
s '"watch":{"garde_corps":2,"tireur":1,"mitrailleur":2}'
echo TOUTFIN
