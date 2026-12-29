#!/bin/zsh
cd /private/tmp/claude-501/s/305275674002/scratchpad/integ6
for l in "$@"; do python3 ../outils/tour.py photo ./suite.sh "$l"; done > suite14.txt 2>&1; echo TOUT FINI >> suite14.txt
