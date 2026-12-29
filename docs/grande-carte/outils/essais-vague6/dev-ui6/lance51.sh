cd /private/tmp/claude-501/s/305275674002/scratchpad/dev-ui6; : > sortie51.txt
nohup sh -c 'python3 /Users/baptiste/Desktop/game-solo/tools/tour.py photo node essai51.mjs </dev/null > sortie51.txt 2>&1; echo FIN >> sortie51.txt' >/dev/null 2>&1 &
for i in $(seq 1 80); do grep -q "^FIN" sortie51.txt && break; sleep 1.4; done; tail -n +1 sortie51.txt | cut -c1-600
