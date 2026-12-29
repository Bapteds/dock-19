D=/private/tmp/claude-501/s/305275674002/scratchpad/dev-enquete5; cd $D; rm -f fini2; export BASE=$D/sain/
node n-delais.mjs 10 > f-delais.out 2>&1 &
node n-epave.mjs > f-epave.out 2>&1 &
node n-vol.mjs > f-vol.out 2>&1 &
wait; touch fini2
