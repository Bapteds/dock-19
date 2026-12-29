. ./r.sh
M=corniche_prise_mouettes P=corniche_prise_palmes V=corniche_prise_voiles F=fonderies_prise_forges
r $M,$P "{\"$M\":{\"watch\":{\"soldat\":2},\"gang\":{\"soldat\":6,\"tireur\":1,\"garde_corps\":2},\"reinforcementWaves\":2},\"$P\":{\"watch\":{\"soldat\":2},\"gang\":{\"soldat\":5,\"tireur\":1,\"garde_corps\":3},\"reinforcementWaves\":2}}" 60 &
r $M,$P "{\"$M\":{\"watch\":{\"soldat\":2},\"gang\":{\"soldat\":5,\"tireur\":1,\"garde_corps\":2},\"reinforcement\":{\"soldat\":3},\"reinforcementWaves\":2},\"$P\":{\"watch\":{\"soldat\":1,\"garde_corps\":1},\"gang\":{\"soldat\":4,\"tireur\":1,\"garde_corps\":3},\"reinforcement\":{\"soldat\":2,\"garde_corps\":1},\"reinforcementWaves\":2}}" 60 &
wait
r $V,$F "{\"$V\":{\"reinforcementWaves\":2},\"$F\":{\"gang\":{\"frappe\":1,\"cogneur\":5,\"docker\":5,\"contremaitre\":1}}}" 100
echo FIN
