cd /private/tmp/claude-501/s/305275674002/scratchpad/equi6; python3 - <<'P'
import sys,json; sys.path.insert(0,'.')
from ajouts import objets
O='/Users/baptiste/Desktop/game-solo/src/data/quartiers/vieille.json'; s=objets(open(O,encoding='utf8').read()); json.loads(s); open('copie/src/data/quartiers/vieille.json','w',encoding='utf8').write(s)
P
