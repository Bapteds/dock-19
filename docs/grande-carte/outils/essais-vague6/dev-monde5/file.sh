cd $W/copie
A="$1"; shift
for c in "$@"; do echo "=== $c $(date +%T)"; python3 tools/tour.py controle node tools/check-$c.mjs 2>&1; echo "code $? $(date +%T)"; done > $W/ctl_$A.txt
echo FINI >> $W/ctl_$A.txt
