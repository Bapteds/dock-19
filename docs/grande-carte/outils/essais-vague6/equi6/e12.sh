cd /private/tmp/claude-501/s/305275674002/scratchpad/equi6
R=vieille_prise_poterne
t(){ echo "$1"; OV="{\"$R\":$1}" bash b.sh 120 5000 $R | grep =; DEF=1 OV="{\"$R\":$1}" bash b.sh 120 1000 $R | grep =; }
t '{"watch":{"garde_corps":4,"tireur":2,"mitrailleur":2},"gang":{"garde_corps":9,"tireur":3,"mitrailleur":6,"doyen":1},"reinforcement":{"garde_corps":2,"mitrailleur":1},"reinforcementWaves":1}'
t '{"watch":{"garde_corps":4,"tireur":2,"mitrailleur":2},"gang":{"garde_corps":7,"tireur":4,"mitrailleur":6,"doyen":1},"reinforcement":{"garde_corps":2,"mitrailleur":1},"reinforcementWaves":1}'
t '{"watch":{"garde_corps":3,"tireur":2,"mitrailleur":2},"gang":{"garde_corps":10,"tireur":3,"mitrailleur":6,"doyen":1},"reinforcement":{"garde_corps":2,"mitrailleur":1},"reinforcementWaves":1}'
echo TOUTFIN
