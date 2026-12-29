. ./r.sh
M=corniche_prise_mouettes P=corniche_prise_palmes
t(){ r $M,$P "$1" 60 & }
t "{\"$M\":{\"zone\":3},\"$P\":{\"zone\":3}}"
t "{\"$M\":{\"reinforcementWaves\":2},\"$P\":{\"reinforcementWaves\":2}}"
wait
t "{\"$M\":{\"zone\":3,\"reinforcementWaves\":2},\"$P\":{\"zone\":3,\"reinforcementWaves\":2}}"
t "{\"marquis\":{\"preferredRangeMult\":0.9}}"
wait; echo FIN
