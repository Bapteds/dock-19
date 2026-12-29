. ./r.sh
M=corniche_prise_mouettes P=corniche_prise_palmes
r $M,$P "{\"$M\":{\"watch\":{\"soldat\":3},\"gang\":{\"soldat\":5,\"tireur\":1,\"garde_corps\":2},\"reinforcement\":{\"soldat\":3},\"reinforcementWaves\":2},\"$P\":{\"gang\":{\"soldat\":3,\"tireur\":1,\"garde_corps\":2},\"reinforcement\":{\"soldat\":2},\"reinforcementWaves\":2}}" 80 &
r $M,$P "{\"$M\":{\"watch\":{\"soldat\":3},\"gang\":{\"soldat\":4,\"tireur\":2,\"garde_corps\":2},\"reinforcement\":{\"soldat\":2,\"garde_corps\":1},\"reinforcementWaves\":2},\"$P\":{\"watch\":{\"soldat\":1,\"garde_corps\":1,\"tireur\":1},\"gang\":{\"soldat\":4,\"tireur\":1,\"garde_corps\":2},\"reinforcement\":{\"soldat\":2},\"reinforcementWaves\":2}}" 80 &
wait; echo FIN
