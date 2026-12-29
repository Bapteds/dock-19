. ./r.sh
M=corniche_prise_mouettes P=corniche_prise_palmes
r $M,$P "{\"$M\":{\"zone\":5,\"reinforcementWaves\":1},\"$P\":{\"zone\":4,\"reinforcementWaves\":1}}" 80 &
r $M,$P "{\"$M\":{\"zone\":5,\"reinforcementWaves\":2},\"$P\":{\"zone\":4,\"reinforcementWaves\":2}}" 80 &
wait
r $M,$P "{\"$M\":{\"zone\":7,\"watch\":{\"soldat\":2},\"reinforcementWaves\":2},\"$P\":{\"zone\":6,\"watch\":{\"soldat\":2},\"reinforcementWaves\":2}}" 80
echo FIN
