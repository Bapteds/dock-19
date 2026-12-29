. ./r.sh
M=corniche_prise_mouettes P=corniche_prise_palmes F=fonderies_prise_forges
r $M,$P "{\"$M\":{\"gang\":{\"soldat\":5,\"tireur\":1,\"garde_corps\":2}},\"$P\":{\"gang\":{\"soldat\":5,\"tireur\":1,\"garde_corps\":3}}}" "160 --decalage 500" &
r $M,$P "{\"$M\":{\"zone\":1,\"gang\":{\"soldat\":5,\"tireur\":1,\"garde_corps\":2}},\"$P\":{\"zone\":1,\"gang\":{\"soldat\":4,\"tireur\":1,\"garde_corps\":3}}}" "160 --decalage 500" &
r $F "{\"$F\":{\"gang\":{\"frappe\":1,\"cogneur\":4,\"docker\":6,\"contremaitre\":1}}}" "160 --decalage 500" &
wait; echo FIN
