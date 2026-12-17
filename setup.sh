#!/bin/bash
# one-time setup on a fresh cloud container (idempotent)
set -x
cd "$(dirname "$0")"
[ -f music/bed.wav ] || { [ -n "$HUSS_KEY" ] || { echo "need HUSS_KEY"; exit 1; }; openssl enc -d -aes-256-cbc -pbkdf2 -pass pass:$HUSS_KEY -in assets.enc | tar -xf -; }
command -v ffmpeg >/dev/null || (apt-get update && apt-get install -y ffmpeg)
apt-get install -y libxi6 libxxf86vm1 libxfixes3 libxrender1 libgl1 libsm6 libxkbcommon0 libegl1 >/dev/null 2>&1 || true
pip install -q bpy==5.3.1 f5-tts==1.2.0 faster-whisper==1.2.1 librosa soundfile "setuptools<81"
pip uninstall -y torchcodec || true
[ -d node_modules/three ] || npm install --no-audit --no-fund
python3 -c "import bpy, f5_tts, faster_whisper; print('deps ok')"
