B=$(dirname $0); R=/Users/baptiste/Desktop/game-solo; T="python3 $R/tools/tour.py controle node"; cd $B/svB
c(){ n=$1; shift; ${=T} "$@" > $B/z-$n.txt 2>&1; echo "$n sortie $?"; }
c core tools/check-core.mjs &
c streets tools/check-streets.mjs --strict &
c ponts tools/check-ponts.mjs &
c save tools/check-save.mjs &
c chaseB tools/chase-bench.mjs fuite --n 40 --modele voiture_a --src $B/svB &
c chaseA tools/chase-bench.mjs fuite --n 40 --modele voiture_a --src $B/svA &
c vieC tools/check-vie.mjs --quartier=corniche --groupe=renfort &
c vieD tools/check-vie.mjs --quartier=cedres --groupe=renfort &
c taxi tools/check-vie.mjs --groupe=taxi &
wait; echo CTLFINI
