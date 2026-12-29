cd /private/tmp/claude-501/s/305275674002/scratchpad/dev-ui6; : > sortie52.txt
export SCENES=0 TRAIN=1; nohup sh -c 'python3 /Users/baptiste/Desktop/game-solo/tools/tour.py photo node essai52.mjs </dev/null > sortie52.txt 2>&1; echo FIN >> sortie52.txt' >/dev/null 2>&1 &
for i in $(seq 1 75); do grep -q "^FIN" sortie52.txt && break; sleep 1.4; done; tail -n +7 sortie52.txt | cut -c1-600
