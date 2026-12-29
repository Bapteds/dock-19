cd /private/tmp/claude-501/s/305275674002/scratchpad/dev-pnj6
(POIDS=${3:-5} zsh lance.sh $2 > $1 2>&1; echo ok >> $1) &
for i in $(seq 33); do grep -q ^ok $1 2>/dev/null && break; sleep 5; done; cat $1
