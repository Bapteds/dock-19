W=/private/tmp/claude-501/s/305275674002/scratchpad/equi6; cd $W
r(){ echo "$2" | cut -c1-200; OV="$2" node prises2.mjs --projet $W/copie --essais ${3:-80} --rues $1 | grep -v "^ "; }
S=terrasses_prise_stade G=terrasses_prise_genets Y=terrasses_prise_cytises
