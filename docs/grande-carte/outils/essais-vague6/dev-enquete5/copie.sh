# Copie saine du projet : attend que tsc passe et que la copie se charge. bash copie.sh <dossier>
D=/private/tmp/claude-501/s/305275674002/scratchpad/dev-enquete5; cd /Users/baptiste/Desktop/game-solo
for i in 1 2 3 4 5; do rm -rf $1; mkdir -p $1/src; cp -R src/core src/data $1/src/; cp *.json $1/; if BASE=$1/ node -e "import('$D/charge.mjs').then(m=>m.charge()).then(()=>process.exit(0),()=>process.exit(1))" 2>/dev/null; then echo copie saine; exit 0; fi; sleep 20; done; echo copie cassée; exit 1
