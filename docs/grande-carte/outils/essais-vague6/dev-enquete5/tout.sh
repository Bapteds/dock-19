D=/private/tmp/claude-501/s/305275674002/scratchpad/dev-enquete5; cd $D; rm -f t?.json fini
for i in 1 2 3; do SORTIE=$D/t$i.json BASE=$D/mesure/ node n-delais2.mjs 3 > cout$i.out 2>&1 & done; wait
node mini.mjs t1.json t2.json t3.json > mini.out; node ou.mjs t1.json t2.json t3.json >> mini.out; touch fini
