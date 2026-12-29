cd /private/tmp/claude-501/s/305275674002/scratchpad/dev-ui6; : > sortie54.txt
nohup sh -c 'python3 /Users/baptiste/Desktop/game-solo/tools/tour.py photo node essai54.mjs </dev/null > sortie54.txt 2>&1; echo FIN >> sortie54.txt' >/dev/null 2>&1 &
for i in $(seq 1 78); do grep -q "^FIN" sortie54.txt && break; sleep 1.4; done; tail -n +7 sortie54.txt | cut -c1-600
