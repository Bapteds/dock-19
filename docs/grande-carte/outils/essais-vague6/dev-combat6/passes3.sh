cd $(dirname $0); zsh controles.sh > controles3.txt 2>&1
node batir-pas.mjs viteR; node batir-pas.mjs viteF; ls -la m-viteR.mjs c-viteR.mjs m-viteF.mjs c-viteF.mjs
for i in 0 1 2; do for v in R F; do for k in m c; do SORTIE=w$v$k$i.json python3 /Users/baptiste/Desktop/game-solo/tools/tour.py controle node pas.mjs $k-vite$v.mjs | sed -n '2p;$p' | cut -c1-160; done; done; done
for v in R F; do python3 mini.py w${v}m 3; done; python3 mini.py wFc 3 12; sed "s/('v0c','v1c')/('wRc','wFc')/" fonc.py > fonc3.py; python3 fonc3.py; echo MESUREFINIE
