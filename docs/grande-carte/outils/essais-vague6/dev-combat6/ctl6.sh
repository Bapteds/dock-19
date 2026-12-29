B=/private/tmp/claude-501/s/305275674002/scratchpad/dev-combat6; T="python3 /Users/baptiste/Desktop/game-solo/tools/tour.py controle node"; cd $B/svB
c(){ n=$1; shift; ${=T} "$@" > $B/y-$n.txt 2>&1; echo "$n sortie $?"; }
c core tools/check-core.mjs & c streets tools/check-streets.mjs --strict &
for v in A B; do c chase$v tools/chase-bench.mjs fuite --n 40 --modele voiture_a --src $B/sv$v & done
for v in A B; do (cd $B; node pas.mjs n-sv$v.mjs > y-pas$v.txt 2>&1; echo "pas $v") & done
wait; echo CTLFINI
