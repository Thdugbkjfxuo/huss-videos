#!/bin/bash
# usage: CALL_KEY=... ./draw.sh N      draws slice N of slices.txt and pushes it to branch swarm-call-N
set -e; cd "$(dirname "$0")"; ROOT=$PWD; N=$1; W=${WORKDIR:-$HOME/call_work}
[ -n "$CALL_KEY" ] && [ -n "$N" ] || { echo "need CALL_KEY and a slice number"; exit 1; }
export CALL_KEY
BV=blender-5.3.1-linux-x64
apt_() { (apt-get update -qq; apt-get install -y -qq xz-utils libegl1 libegl-mesa0 libgl1 libgl1-mesa-dri libxi6 libxxf86vm1 libxfixes3 libxrender1 libsm6 libxkbcommon0) >/tmp/apt.log 2>&1 || true; }
bl_() { [ -x /opt/$BV/blender ] || curl -fsSL --retry 6 --retry-all-errors https://download.blender.org/release/Blender5.3/$BV.tar.xz -o /tmp/b.tar.xz; }
py_() { python3 -c "import numpy,PIL,scipy,cv2,soundfile" 2>/dev/null || pip install -q --break-system-packages numpy pillow scipy opencv-python-headless soundfile; }
un_() { mkdir -p "$W"; cat pkg.enc.* | openssl enc -d -aes-256-cbc -pbkdf2 -pass env:CALL_KEY | tar -xf - -C "$W"; }
apt_ & A=$!; bl_ & B=$!; py_ & C=$!; un_ & D=$!; wait $A; wait $B; wait $C; wait $D
[ -x /opt/$BV/blender ] || tar -xJf /tmp/b.tar.xz -C /opt
echo "8b520af4a02002418184696548e94546  /opt/$BV/blender" | md5sum -c -
printf '#!/bin/sh\nexec /opt/%s/blender --gpu-backend opengl "$@"\n' $BV > /usr/local/bin/blender; chmod +x /usr/local/bin/blender
echo SETUP_DONE $(date -u +%T)
SL=$(sed -n "${N}p" slices.txt); SC=${SL%%:*}; R=${SL##*:}; F=${R%-*}; L=${R#*-}; M=$(( (F+L)/2 ))
cd "$W"; rm -rf "$W/out"; mkdir -p "$W/out"
one() { SEG=$SC python3 bounce/run.py bounce/clips/call1/story.py --fps 24 --res 540x960 --samples 8 --sheet-only --frames $1-$2 --out "$W/out/$3" > "$W/out/$3.log" 2>&1 || true; }
if [ $M -ge $L ]; then one $F $L a; else one $F $M a & one $((M+1)) $L b & wait; fi
python3 - "$W/out" "$SC" "$F" "$L" "$ROOT/slice.tar" <<'P'
import sys,glob,os,io,tarfile
from PIL import Image
o,sc,f,l,dst=sys.argv[1:]; t=tarfile.open(dst,'w'); bad=[]
for n in range(int(f),int(l)+1):
    p=glob.glob(f'{o}/*/frames/{n:04d}.png')
    if not p: bad.append(n); continue
    b=io.BytesIO(); Image.open(p[0]).convert('RGB').save(b,'JPEG',quality=97,subsampling=0)
    i=tarfile.TarInfo(f'{sc}/{n:04d}.jpg'); i.size=b.tell(); b.seek(0); t.addfile(i,b)
t.close()
if bad:
    for q in glob.glob(o+'/*.log'): print(open(q).read()[-1500:])
    sys.exit(f'MISSING FRAMES {bad}')
print('scene',sc,'frames',f,'to',l,'all drawn')
P
cd "$ROOT"; [ -n "$NOPUSH" ] && { echo WORKER_DONE; exit 0; }
openssl enc -aes-256-cbc -pbkdf2 -pass env:CALL_KEY -in slice.tar -out slice.enc
git checkout -q -B swarm-call-$N; git add -f slice.enc
git -c user.name=Claude -c user.email=noreply@anthropic.com commit -qm "Frames for slice $N"
for k in 1 2 3 4 5; do git push -q -f -u origin swarm-call-$N && { echo WORKER_DONE $(date -u +%T); exit 0; }; sleep $((k*4)); done
echo PUSH_FAILED; exit 1
