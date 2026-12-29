cd /private/tmp/claude-501/s/305275674002/scratchpad/equi6
echo AVANT prises; bash b.sh 80 0 rue_moulin,rue_gare,rue_conteneurs,boulevard_lumiere,rue_casino temoin | grep =
D=rue_acacias,rue_moulin,rue_gare,quai_brumes,rue_docks,rue_conteneurs,rue_casino,affaires_prise_change,affaires_prise_tresor,vieille_prise_poterne
echo AVANT defenses; DEF=1 bash b.sh 80 0 $D temoin | grep =
echo APRES defenses; DEF=1 bash b.sh 80 0 $D copie | grep =
echo TOUTFIN
