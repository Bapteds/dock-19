cd /private/tmp/claude-501/s/305275674002/scratchpad/equi6
M=corniche_prise_mouettes P=corniche_prise_palmes D=cedres_prise_manoir
s(){ echo "M $1 | P $2 | D $3"; OV="{\"$M\":{$1},\"$P\":{$2}${3:+,\"$D\":{$3\}}}" bash b.sh 200 111000 $M,$P${3:+,$D} | grep "=\|rr"; }
s '"watch":{"soldat":3},"gang":{"soldat":5,"garde_corps":2}' '"watch":{"soldat":3},"gang":{"soldat":5,"garde_corps":3}' '"watch":{"soldat":3,"garde_corps":1},"gang":{"soldat":6,"tireur":1,"garde_corps":4,"capo":1}'
s '"gang":{"soldat":5,"garde_corps":3}' '"gang":{"soldat":6,"garde_corps":4}' ''
echo DEFENSE; export DEF=1
s '"gang":{"soldat":5,"garde_corps":2}' '"gang":{"soldat":5,"garde_corps":3}' '"gang":{"soldat":6,"tireur":1,"garde_corps":4,"capo":1}'
s '"gang":{"soldat":5,"garde_corps":3}' '"gang":{"soldat":6,"garde_corps":4}' ''
echo TOUTFIN
