#!/bin/zsh
# 在「這一個指令」的範圍內開開發伺服器，跑完就關掉，不留背景行程。
# 用法：tools/with-dev.sh 'node tools/shot.mjs a "demo=0.6&ui=0" 1440 900 3000'
cd "$(dirname "$0")/.." || exit 1
npx vite --host 127.0.0.1 --port 5330 --strictPort >/dev/null 2>&1 &
VP=$!
trap 'kill $VP 2>/dev/null' EXIT
for i in {1..40}; do curl -s -o /dev/null http://127.0.0.1:5330/ && break; sleep 0.5; done
eval "$1"
