. ./r.sh
r $G "{\"$G\":{\"watch\":{\"frappe\":1,\"cogneur\":1,\"docker\":1},\"gang\":{\"frappe\":2,\"cogneur\":4,\"docker\":3},\"reinforcement\":{\"cogneur\":1,\"docker\":1}}}" &
r $Y "{\"$Y\":{\"watch\":{\"cogneur\":1,\"docker\":2},\"gang\":{\"frappe\":2,\"cogneur\":4,\"docker\":3,\"chef\":1},\"reinforcement\":{\"cogneur\":1,\"docker\":1},\"reinforcementWaves\":1}}" &
r $Y "{\"$Y\":{\"watch\":{\"cogneur\":1,\"docker\":2},\"gang\":{\"frappe\":1,\"cogneur\":5,\"docker\":3,\"chef\":1},\"reinforcement\":{\"cogneur\":1,\"docker\":1},\"reinforcementWaves\":2}}" &
r $S "{\"$S\":{\"watch\":{\"frappe\":2,\"cogneur\":1},\"gang\":{\"frappe\":3,\"cogneur\":5,\"docker\":2},\"reinforcement\":{\"cogneur\":2}}}" &
wait; echo FIN
