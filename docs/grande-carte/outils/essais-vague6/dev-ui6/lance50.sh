cd /private/tmp/claude-501/s/305275674002/scratchpad/dev-ui6; : > sortie50.txt
nohup sh -c 'python3 /Users/baptiste/Desktop/game-solo/tools/tour.py photo node essai50.mjs </dev/null > sortie50.txt 2>&1; echo FIN >> sortie50.txt' >/dev/null 2>&1 &
for i in $(seq 1 80); do grep -q "^FIN" sortie50.txt && break; sleep 1.4; done; tail -n +7 sortie50.txt | cut -c1-600
