#!/bin/zsh
# suite.sh "nom script VAR=.." "..." : plusieurs parties dans un seul tour (8 min au plus)
cd /private/tmp/claude-501/s/305275674002/scratchpad/integ6
for l in "$@"; do a=(${=l}); n=$a[1]; s=$a[2]; env NOM=$n $a[3,-1] node $s > $n.txt 2>&1; echo "fini $n"; done
