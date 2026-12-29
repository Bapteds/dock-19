. ./r.sh
A=fonderies_prise_fret B=fonderies_prise_fourneaux M=corniche_prise_mouettes P=corniche_prise_palmes
r $A "{\"$A\":{\"watch\":{\"frappe\":1,\"cogneur\":1,\"docker\":2},\"gang\":{\"frappe\":2,\"cogneur\":4,\"docker\":4}}}" &
r $B "{\"$B\":{\"watch\":{\"frappe\":2,\"cogneur\":1,\"docker\":2},\"gang\":{\"frappe\":3,\"cogneur\":5,\"docker\":5}}}" &
wait
r $B "{\"$B\":{\"watch\":{\"frappe\":2,\"docker\":3},\"gang\":{\"frappe\":3,\"cogneur\":4,\"docker\":6},\"reinforcement\":{\"cogneur\":1,\"docker\":2}}}" &
r $M "{\"$M\":{\"watch\":{\"soldat\":3},\"gang\":{\"soldat\":5,\"tireur\":1,\"garde_corps\":2}}}" &
wait
r $P "{\"$P\":{\"watch\":{\"soldat\":3},\"gang\":{\"soldat\":5,\"tireur\":1,\"garde_corps\":2}}}" &
r $M "{\"$M\":{\"watch\":{\"soldat\":4},\"gang\":{\"soldat\":6,\"tireur\":1,\"garde_corps\":1}}}" &
wait; echo FIN
