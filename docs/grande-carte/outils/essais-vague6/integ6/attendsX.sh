#!/bin/zsh
# attendsX.sh <fichier suite> "nom script VAR=.." ...
cd /private/tmp/claude-501/s/305275674002/scratchpad/integ6
f=$1; shift; for l in "$@"; do python3 ../outils/tour.py photo ./suite.sh "$l"; done > $f 2>&1; echo TOUT FINI >> $f
