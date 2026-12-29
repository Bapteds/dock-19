cd /private/tmp/claude-501/s/305275674002/scratchpad/dev-ui6; : > sortie53.txt
nohup sh -c 'python3 /Users/baptiste/Desktop/game-solo/tools/tour.py photo node essai53.mjs </dev/null > sortie53.txt 2>&1; echo FIN >> sortie53.txt' >/dev/null 2>&1 &
for i in $(seq 1 78); do grep -q "^FIN" sortie53.txt && break; sleep 1.4; done; tail -n +7 sortie53.txt | cut -c1-600
