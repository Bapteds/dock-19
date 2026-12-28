#!/bin/zsh
cd /private/tmp/claude-501/s/305275674002/scratchpad/dev-ia5
for q in tot tard escalier nu cache; do node scen.mjs $q -v $1 > r-$q.txt 2>&1 & done; wait
for q in vagues gang vu nuit hommes tenir voiture; do node scen.mjs $q -v $1 > r-$q.txt 2>&1 & done; wait
grep -hE "^ok|ECHEC|Error|^[0-9]" r-{tot,tard,escalier,nu,cache,vagues,gang,vu,nuit,hommes,tenir,voiture}.txt | grep -v '^ok.*sans avancer' | cut -c1-200
