cd /Users/baptiste/Desktop/game-solo; T="python3 tools/tour.py controle node"; chk(){ n=$1; shift; "$@" > $BB/k-$n.txt 2>&1; echo "$n sortie $?"; tail -3 $BB/k-$n.txt | cut -c1-300; }
BB=/private/tmp/claude-501/s/305275674002/scratchpad/dev-combat6
D=tools; CORE=tools/check-core.mjs
chk core ${=T} $CORE; chk streets ${=T} $D/check-streets.mjs --strict; chk ponts ${=T} tools/check-ponts.mjs
for q in corniche cedres; do chk vie-$q ${=T} $D/check-vie.mjs --quartier=$q --groupe=renfort; done; chk vie-taxi ${=T} $D/check-vie.mjs --groupe=taxi
chk chase ${=T} tools/chase-bench.mjs fuite --n 40 --modele voiture_a --niveau 1,2
chk save ${=T} $D/check-save.mjs; chk stab ${=T} $D/check-stability.mjs; echo TOUTFINI
