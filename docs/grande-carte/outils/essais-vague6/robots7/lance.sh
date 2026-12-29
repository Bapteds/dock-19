# lance.sh graine jours dossier
cd /Users/baptiste/Desktop/game-solo; ROBOT_CORE=${CORE:-$W/core.mjs} nice node --expose-gc tools/robots/joueur.mjs $1 $2 $3 > $3.out 2>&1; echo FIN >> $3.out
