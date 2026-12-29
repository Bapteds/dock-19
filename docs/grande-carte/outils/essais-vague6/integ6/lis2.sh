#!/bin/zsh
cd /private/tmp/claude-501/s/305275674002/scratchpad/integ6
grep -n "REPERE\|VOITURE {\|^    \[\|TRAJET\|PAS LENTS\|PERF\|RESULTAT\|fautes\|Prise de rue\|envoient\|alerte est\|Renforts\|TOMBE\|street_cap\|street_def\|ORDRE\|ETIQ\|ERREUR\|COUPE\|CONTOURNEM" $1.txt | cut -c1-${2:-900}; ls $1 | tr '\n' ' '
