B=$(dirname $0); R=/Users/baptiste/Desktop/game-solo; T="python3 $R/tools/tour.py controle node"
for v in A B; do cd $B/sv$v; O=$B/q$v
 ${=T} $B/sv$v/tools/check-partout.mjs > $O-partout.txt 2>&1; echo "$v partout $?"
 ${=T} $B/sv$v/tools/check-streets.mjs --strict > $O-streets.txt 2>&1; echo "$v streets $?"
 ${=T} $B/sv$v/tools/check-save.mjs > $O-save.txt 2>&1; echo "$v save $?"
 cd $R; ${=T} tools/chase-bench.mjs fuite --n 40 --modele voiture_a --src $B/sv$v > $O-chase.txt 2>&1; echo "$v chase $?"
done; echo CTLFINI
