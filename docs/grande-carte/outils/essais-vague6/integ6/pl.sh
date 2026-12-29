#!/bin/zsh
# pl.sh sortie a b c d
o=$1; shift; ffmpeg -v error -y -i $1 -i $2 -i $3 -i $4 -filter_complex "[0]scale=960:-1[a];[1]scale=960:-1[b];[2]scale=960:-1[c];[3]scale=960:-1[d];[a][b]hstack[x];[c][d]hstack[y];[x][y]vstack" $o
