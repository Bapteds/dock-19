"""python3 tools/tour.py <photo|controle|blender> <commande...> : attend son tour.
Une photo, deux controles et trois Blender a la fois. Le verrou se libere tout seul a la fin. Arret apres 8 minutes."""
import fcntl, os, signal, subprocess, sys, tempfile, time
if len(sys.argv) < 3: sys.exit(__doc__)
kind, cmd = sys.argv[1], sys.argv[2:]
d = os.path.join(tempfile.gettempdir(), 'dock19-tours'); os.makedirs(d, exist_ok=True)
files = [open(os.path.join(d, f'{kind}{i}'), 'w') for i in range({'blender': 3, 'controle': 2}.get(kind, 1))]
while True:
    for f in files:
        try: fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError: continue
        pr = subprocess.Popen(cmd, start_new_session=True)
        try: code = pr.wait(timeout=480)
        except subprocess.TimeoutExpired:
            os.killpg(pr.pid, signal.SIGTERM); print('tour.py : arrete apres 8 minutes, relance'); code = 124
        sys.exit(code)
    time.sleep(2)
