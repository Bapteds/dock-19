#!/bin/zsh
cd /private/tmp/claude-501/s/305275674002/scratchpad/integ6
for l in "$@"; do python3 ../outils/tour.py photo ./suite.sh "$l"; done > suite12.txt 2>&1; echo TOUT FINI >> suite12.txt
