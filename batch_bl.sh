#!/bin/bash
# ./batch_bl.sh EP1 EP2 ...  -> resumable: makes out_bl/NN_Title.mp4 for each EP not already done
cd "$(dirname "$0")"
for EP in "$@"; do
  TAG=$(printf %02d $EP)
  ls out_bl/${TAG}_*.mp4 >/dev/null 2>&1 && { echo "skip $TAG"; continue; }
  echo "=== $TAG start $(date)"
  [ -f ep/ep$TAG.json ] || python3 audio2.py $EP > logs/audio_$TAG.log 2>&1 || { echo "audio fail $TAG"; continue; }
  NS=$(python3 -c "import json;print(len(json.load(open('ep/ep$TAG.json'))['shots']))")
  NG=$(ls bl/ep$TAG/*.glb 2>/dev/null | wc -l)
  [ "$NG" -ge "$NS" ] && [ -f bl/ep$TAG/meta.json ] || node exp.cjs $EP $((8800+EP)) > logs/exp_$TAG.log 2>&1
  NF=$(python3 -c "import json,math;print(math.ceil(json.load(open('ep/ep$TAG.json'))['total']*24))")
  NO=$(ls ov_$TAG 2>/dev/null | wc -l)
  [ "$NO" -ge "$NF" ] || node ovr.cjs $EP $((9800+EP)) > logs/ov_$TAG.log 2>&1
  python3 bl_render.py $EP > logs/bl_$TAG.log 2>&1
  NR=$(ls bl/ep$TAG/fr/*.jpg 2>/dev/null | wc -l)
  [ "$NR" -ge "$NF" ] || { echo "render incomplete $TAG $NR/$NF"; continue; }
  TITLE=$(python3 -c "import json;print(json.load(open('stories.json'))[$EP]['title'].replace(' ','_'))")
  ffmpeg -v error -y -framerate 24 -i bl/ep$TAG/fr/f%05d.jpg -framerate 24 -i ov_$TAG/o%05d.png -i ep/ep$TAG.wav \
   -filter_complex "[0:v]scale=1080:1920:flags=lanczos[b];[1:v]scale=1080:1920:flags=lanczos[o];[b][o]overlay=format=auto,format=yuv420p[v]" \
   -map "[v]" -map 2:a -c:v libx264 -preset medium -crf 18 -c:a aac -b:a 192k -shortest -movflags +faststart out_bl/.tmp_${TAG}.mp4 \
   && mv out_bl/.tmp_${TAG}.mp4 out_bl/${TAG}_${TITLE}.mp4 && rm -rf ov_$TAG bl/ep$TAG/fr bl/ep$TAG/*.glb
  echo "=== $TAG done $(date)"
done
echo ALLDONE
