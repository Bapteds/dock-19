. ./r.sh
r $G "{\"$G\":{\"watch\":{\"frappe\":1,\"cogneur\":1,\"docker\":1},\"gang\":{\"frappe\":1,\"cogneur\":5,\"docker\":2},\"reinforcement\":{\"cogneur\":2}}}" &
r $G "{\"$G\":{\"watch\":{\"frappe\":1,\"docker\":1},\"gang\":{\"frappe\":2,\"cogneur\":4,\"docker\":3},\"reinforcement\":{\"cogneur\":2}}}" &
r $Y "{\"$Y\":{\"watch\":{\"cogneur\":1,\"docker\":2},\"gang\":{\"frappe\":1,\"cogneur\":4,\"docker\":3,\"chef\":1},\"reinforcement\":{\"cogneur\":2},\"reinforcementWaves\":1}}" &
wait; echo FIN
