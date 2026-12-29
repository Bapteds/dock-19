cd /private/tmp/claude-501/s/305275674002/scratchpad/equi6
R=vieille_prise_poterne; G='"gang":{"garde_corps":9,"tireur":3,"mitrailleur":6,"doyen":1}'
t(){ echo "$1"; OV="{\"$R\":{$1,$G}}" bash b.sh 140 6000 $R | grep =; }
t '"watch":{"garde_corps":5,"tireur":2,"mitrailleur":2},"reinforcement":{"garde_corps":2,"mitrailleur":1},"reinforcementWaves":1'
t '"watch":{"garde_corps":4,"tireur":2,"mitrailleur":3},"reinforcement":{"garde_corps":2,"mitrailleur":1},"reinforcementWaves":1'
t '"watch":{"garde_corps":5,"tireur":2,"mitrailleur":3},"reinforcement":{"garde_corps":2},"reinforcementWaves":1'
echo DEFENSE; DEF=1 OV="{\"$R\":{$G}}" bash b.sh 160 7000 $R | grep =
echo TOUTFIN
