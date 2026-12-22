#!/bin/bash
# HUSS_KEY=... ./setup_voice.sh   installs the narrator voice tools into ~/voicekit (run after run_worker.sh setup)
set -e; cd "$(dirname "$0")"
pip install -q --break-system-packages f5-tts==1.2.0 faster-whisper==1.2.1 librosa soundfile "setuptools<81"
pip uninstall -y -q --break-system-packages torchcodec 2>/dev/null || true
openssl enc -d -aes-256-cbc -pbkdf2 -pass env:HUSS_KEY -in voice.enc | tar -xf - -C "$HOME"
python3 -c "import f5_tts, faster_whisper; print('VOICE_READY')"
