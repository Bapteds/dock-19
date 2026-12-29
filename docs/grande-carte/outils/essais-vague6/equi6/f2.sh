cd /private/tmp/claude-501/s/305275674002/scratchpad/equi6
P=vieille_prise_poterne; T=affaires_prise_tresor
s(){ echo "P $1 | T $2"; OV="{\"$P\":{$1},\"$T\":{$2}}" bash b.sh 140 21000 $P,$T | grep =; }
g(){ echo "\"watch\":{\"garde_corps\":$1,\"tireur\":$2,\"mitrailleur\":$3}"; }
s "$(g 4 2 3)" "$(g 4 0 2)"
s "$(g 5 2 2)" "$(g 5 0 1)"
s "$(g 4 2 2)" "$(g 4 1 1)"
echo TOUTFIN
