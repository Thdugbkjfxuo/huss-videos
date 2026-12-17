#!/bin/bash
# ./worker.sh EP1 EP2 ...  : renders each episode and pushes the finished mp4 to the current branch
cd "$(dirname "$0")"
BR=$(git rev-parse --abbrev-ref HEAD)
for EP in "$@"; do
  TAG=$(printf %02d $EP)
  git pull -q --rebase origin "$BR" >/dev/null 2>&1
  ls out_bl/${TAG}_*.mp4 >/dev/null 2>&1 && { echo "skip $TAG (done)"; continue; }
  ./batch_bl.sh $EP
  F=$(ls out_bl/${TAG}_*.mp4 2>/dev/null | head -1)
  [ -n "$F" ] || { echo "FAILED $TAG"; continue; }
  git add "$F" && git commit -qm "video $TAG" 
  for i in 1 2 3 4 5; do git pull -q --rebase origin "$BR" && git push -q origin "HEAD:$BR" && break; sleep $((i*15)); done
  echo "pushed $TAG"
done
echo WORKER_DONE
