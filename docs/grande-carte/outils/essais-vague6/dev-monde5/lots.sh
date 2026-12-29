cd $1; L=$(node -e "const h=JSON.parse(require('fs').readFileSync('src/data/homes.json')).houses.map(x=>x.id);const n=6;for(let k=0;k<n;k++)console.log(h.filter((_,i)=>i%n===k).join())")
k=0; for l in ${(f)L}; do k=$((k+1)); node tools/check-maisons.mjs --maison=$l > $2_$k.txt 2>&1 & done; wait
for f in $2_*.txt; do awk '/^---/{m=$2} /ECHEC|Error/{print m": "$0}' $f; done | cut -c1-330; cat $2_*.txt | grep -c "^---"; cat $2_*.txt | grep -c "^ok"
