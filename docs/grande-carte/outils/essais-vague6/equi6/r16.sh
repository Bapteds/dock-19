cd /private/tmp/claude-501/s/305275674002/scratchpad/equi6
node prises2.mjs --projet $PWD/copie --fils 6 --essais ${1:-60} --decalage ${2:-0} --rues ${3:-cedres_prise_ifs,cedres_prise_avenue,cedres_prise_manoir,affaires_prise_notaires,affaires_prise_change,affaires_prise_tresor,vieille_prise_tisserands,vieille_prise_chapelle,vieille_prise_poterne}
echo FIN
