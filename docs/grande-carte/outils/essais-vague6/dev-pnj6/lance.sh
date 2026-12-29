cd /private/tmp/claude-501/s/305275674002/scratchpad/dev-pnj6
rm -f pat-*.txt(N); for b in supermarche restaurant parfums vetements electronique bijoux sport; do node patient.mjs terrasses_grande_galerie ${1:-20} $b > pat-$b.txt 2>&1 & done; wait; cat pat-*.txt | grep -v TOTAL; cat pat-*.txt | awk '/TOTAL/{split($2,a,"/");x+=a[1];y+=a[2]}END{print "TOTAL",x"/"y}'
