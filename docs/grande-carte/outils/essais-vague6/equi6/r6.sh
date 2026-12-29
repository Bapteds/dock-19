. ./r.sh
r $S "{\"$S\":{\"watch\":{\"frappe\":2,\"cogneur\":1},\"gang\":{\"frappe\":3,\"cogneur\":5,\"docker\":3},\"reinforcement\":{\"cogneur\":2}}}" 200 &
r $G "{\"$G\":{\"watch\":{\"frappe\":1,\"cogneur\":1,\"docker\":1}}}" "200 --decalage 200" &
r $Y "{\"$Y\":{\"watch\":{\"cogneur\":1,\"docker\":2}}}" "200 --decalage 200" &
wait; echo FIN
