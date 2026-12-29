#!/bin/zsh
cd /private/tmp/claude-501/s/305275674002/scratchpad/integ6
python3 ../outils/tour.py photo ./suite.sh "$@" > suiteQ.txt 2>&1; echo TOUT FINI >> suiteQ.txt
