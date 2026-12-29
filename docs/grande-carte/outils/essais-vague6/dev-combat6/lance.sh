# lance.sh <vite> <prefixe> <n> : n passages chronométrés
cd $(dirname $0); for i in $(seq 0 $(($3-1))); do SORTIE=$2m$i.json node pas.mjs m-$1.mjs | sed -n '2p;$p' | cut -c1-900; SORTIE=$2c$i.json node pas.mjs c-$1.mjs >/dev/null; done; python3 mini.py $2m $3; python3 mini.py $2c $3 ${4:-40}
