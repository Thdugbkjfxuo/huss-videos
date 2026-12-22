#!/bin/bash
# usage: HUSS_KEY=... ./redo.sh "0,3"   applies the drawing fix (tags follow heads), then draws those scenes again
set -e; cd "$(dirname "$0")"; W=${WORKDIR:-$HOME/tse_work}
openssl enc -d -aes-256-cbc -pbkdf2 -pass env:HUSS_KEY -in fix1.enc | tar -xf - -C "$W"
grep -q "one key per frame, like the rigs" "$W/bounce/render/blender_render.py" && echo FIX_APPLIED
[ -d "$W/bounce/clips/words2/ret" ] && mv "$W/bounce/clips/words2/ret" "$W/bounce/clips/words2/ret_old_$(date +%s)"
exec ./run_worker.sh "$1"
