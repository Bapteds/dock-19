cd /private/tmp/claude-501/s/305275674002/scratchpad/dev-ui6; : > sortie55.txt
nohup sh -c 'python3 /Users/baptiste/Desktop/game-solo/tools/tour.py photo node essai55.mjs </dev/null > sortie55.txt 2>&1; echo FIN >> sortie55.txt' >/dev/null 2>&1 &
for i in $(seq 1 76); do grep -q "^FIN" sortie55.txt && break; sleep 1.4; done; tail -n +7 sortie55.txt | cut -c1-600
