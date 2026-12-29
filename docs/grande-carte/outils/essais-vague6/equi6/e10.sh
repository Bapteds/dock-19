cd /private/tmp/claude-501/s/305275674002/scratchpad/equi6; D=rue_acacias,rue_moulin,rue_gare,quai_brumes,rue_docks,rue_conteneurs,rue_casino,affaires_prise_change,affaires_prise_tresor,vieille_prise_poterne
echo AVANT; DEF=1 bash b.sh 120 1000 $D temoin | grep =
echo APRES; DEF=1 bash b.sh 120 1000 $D copie | grep =
echo TOUTFIN
