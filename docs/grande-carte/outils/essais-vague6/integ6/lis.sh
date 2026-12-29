#!/bin/zsh
cd /private/tmp/claude-501/s/305275674002/scratchpad/integ6
grep -n "compte\|VOITURE\|^    \[\|ETIQUETTE\|PANNEAU\|QUI M\|CHEF \|ORDRE\|A L'ECRAN\|PAS LENTS\|TOMBE\|PIRE M\|PERF\|RESULTAT\|fautes\|ERREUR\|COUPE\|CONTOURNEM\|BALLES" $1.txt | grep -v "Jalon\|Paie imp" | cut -c1-${2:-700}
