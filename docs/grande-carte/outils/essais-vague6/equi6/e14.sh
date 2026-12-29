cd /private/tmp/claude-501/s/305275674002/scratchpad/equi6
R=vieille_prise_poterne
bash b.sh 240 9000 $R,fonderies_prise_forges,rue_casino,vieille_prise_tisserands,affaires_prise_change,rue_moulin | grep =
echo variante 4/2/3 + 2/1; OV="{\"$R\":{\"watch\":{\"garde_corps\":4,\"tireur\":2,\"mitrailleur\":3},\"reinforcement\":{\"garde_corps\":2,\"mitrailleur\":1}}}" bash b.sh 240 9000 $R | grep =
echo moulin equipe modeste, apres puis avant; node prises4.mjs --projet $PWD/copie --fils 7 --essais 240 --decalage 9000 --rues rue_moulin | grep "^= "
node prises4.mjs --projet $PWD/temoin --fils 7 --essais 240 --decalage 9000 --rues rue_moulin | grep "^= "
echo TOUTFIN
