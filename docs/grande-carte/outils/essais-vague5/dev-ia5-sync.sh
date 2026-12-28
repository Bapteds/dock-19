#!/bin/zsh
# copie stable du jeu ; ai toujours à jour
D=/private/tmp/claude-501/s/305275674002/scratchpad/dev-ia5; P=/Users/baptiste/Desktop/game-solo
mkdir -p $D/jeu/tools
[[ "$1" == tout ]] && rsync -a --delete $P/src/ $D/jeu/src/ && cp $P/tools/check-ville.mjs $D/jeu/tools/ && rsync -a $P/tools/blender/ville $D/jeu/tools/blender/ --include='*.json' --include='*/' --exclude='*' 
rsync -a --delete $P/src/core/ai/ $D/jeu/src/core/ai/
[[ -e $D/jeu/node_modules ]] || ln -s $P/node_modules $D/jeu/node_modules
