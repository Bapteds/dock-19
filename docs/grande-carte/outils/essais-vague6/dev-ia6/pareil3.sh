D=/private/tmp/claude-501/s/305275674002/scratchpad/dev-ia6; cd $D; mkdir -p p
R=${2}
N=${1:-12}
node pareil.mjs --projet $D/ref --essais $N --rues $R --tout p/a$3 > p/a$3.txt
node pareil.mjs --projet $D/jeu --essais $N --rues $R --tout p/b$3 > p/b$3.txt
python3 - $R <<'P'
import json,sys
ok=bad=0
for r in sys.argv[1].split(','):
    A={x['g']:x for x in json.load(open(f'p/a$3-{r}.json'))};B={x['g']:x for x in json.load(open(f'p/b$3-{r}.json'))}
    for g in A:
        same=(A[g]['T']['h'],A[g]['T']['pas'],A[g]['t'])==(B[g]['T']['h'],B[g]['T']['pas'],B[g]['t'])
        ok+=same; bad+=not same
        if not same: print(r,g,A[g]['gagne'],B[g]['gagne'],A[g]['T']['pas'],B[g]['T']['pas'])
print('identiques',ok,'differents',bad)
P
