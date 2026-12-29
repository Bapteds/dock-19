cd /private/tmp/claude-501/s/305275674002/scratchpad/equi6; K=vieille_prise_poterne
v(){ echo "$1"; OV="{\"$K\":$1}" bash r16.sh ${2:-80} 0 $K | grep "$K"; }
v '{}' 120
v '{"watch":{"garde_corps":4,"tireur":2,"mitrailleur":3},"gang":{"garde_corps":6,"tireur":3,"mitrailleur":5,"doyen":1},"reinforcement":{"garde_corps":3,"mitrailleur":2}}'
v '{"watch":{"garde_corps":5,"tireur":3,"mitrailleur":3},"gang":{"garde_corps":6,"tireur":3,"mitrailleur":5,"doyen":1},"reinforcement":{"garde_corps":4,"mitrailleur":2}}'
echo FIN
