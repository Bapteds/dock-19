#!/bin/zsh
# fe.sh sortie img... (planche 3 colonnes)
o=$1; shift; n=$#; i=(); f=""; l=""; k=0
for x in "$@"; do i+=(-i $x); f+="[$k]scale=640:800[v$k];"; l+="$((k%3*640))_$((k/3*800))|"; k=$((k+1)); done
v=""; for ((j=0;j<n;j++)); do v+="[v$j]"; done
[[ $n == 1 ]] && ffmpeg -v error -y $i -vf scale=1080:-1 $o || ffmpeg -v error -y $i -filter_complex "${f}${v}xstack=inputs=${n}:layout=${l%|}:fill=black" -q:v 3 $o
