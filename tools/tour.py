"""File d'attente commune, photo et Blender. La vraie est dans le dossier temporaire de la session tant qu'il existe : un seul jeu de verrous."""
import os, runpy, sys
VRAI = '/private/tmp/claude-501/s/305275674002/scratchpad/outils/tour.py'
if os.path.exists(VRAI):
    sys.argv[0] = VRAI
    runpy.run_path(VRAI, run_name='__main__')
else:
    os.execvp(sys.argv[2], sys.argv[2:])
