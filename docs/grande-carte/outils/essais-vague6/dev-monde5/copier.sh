cd /Users/baptiste/Desktop/game-solo; T=/private/tmp/claude-501/s/305275674002/scratchpad/dev-monde5/copie
rsync -a --delete src tools $T/; cd $T; find src -name '*.neuf' | while read f; do mv $f ${f%.neuf}; done
