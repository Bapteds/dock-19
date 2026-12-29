. ./r.sh
M=corniche_prise_mouettes P=corniche_prise_palmes
r $M,$P "{\"$M\":{\"zone\":5,\"watch\":{\"soldat\":2},\"gang\":{\"soldat\":4,\"garde_corps\":1},\"reinforcementWaves\":2},\"$P\":{\"zone\":4,\"watch\":{\"soldat\":2},\"reinforcementWaves\":2}}" 80 &
r $M,$P "{\"$M\":{\"zone\":4,\"watch\":{\"soldat\":2},\"gang\":{\"soldat\":4,\"garde_corps\":2},\"reinforcementWaves\":1},\"$P\":{\"zone\":4,\"watch\":{\"soldat\":2},\"gang\":{\"soldat\":4,\"tireur\":1,\"garde_corps\":3},\"reinforcementWaves\":2}}" 80 &
wait
r $M "{\"$M\":{\"zone\":4,\"watch\":{\"soldat\":2},\"gang\":{\"soldat\":4,\"tireur\":1,\"garde_corps\":1},\"reinforcementWaves\":2}}" 80
echo FIN
