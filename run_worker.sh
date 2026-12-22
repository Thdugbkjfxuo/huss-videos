#!/bin/bash
# usage: HUSS_KEY=... ./run_worker.sh "16,17"   renders those scenes and packs the frames into result.enc.*
set -e
cd "$(dirname "$0")"; ROOT=$PWD; W=${WORKDIR:-$HOME/tse_work}
[ -n "$HUSS_KEY" ] || { echo "need HUSS_KEY"; exit 1; }
BV=blender-5.3.1-linux-x64
if [ ! -x /opt/$BV/blender ]; then
  (apt-get update -qq; apt-get install -y -qq ffmpeg xz-utils libegl1 libegl-mesa0 libgl1 libgl1-mesa-dri libxi6 libxxf86vm1 libxfixes3 libxrender1 libsm6 libxkbcommon0) >/tmp/apt.log 2>&1 || true
  curl -fsSL --retry 4 https://download.blender.org/release/Blender5.3/$BV.tar.xz | tar -xJ -C /opt
fi
echo "8b520af4a02002418184696548e94546  /opt/$BV/blender" | md5sum -c -
printf '#!/bin/sh\nexec /opt/%s/blender --gpu-backend opengl "$@"\n' $BV > /usr/local/bin/blender; chmod +x /usr/local/bin/blender
python3 -c "import numpy,PIL,scipy,cv2,soundfile" 2>/dev/null || pip install -q --break-system-packages numpy pillow scipy opencv-python-headless soundfile
mkdir -p "$W"
[ -f "$W/make_video.py" ] || cat pkg.enc.* | openssl enc -d -aes-256-cbc -pbkdf2 -pass env:HUSS_KEY | tar -xJf - -C "$W"
[ "$1" = "setup" ] && { echo SETUP_DONE; exit 0; }
cd "$W"
# only the render step matters here; joining frames and sound happens on the main computer
python3 bounce/tools/story_render.py bounce/clips/words2 --res 540x960 --samples 8 --jobs 4 --segs "$1" > render.log 2>&1 || true
grep "^segment" render.log
C=$W/bounce/clips/words2
python3 - "$C" "$1" <<'P'
import sys,glob,os,json,importlib.util
from PIL import Image
c,ids=sys.argv[1],[int(x) for x in sys.argv[2].split(',')]
s=importlib.util.spec_from_file_location('story',c+'/story.py');m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
ims=[];bad=0
for i in ids:
    a,b=m.frames_of(m.SEGMENTS[i][1],m.SEGMENTS[i][2]); f=sorted(glob.glob(f'{c}/segs/{i}/frames/*.png'))
    print('scene',i,'frames',len(f),'expected',b-a); bad+=len(f)!=b-a
    os.makedirs(f'{c}/ret/{i}/frames',exist_ok=True)
    for p in f: Image.open(p).convert('RGB').save(f'{c}/ret/{i}/frames/'+os.path.basename(p)[:-4]+'.jpg',quality=97,subsampling=0)
    json.dump(json.load(open(f'{c}/segs/{i}/bake.json')),open(f'{c}/ret/{i}/bake.json','w'))
    ims+=[(i,f[int(len(f)*q)]) for q in (.05,.35,.65,.95)] if f else []
sh=Image.new('RGB',(270*4,480*max(1,len(ids))))
for k,(i,p) in enumerate(ims): sh.paste(Image.open(p).convert('RGB').resize((270,480)),(k%4*270,k//4*480))
sh.save(c+'/check.jpg',quality=88); print('look at',c+'/check.jpg'); sys.exit(1 if bad else 0)
P
rm -f "$ROOT"/result.enc.*
tar -C "$C/ret" -cf - . | openssl enc -aes-256-cbc -pbkdf2 -pass env:HUSS_KEY | split -b 45m - "$ROOT/result.enc."
ls -la "$ROOT"/result.enc.*; echo WORKER_DONE
