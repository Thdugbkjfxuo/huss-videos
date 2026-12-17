import sys, json, soundfile as sf, torch, torchaudio
def _load(p, *a, **k):
    d, sr = sf.read(p, dtype='float32', always_2d=True)
    return torch.from_numpy(d.T.copy()), sr
torchaudio.load = _load
def _save(p, w, sr, *a, **k):
    sf.write(p, w.T.numpy() if hasattr(w,'numpy') else w.T, sr)
torchaudio.save = _save
from f5_tts.api import F5TTS
tts = F5TTS(device='cpu')
jobs = json.load(open(sys.argv[1]))   # [{ref,ref_text,text,out,speed}]
import time
for j in jobs:
    t=time.time()
    tts.infer(ref_file=j['ref'], ref_text=j['ref_text'], gen_text=j['text'], file_wave=j['out'],
              speed=j.get('speed',1.0), nfe_step=j.get('nfe',24), remove_silence=False, seed=j.get('seed',7))
    print('done', j['out'], round(time.time()-t,1), flush=True)
