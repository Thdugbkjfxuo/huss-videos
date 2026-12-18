"""Per-episode voice, word timings, shot timings, mouth envelope and full mix.
usage: python3 audio2.py EP   (EP is 0-based index into stories.json)"""
import json, subprocess, wave, re, os, sys, hashlib
import numpy as np

EP = int(sys.argv[1])
ST = json.load(open('stories.json'))[EP]
SR = 44100
FPS = 24
os.makedirs('vo', exist_ok=True); os.makedirs('ep', exist_ok=True)


def read_wav(path):
    with wave.open(path) as w:
        sr = w.getframerate(); ch = w.getnchannels()
        x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
    if ch == 2: x = x.reshape(-1, 2).mean(1)
    if sr != SR:
        n = int(len(x) * SR / sr)
        x = np.interp(np.linspace(0, len(x) - 1, n), np.arange(len(x)), x)
    return x


def write_wav(path, x):
    x = np.clip(x, -1, 1)
    if x.ndim == 1: x = np.stack([x, x], 1)
    with wave.open(path, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((x * 32767).astype(np.int16).tobytes())


REF = 'vref/ref1.wav'
REF_TEXT = "In this town, when you turn twelve, the doorman makes you pick a door. The red door gives you anything you wish for. Nobody who opens the grey door is ever seen again. So every kid picks red."
def vpath(text):
    return 'vo/c_' + hashlib.md5(('clone1|0.82|' + text).encode()).hexdigest()[:12] + '.wav'
def tts_batch(texts):
    jobs = [{'ref': REF, 'ref_text': REF_TEXT, 'text': t, 'out': vpath(t), 'speed': 0.82, 'nfe': 24} for t in texts if not os.path.exists(vpath(t))]
    if jobs:
        json.dump(jobs, open(f'vo/jobs_{EP}.json', 'w'))
        subprocess.run(['python3', 'f5.py', f'vo/jobs_{EP}.json'], check=True)
CLIPRE = re.compile(r'^\{clip:([^}]+)\}\s*(.*)$')
def tts(text, voice=None):
    m = CLIPRE.match(text)
    return read_wav(m.group(1)) if m else read_wav(vpath(text))


def trim(x, thr=0.012):
    idx = np.where(np.abs(x) > thr)[0]
    return x[max(0, idx[0] - 300): idx[-1] + 600]


# ---------- voice ----------
tts_batch([l[0] for l in ST['lines'] if not l[0].startswith('{clip:')])
from faster_whisper import WhisperModel
WM = WhisperModel('small.en', device='cpu', compute_type='int8')
segs = []
t = 0.35
for li, (say, *shots) in enumerate(ST['lines']):
    x = trim(tts(say))
    x = x / (np.max(np.abs(x)) + 1e-6) * 0.9
    segs.append((t, x, say, shots))
    t += len(x) / SR + 0.38
TOTAL = t + 0.9
N = int(SR * TOTAL)
voice = np.zeros(N)
words, shots_out = [], []
for li, (st, x, say, shots) in enumerate(segs):
    voice[int(st * SR): int(st * SR) + len(x)] += x
    dur = len(x) / SR
    cm = CLIPRE.match(say)
    if cm:
        say = cm.group(2)
        words.append({'w': say.strip('.!'), 's': round(st + 0.02, 3), 'e': round(st + dur, 3), 'line': li})
        s0 = 0.0 if li == 0 else st - 0.06
        s1 = (segs[li + 1][0] - 0.06) if li + 1 < len(segs) else TOTAL
        n = len(shots)
        for k, sh in enumerate(shots):
            shots_out.append({'s': round(s0 + (s1 - s0) * k / n, 3), 'e': round(s0 + (s1 - s0) * (k + 1) / n, 3), 'spec': sh, 'line': li})
        continue
    toks = say.split()
    wts = [max(2, len(re.sub(r"[^A-Za-z0-9]", '', w))) + 1.6 + (3.2 if re.search(r'[,.?!]$', w) else 0) for w in toks]
    tot = sum(wts); c = 0.03
    ww = []
    try:
        y16 = np.interp(np.arange(0, len(x), SR / 16000), np.arange(len(x)), x).astype(np.float32)
        ww = [w for sg in WM.transcribe(y16, word_timestamps=True, language='en')[0] for w in sg.words]
    except Exception as e: print('whisper fail', e)
    if len(ww) == len(toks):
        for w, wv in zip(toks, ww):
            words.append({'w': re.sub(r'^[^A-Za-z0-9$#]+|[^A-Za-z0-9%$+#]+$', '', w), 's': round(st + wv.start, 3), 'e': round(st + wv.end, 3), 'line': li})
        toks = []
    else: print('line', li, 'word mismatch', len(ww), len(toks))
    for w, wt in zip(toks, wts):
        d = (dur - 0.08) * wt / tot
        words.append({'w': re.sub(r'^[^A-Za-z0-9$#]+|[^A-Za-z0-9%$+#]+$', '', w), 's': round(st + c, 3), 'e': round(st + c + d * 0.92, 3), 'line': li})
        c += d
    # shot boundaries: split [line start, next line start) by shot count
    s0 = 0.0 if li == 0 else st - 0.06
    s1 = (segs[li + 1][0] - 0.06) if li + 1 < len(segs) else TOTAL
    n = len(shots)
    for k, sh in enumerate(shots):
        shots_out.append({'s': round(s0 + (s1 - s0) * k / n, 3), 'e': round(s0 + (s1 - s0) * (k + 1) / n, 3), 'spec': sh, 'line': li})

hop = SR // FPS
nf = N // hop
env = np.array([np.sqrt(np.mean(voice[i * hop:(i + 1) * hop] ** 2)) for i in range(nf)])
env = np.clip(env / (np.percentile(env[env > 0.01], 90) + 1e-6), 0, 1)
env = np.convolve(env, [0.25, 0.5, 0.25], mode='same')

# ---------- music bed ----------
bed = read_wav('music/bed.wav')
off = 0  # same music, from the top, in every video
need = N
mus = np.concatenate([bed[off:], bed] * 3)[:need]
vr = np.sqrt(np.mean(voice[voice != 0] ** 2)) if np.any(voice) else 0.1
mus = mus / (np.sqrt(np.mean(mus ** 2)) + 1e-6) * vr * 0.42
tt = np.arange(N) / SR
mus *= np.clip(tt / 0.4, 0, 1) * np.clip((TOTAL - tt) / 1.2, 0, 1)
venv = np.repeat(env, hop); venv = np.pad(venv, (0, max(0, N - len(venv))))[:N]
duck = 1 - 0.3 * np.clip(np.convolve(venv, np.ones(4000) / 4000, 'same') * 2.2, 0, 1)
mus *= duck

# ---------- sfx ----------
rng = np.random.default_rng(EP)
sfx = np.zeros(N)


def add(x, at, g=1.0):
    s = int(at * SR)
    if s < 0 or s >= N: return
    sfx[s:s + len(x)] += x[:N - s] * g


def env_exp(d, k):
    tt = np.arange(int(d * SR)) / SR
    return tt, np.exp(-tt * k)


def whoosh(d=0.28):
    n = int(d * SR); x = rng.standard_normal(n); y = np.zeros(n); acc = 0
    cut = 0.03 + 0.3 * np.linspace(0, 1, n)
    for k in range(n): acc += cut[k] * (x[k] - acc); y[k] = acc
    return y * np.sin(np.pi * np.linspace(0, 1, n)) ** 1.5 * 0.5


def ding(f=1320):
    tt, e = env_exp(0.35, 9)
    return (np.sin(2 * np.pi * f * tt) + 0.5 * np.sin(2 * np.pi * f * 2.01 * tt)) * e * 0.18


def coin():
    a = ding(1568)[: int(0.07 * SR)]
    return np.concatenate([a, ding(2093)])


def pop():
    tt, e = env_exp(0.12, 40)
    return np.sin(2 * np.pi * (600 - 3000 * tt) * tt) * e * 0.35


def boing():
    tt, e = env_exp(0.45, 6)
    f = 180 + 120 * np.sin(2 * np.pi * 9 * tt) * np.exp(-tt * 4)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * e * 0.3


def thump():
    tt, e = env_exp(0.4, 10)
    return np.tanh(np.sin(2 * np.pi * (50 + 80 * np.exp(-tt * 25)) * tt) * e * 2) * 0.55


def chime():
    out = np.zeros(int(0.7 * SR))
    for i, f in enumerate([1047, 1319, 1568, 2093]):
        tt, e = env_exp(0.5, 7)
        s = int(i * 0.06 * SR); out[s:s + len(tt)] += np.sin(2 * np.pi * f * tt) * e * 0.09
    return out


def noise_burst(d=0.6, k=5, lp=0.2):
    n = int(d * SR); x = rng.standard_normal(n); y = np.zeros(n); acc = 0
    for i in range(n): acc += lp * (x[i] - acc); y[i] = acc
    return y * np.exp(-np.arange(n) / SR * k) * 0.5


def horn():
    tt, e = env_exp(0.5, 3)
    return np.tanh(np.sign(np.sin(2 * np.pi * 440 * tt)) * 0.6 + np.sin(2 * np.pi * 660 * tt)) * e * 0.12


FX = {'coins': lambda s, e: [add(coin(), s + 0.15 + i * 0.32, 0.9) for i in range(int((e - s) / 0.32))],
      'money': lambda s, e: [add(coin(), s + 0.1 + i * 0.22, 0.6) for i in range(int((e - s) / 0.22))],
      'confetti': lambda s, e: (add(horn(), s + 0.05), add(pop(), s + 0.05)),
      'shake': lambda s, e: add(thump(), s + 0.05, 1.2),
      'flash': lambda s, e: add(whoosh(0.5), s, 1.2),
      '!': lambda s, e: add(pop(), s + 0.1),
      'q': lambda s, e: add(boing(), s + 0.1, 0.6),
      'hearts': lambda s, e: add(chime(), s + 0.1),
      'sparkle': lambda s, e: add(chime(), s + 0.1, 0.7),
      'fire': lambda s, e: add(noise_burst(e - s, 1.5, 0.08), s, 0.5),
      'splash': lambda s, e: add(noise_burst(0.8, 4, 0.4), s + 0.1, 0.9),
      'rain': lambda s, e: add(noise_burst(e - s, 0.3, 0.5), s, 0.25)}
for i, sh in enumerate(shots_out):
    if i > 0: add(whoosh(), sh['s'] - 0.14, 0.55)
    for tok in sh['spec'].split():
        if tok.startswith('+') and tok[1:] in FX: FX[tok[1:]](sh['s'], sh['e'])
        if tok.startswith('pop='): add(pop(), sh['s'] + 0.2, 0.8)
        if any(tok.endswith(':' + a) or (':' + a + ':') in tok for a in ('leap', 'flip', 'jump', 'float')): add(boing(), sh['s'] + 0.25, 0.7)
        if ':sneeze' in tok: add(noise_burst(0.25, 14, 0.6), sh['s'] + (sh['e'] - sh['s']) * 0.45, 0.9)

mix = voice * 1.05 + mus + sfx * 0.8
mix = mix / max(1e-6, np.max(np.abs(mix))) * 0.95
write_wav(f'ep/ep{EP:02d}.wav', mix)
json.dump({'total': round(TOTAL, 3), 'fps': FPS, 'words': words, 'shots': shots_out,
           'mouth': [round(float(v), 3) for v in env]}, open(f'ep/ep{EP:02d}.json', 'w'))
print('total', round(TOTAL, 2), 'shots', len(shots_out), 'words', len(words))
