#!/bin/bash
# usage: HUSS_KEY=... ./run_clip.sh <clip> "4,5"   draws those scenes of a clip with the newest tool version (update.enc)
set -e; cd "$(dirname "$0")"; ROOT=$PWD; W=${WORKDIR:-$HOME/tse_work}; CLIP=$1; SEGS=$2
[ -n "$HUSS_KEY" ] || { echo "need HUSS_KEY"; exit 1; }
[ -x /usr/local/bin/blender ] && [ -f "$W/make_video.py" ] || ./run_worker.sh setup
[ -n "$KEEP_LOCAL" ] || openssl enc -d -aes-256-cbc -pbkdf2 -pass env:HUSS_KEY -in update.enc | tar -xf - -C "$W"
C=$W/bounce/clips/$CLIP; cd "$W"
[ -d "$C/ret" ] && mv "$C/ret" "$C/ret_old_$(date +%s)"
python3 bounce/tools/story_render.py "bounce/clips/$CLIP" --res 540x960 --samples 8 --jobs 4 --segs "$SEGS" > render.log 2>&1 || true
grep "^segment" render.log
python3 - "$C" "$SEGS" <<'P'
import sys,glob,os,json,importlib.util
from PIL import Image
c,ids=sys.argv[1],[int(x) for x in sys.argv[2].split(',')]
s=importlib.util.spec_from_file_location('story',c+'/story.py');m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
bad=0;sh=Image.new('RGB',(200*8,356*len(ids)))
for r,i in enumerate(ids):
    a,b=m.frames_of(m.SEGMENTS[i][1],m.SEGMENTS[i][2]); f=sorted(glob.glob(f'{c}/segs/{i}/frames/*.png'))
    print('scene',i,'frames',len(f),'expected',b-a); bad+=len(f)!=b-a
    os.makedirs(f'{c}/ret/{i}/frames',exist_ok=True)
    for p in f: Image.open(p).convert('RGB').save(f'{c}/ret/{i}/frames/'+os.path.basename(p)[:-4]+'.jpg',quality=97,subsampling=0)
    json.dump(json.load(open(f'{c}/segs/{i}/bake.json')),open(f'{c}/ret/{i}/bake.json','w'))
    for k in range(8 if f else 0): sh.paste(Image.open(f[int((len(f)-1)*k/7)]).convert('RGB').resize((200,356)),(k*200,r*356))
sh.save(c+'/check.jpg',quality=88); print('look at',c+'/check.jpg'); sys.exit(1 if bad else 0)
P
echo "$CLIP" > "$C/ret/CLIP"
rm -f "$ROOT"/result.enc.*
tar -C "$C/ret" -cf - . | openssl enc -aes-256-cbc -pbkdf2 -pass env:HUSS_KEY | split -b 45m - "$ROOT/result.enc."
ls -la "$ROOT"/result.enc.*; echo WORKER_DONE
