#!/bin/zsh
cd /private/tmp/claude-501/s/305275674002/scratchpad/dev-ia5
for q in tot tard escalier nu cache; do node scen.mjs $q -v $1 > /private/tmp/claude-501/s/305275674002/scratchpad/dev-monde5/g77/r-$q.txt 2>&1 & done; wait
for q in vagues gang vu nuit hommes tenir voiture; do node scen.mjs $q -v $1 > /private/tmp/claude-501/s/305275674002/scratchpad/dev-monde5/g77/r-$q.txt 2>&1 & done; wait
cat /private/tmp/claude-501/s/305275674002/scratchpad/dev-monde5/g77/r-*.txt | grep -E '^ok|ECHEC|Error|FAUTES' | grep -v '^ok.*sans avancer' | cut -c1-200
