import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const Q = new URLSearchParams(location.search);
const EP = +(Q.get('ep') || 0);
const W = +(Q.get('w') || 720), H = Math.round(W * 16 / 9);
const STORIES = await (await fetch('stories.json')).json();
const ST = STORIES[EP];
const TM = await (await fetch(`ep/ep${String(EP).padStart(2, '0')}.json`)).json();
const FPS = TM.fps;
await document.fonts.load('900 100px Cap');
document.documentElement.style.setProperty('--k', W / 1080);

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.setSize(W, H);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.08;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.getElementById('wrap').prepend(renderer.domElement);

// ================= helpers =================
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const R = rng(1234 + EP * 7919);
const pick = (a, r = R) => a[Math.floor(r() * a.length)];
const geoCache = new Map();
function rbox(w, h, d, r = 0.08) { const k = `${w},${h},${d},${r}`; if (!geoCache.has(k)) geoCache.set(k, new RoundedBoxGeometry(w, h, d, 2, Math.max(0.001, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001)))); return geoCache.get(k); }
const matCache = new Map();
function mat(color, opts = {}) { const k = color + JSON.stringify(opts); if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0, ...opts })); return matCache.get(k); }
function box(p, w, h, d, c, x = 0, y = 0, z = 0, r = 0.08, o) { const m = new THREE.Mesh(rbox(w, h, d, r), typeof c === 'string' ? mat(c, o) : c); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; p.add(m); return m; }
function cyl(p, rt, rb, h, c, x = 0, y = 0, z = 0, seg = 18, o) { const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), typeof c === 'string' ? mat(c, o) : c); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; p.add(m); return m; }
function sph(p, r, c, x = 0, y = 0, z = 0, o) { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 12), typeof c === 'string' ? mat(c, o) : c); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; p.add(m); return m; }
function cone(p, r, h, c, x = 0, y = 0, z = 0, seg = 18, o) { const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), typeof c === 'string' ? mat(c, o) : c); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; p.add(m); return m; }
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
function textTex(text, o = {}) {
  const fs = o.fs || 120, pad = o.pad ?? 40;
  const c = document.createElement('canvas'); const g = c.getContext('2d');
  g.font = `900 ${fs}px Cap`;
  const lines = String(text).split('\n');
  const tw = Math.max(...lines.map((l) => g.measureText(l).width));
  c.width = Math.ceil(tw + pad * 2); c.height = Math.ceil(fs * 1.15 * lines.length + pad * 2);
  g.font = `900 ${fs}px Cap`; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (o.bg) { g.fillStyle = o.bg; g.beginPath(); g.roundRect(4, 4, c.width - 8, c.height - 8, o.rad ?? 24); g.fill(); if (o.border) { g.lineWidth = 10; g.strokeStyle = o.border; g.stroke(); } }
  lines.forEach((l, i) => {
    const y = pad + fs * 0.6 + i * fs * 1.15;
    if (o.stroke) { g.lineWidth = o.sw || fs * 0.2; g.strokeStyle = o.stroke; g.lineJoin = 'round'; g.strokeText(l, c.width / 2, y); }
    g.fillStyle = o.color || '#fff'; g.fillText(l, c.width / 2, y);
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  t.userData = { aspect: c.width / c.height }; return t;
}
function textBoard(parent, text, w, o = {}) {
  const tex = textTex(text, o); const h = w / tex.userData.aspect;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.6, emissive: o.glow ? '#ffffff' : '#000000', emissiveMap: o.glow ? tex : null, emissiveIntensity: o.glow || 0 }));
  parent.add(m); return m;
}
function textSprite(text, h, o = {}) {
  const tex = textTex(text, o);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  s.scale.set(h * tex.userData.aspect, h, 1); s.renderOrder = 999; return s;
}
function iconTex(kind) {
  return canvasTex(128, 128, (g) => {
    g.lineJoin = 'round'; g.lineCap = 'round';
    if (kind === 'heart') { g.fillStyle = '#ff3b6b'; g.strokeStyle = '#7a0d2a'; g.lineWidth = 8; g.beginPath(); g.moveTo(64, 112); g.bezierCurveTo(-20, 50, 30, -10, 64, 34); g.bezierCurveTo(98, -10, 148, 50, 64, 112); g.fill(); g.stroke(); g.fillStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.ellipse(40, 40, 12, 8, -0.6, 0, 7); g.fill(); }
    else if (kind === 'spark') { g.fillStyle = '#fff6a8'; g.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = i % 2 ? 18 : 60; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); } g.fill(); }
    else if (kind === 'q' || kind === '!') { g.fillStyle = kind === 'q' ? '#3aa0ff' : '#ff3b3b'; g.strokeStyle = '#111'; g.lineWidth = 8; g.font = '900 110px Cap'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.strokeText(kind === 'q' ? '?' : '!', 64, 70); g.fillText(kind === 'q' ? '?' : '!', 64, 70); }
    else if (kind === 'z') { g.fillStyle = '#bcd7ff'; g.strokeStyle = '#1b2a4a'; g.lineWidth = 8; g.font = '900 100px Cap'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.strokeText('Z', 64, 68); g.fillText('Z', 64, 68); }
    else if (kind === 'drop') { g.fillStyle = '#58c4ff'; g.beginPath(); g.moveTo(64, 8); g.quadraticCurveTo(110, 80, 64, 118); g.quadraticCurveTo(18, 80, 64, 8); g.fill(); }
    else if (kind === 'bill') { g.fillStyle = '#5fbf4c'; g.fillRect(4, 34, 120, 60); g.strokeStyle = '#2d6e23'; g.lineWidth = 6; g.strokeRect(10, 40, 108, 48); g.fillStyle = '#2d6e23'; g.font = '900 40px Cap'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('$', 64, 66); }
    else if (kind === 'star') { g.fillStyle = '#fff'; g.beginPath(); g.arc(64, 64, 20, 0, 7); g.fill(); }
  });
}
const ICONS = {}; const icon = (k) => (ICONS[k] ||= iconTex(k));

// ================= faces =================
function drawFace(g, style, mouth, blink, o = {}) {
  g.clearRect(0, 0, 256, 256);
  g.lineCap = 'round'; g.lineJoin = 'round';
  const K = o.ink || '#141414';
  const ex = [84, 172], ey = 104;
  const eye = (x, y, rx, ry, look = 0) => {
    g.fillStyle = K; g.beginPath(); g.ellipse(x, y, rx, ry * (1 - blink * 0.92), 0, 0, Math.PI * 2); g.fill();
    if (blink < 0.5) { g.fillStyle = '#fff'; g.beginPath(); g.arc(x + rx * 0.35 + look, y - ry * 0.4, rx * 0.36, 0, Math.PI * 2); g.fill(); }
  };
  const arcEye = (x, y, up = true, w = 20) => { g.strokeStyle = K; g.lineWidth = 9; g.beginPath(); up ? g.arc(x, y + 8, w, 1.15 * Math.PI, 1.85 * Math.PI) : g.arc(x, y - 8, w, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke(); };
  const brows = (a, b, w = 9) => { g.strokeStyle = K; g.lineWidth = w; g.beginPath(); g.moveTo(ex[0] - 24, ey - 34 + a); g.lineTo(ex[0] + 18, ey - 34 + b); g.moveTo(ex[1] - 18, ey - 34 + b); g.lineTo(ex[1] + 24, ey - 34 + a); g.stroke(); };
  const openMouth = (cx, cy, w, h, smile = true) => {
    g.fillStyle = '#3a1010'; g.beginPath();
    if (smile) { g.moveTo(cx - w / 2, cy); g.quadraticCurveTo(cx, cy + h * 2, cx + w / 2, cy); g.closePath(); }
    else g.ellipse(cx, cy, w / 2, h / 2, 0, 0, Math.PI * 2);
    g.fill(); g.save(); g.clip();
    g.fillStyle = '#fff'; g.fillRect(cx - w / 2, cy - h, w, smile ? h * 0.45 + 2 : h * 0.35);
    g.fillStyle = '#e0505a'; g.beginPath(); g.ellipse(cx, cy + h * (smile ? 1.1 : 0.45), w * 0.3, h * 0.45, 0, 0, Math.PI * 2); g.fill(); g.restore();
  };
  if (o.lash) { const lash = () => { g.strokeStyle = K; g.lineWidth = 6; for (const x of ex) { g.beginPath(); g.moveTo(x + (x < 128 ? -14 : 14), ey - 14); g.lineTo(x + (x < 128 ? -26 : 26), ey - 26); g.moveTo(x + (x < 128 ? -4 : 4), ey - 19); g.lineTo(x + (x < 128 ? -10 : 10), ey - 33); g.stroke(); } }; queueMicrotask; o._lash = lash; }
  const talk = (cx, cy, w) => { const h = 10 + 40 * mouth; openMouth(cx, cy - h * 0.25, w * (0.8 + 0.2 * mouth), h, false); };
  const speaking = mouth > 0.08;
  const blush = () => { g.fillStyle = 'rgba(255,110,130,0.35)'; g.beginPath(); g.ellipse(52, 150, 20, 11, 0, 0, 7); g.ellipse(204, 150, 20, 11, 0, 0, 7); g.fill(); };
  if (o._lash && !['cool', 'shock', 'scared', 'love'].includes(style)) o._lash();
  switch (style) {
    case 'happy':
      arcEye(ex[0], ey, true); arcEye(ex[1], ey, true); blush();
      speaking ? talk(128, 178, 64) : openMouth(128, 160, 76, 34, true); break;
    case 'love':
      for (const x of ex) { g.fillStyle = '#ff3b6b'; g.beginPath(); g.moveTo(x, ey + 22); g.bezierCurveTo(x - 40, ey - 6, x - 14, ey - 34, x, ey - 12); g.bezierCurveTo(x + 14, ey - 34, x + 40, ey - 6, x, ey + 22); g.fill(); }
      blush(); speaking ? talk(128, 178, 60) : openMouth(128, 160, 70, 30, true); break;
    case 'smile': case 'stare':
      eye(ex[0], ey, 13, 19); eye(ex[1], ey, 13, 19);
      if (speaking) talk(128, 178, 56);
      else if (style === 'smile') { g.strokeStyle = K; g.lineWidth = 9; g.beginPath(); g.arc(128, 150, 36, 0.2 * Math.PI, 0.8 * Math.PI); g.stroke(); }
      else { g.strokeStyle = K; g.lineWidth = 9; g.beginPath(); g.moveTo(108, 180); g.lineTo(148, 180); g.stroke(); }
      break;
    case 'cool': case 'smug': {
      if (style === 'cool') { g.fillStyle = '#111'; g.beginPath(); g.roundRect(42, ey - 24, 76, 42, 12); g.fill(); g.beginPath(); g.roundRect(138, ey - 24, 76, 42, 12); g.fill(); g.fillRect(112, ey - 18, 32, 9); g.fillStyle = 'rgba(255,255,255,.45)'; g.fillRect(52, ey - 16, 22, 7); g.fillRect(148, ey - 16, 22, 7); }
      else { for (const x of ex) { g.fillStyle = K; g.beginPath(); g.ellipse(x, ey + 4, 15, 16, 0, Math.PI, 0, true); g.fill(); g.lineWidth = 9; g.strokeStyle = K; g.beginPath(); g.moveTo(x - 22, ey + 2); g.lineTo(x + 22, ey + 2); g.stroke(); } brows(4, 0, 9); }
      if (speaking) talk(128, 180, 54);
      else { g.strokeStyle = K; g.lineWidth = 9; g.beginPath(); g.moveTo(100, 176); g.quadraticCurveTo(140, 186, 160, 160); g.stroke(); }
      break; }
    case 'shock': case 'scared':
      for (const x of ex) { g.fillStyle = '#fff'; g.strokeStyle = K; g.lineWidth = 6; g.beginPath(); g.ellipse(x, ey, 24, 28, 0, 0, 7); g.fill(); g.stroke(); g.fillStyle = K; g.beginPath(); g.arc(x, ey + 2, style === 'scared' ? 6 : 9, 0, 7); g.fill(); }
      brows(-8, -14, 8);
      openMouth(128, 184, speaking ? 50 + 10 * mouth : 46, 46 + (speaking ? 14 * mouth : 0), false);
      if (style === 'scared') { g.fillStyle = '#6cc6ff'; g.beginPath(); g.moveTo(222, 56); g.quadraticCurveTo(240, 90, 222, 96); g.quadraticCurveTo(204, 90, 222, 56); g.fill(); }
      break;
    case 'sad': case 'cry':
      eye(ex[0], ey + 4, 12, 16); eye(ex[1], ey + 4, 12, 16);
      brows(-10, 6, 8);
      if (speaking) talk(128, 182, 52); else { g.strokeStyle = K; g.lineWidth = 9; g.beginPath(); g.arc(128, 206, 30, 1.2 * Math.PI, 1.8 * Math.PI); g.stroke(); }
      g.fillStyle = '#58c4ff'; g.fillRect(ex[0] - 6, ey + 18, 12, 60); g.fillRect(ex[1] - 6, ey + 18, 12, 60);
      break;
    case 'angry':
      eye(ex[0], ey + 6, 13, 15); eye(ex[1], ey + 6, 13, 15);
      g.strokeStyle = K; g.lineWidth = 11; g.beginPath(); g.moveTo(ex[0] - 26, ey - 32); g.lineTo(ex[0] + 20, ey - 14); g.moveTo(ex[1] - 20, ey - 14); g.lineTo(ex[1] + 26, ey - 32); g.stroke();
      if (speaking) talk(128, 184, 60); else { g.fillStyle = '#3a1010'; g.beginPath(); g.roundRect(96, 168, 64, 26, 8); g.fill(); g.fillStyle = '#fff'; g.fillRect(100, 171, 56, 9); }
      break;
    case 'worried':
      eye(ex[0], ey, 12, 18); eye(ex[1], ey, 12, 18); brows(-6, 8, 8);
      if (speaking) talk(128, 182, 50); else { g.strokeStyle = K; g.lineWidth = 8; g.beginPath(); g.moveTo(100, 184); for (let i = 0; i <= 6; i++) g.lineTo(100 + i * 9.3, 184 + (i % 2 ? -7 : 0)); g.stroke(); }
      g.fillStyle = '#6cc6ff'; g.beginPath(); g.moveTo(218, 50); g.quadraticCurveTo(234, 82, 218, 88); g.quadraticCurveTo(202, 82, 218, 50); g.fill();
      break;
    case 'sleepy':
      arcEye(ex[0], ey + 6, false, 18); arcEye(ex[1], ey + 6, false, 18);
      if (speaking) talk(128, 180, 50); else { g.fillStyle = '#3a1010'; g.beginPath(); g.ellipse(128, 180, 12, 9, 0, 0, 7); g.fill(); }
      break;
    case 'sick':
      g.fillStyle = 'rgba(120,200,90,0.35)'; g.fillRect(30, 120, 196, 110);
      arcEye(ex[0], ey + 6, false, 16); arcEye(ex[1], ey + 6, false, 16);
      g.strokeStyle = K; g.lineWidth = 8; g.beginPath(); g.moveTo(100, 186); for (let i = 0; i <= 6; i++) g.lineTo(100 + i * 9.3, 186 + (i % 2 ? -8 : 0)); g.stroke();
      break;
    case 'wink':
      eye(ex[0], ey, 13, 19); arcEye(ex[1], ey, true); blush();
      speaking ? talk(128, 178, 56) : openMouth(128, 160, 66, 28, true); break;
    default: // deadpan
      for (const x of ex) { g.fillStyle = K; g.beginPath(); g.ellipse(x, ey + 4, 14, 18, 0, 0.05, Math.PI - 0.05); g.closePath(); g.fill(); g.lineWidth = 9; g.strokeStyle = K; g.beginPath(); g.moveTo(x - 22, ey + 3); g.lineTo(x + 22, ey + 3); g.stroke(); }
      if (speaking) talk(128, 180, 52); else { g.strokeStyle = K; g.lineWidth = 9; g.beginPath(); g.moveTo(106, 182); g.lineTo(150, 182); g.stroke(); }
  }
}
function makeFace(parent, size, y, z, o = {}) {
  const fc = document.createElement('canvas'); fc.width = fc.height = 256;
  const tex = new THREE.CanvasTexture(fc); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const fgeo = o.curve ? new THREE.CylinderGeometry(o.curve, o.curve, size, 32, 1, true, -size / o.curve / 2, size / o.curve) : new THREE.PlaneGeometry(size, size);
  const m = new THREE.Mesh(fgeo, new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.position.set(0, y, z); parent.add(m);
  const F = { g: fc.getContext('2d'), tex, key: '' }; m.userData.faceO = o; m.userData.faceF = F;
  return (style, mouth = 0, blink = 0) => { F.args = [style, mouth, blink]; const k = style + Math.round(mouth * 12) + ':' + Math.round(blink * 4); if (k === F.key) return; F.key = k; drawFace(F.g, style, mouth, blink, o); tex.needsUpdate = true; };
}

// ================= characters =================
const SKIN = { a: '#f6cfa0', b: '#f5d23a', c: '#b07a4f', d: '#e8b07e', e: '#6e4428' };
const SHIRTS = ['#e0473c', '#3fbf6a', '#ffb02e', '#7a5cff', '#2fb8d8', '#ff6fa8', '#f4f4f4', '#3a5fb0', '#9ad13b', '#f08a3c', '#c84bd6', '#18a38a', '#ffd23a'];
const PANTS = ['#3a5fb0', '#c9a46a', '#2f3a56', '#6b4a3a', '#3c3f47', '#5a8f3a', '#1d1d22'];
const HAIRC = ['#121212', '#3a2416', '#7a4a22', '#c98a3c', '#f2c230', '#d94a4a', '#e8e8e8'];
const HAIRS = ['messy', 'slick', 'bun', 'spiky', 'pony', 'bob', 'curly', 'afro', 'cap', 'long', 'fade', 'bowl', 'buns'];

function hairBuild(head, style, c, r = rng(3)) {
  const B = (w, h, d, x, y, z, rr = 0.12) => box(head, w, h, d, c, x, y, z, rr);
  switch (style) {
    case 'bald': break;
    case 'wool': for (let i = 0; i < 14; i++) sph(head, 0.42 + r() * 0.15, '#f7f5ee', (r() - 0.5) * 1.3, 1.45 + r() * 0.55, (r() - 0.5) * 1.2); break;
    case 'slick': dome(head, 0.74, 0.55, c, 0, 1.24, -0.04); B(1.3, 0.75, 0.3, 0, 1.1, -0.5, 0.14); { const q = B(1.2, 0.32, 0.5, 0.05, 1.5, 0.35, 0.15); q.rotation.x = -0.3; } break;
    case 'fade': dome(head, 0.7, 0.45, c, 0, 1.3, 0); for (const s of [-1, 1]) B(0.08, 0.5, 1.1, 0.66 * s, 1.15, -0.05, 0.03); break;
    case 'bowl': dome(head, 0.77, 0.7, c, 0, 1.18, -0.02); B(1.46, 0.3, 0.2, 0, 1.25, 0.6, 0.08); for (const s of [-1, 1]) B(0.16, 0.7, 1.3, 0.7 * s, 1.05, 0, 0.06); break;
    case 'spiky': dome(head, 0.74, 0.55, c, 0, 1.25, 0); for (let i = 0; i < 8; i++) { const m = cone(head, 0.22, 0.7, c, (i % 4 - 1.5) * 0.36, 1.8, (Math.floor(i / 4) - 0.5) * 0.5, 4); m.rotation.z = (i % 4 - 1.5) * -0.25; } break;
    case 'mohawk': B(0.36, 0.8, 1.3, 0, 1.75, 0, 0.1); break;
    case 'afro': sph(head, 0.98, c, 0, 1.4, -0.15); break;
    case 'puffs': dome(head, 0.73, 0.5, c, 0, 1.27, 0); sph(head, 0.42, c, -0.62, 1.7, -0.1); sph(head, 0.42, c, 0.62, 1.7, -0.1); break;
    case 'curly': dome(head, 0.72, 0.5, c, 0, 1.3, 0); for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; sph(head, 0.26, c, Math.sin(a) * 0.62, 1.45 + (i % 2) * 0.12, Math.cos(a) * 0.58 - 0.05); } B(1.3, 0.7, 0.3, 0, 1.1, -0.5, 0.14); break;
    case 'cap': dome(head, 0.75, 0.62, c, 0, 1.3, 0); cyl(head, 0.76, 0.76, 0.14, shade(c, -0.15), 0, 1.33, 0, 32); { const b = B(1.1, 0.08, 0.75, 0, 1.36, 0.82, 0.04); b.rotation.x = 0.1; } break;
    case 'pony': case 'long': case 'braids': case 'pigtails': case 'bob': case 'bun': case 'buns':
      dome(head, 0.75, 0.62, c, 0, 1.2, -0.02);
      for (const s of [-1, 1]) B(0.2, style === 'bob' ? 0.85 : 0.6, 1.1, 0.66 * s, 1.08, -0.08, 0.08);
      B(1.42, style === 'long' ? 1.9 : 0.95, 0.32, 0, style === 'long' ? 0.6 : 1.0, -0.52, 0.12);
      if (style !== 'bun') { for (const [x, rz] of [[-0.42, 0.5], [0.0, 0.1], [0.4, -0.4]]) { const f = B(0.5, 0.42, 0.3, x, 1.3, 0.55, 0.1); f.rotation.z = rz; } }
      if (style === 'pony') { const p = B(0.6, 1.9, 0.6, 0.0, 0.75, -0.95, 0.26); p.rotation.x = 0.28; sph(head, 0.24, '#ff6fa8', 0, 1.45, -0.72); for (const s of [-1, 1]) B(0.22, 1.2, 0.9, 0.7 * s, 0.75, -0.15, 0.08); }
      if (style === 'bun') sph(head, 0.36, c, 0, 1.75, -0.4);
      if (style === 'buns') { sph(head, 0.34, c, -0.5, 1.78, -0.1); sph(head, 0.34, c, 0.5, 1.78, -0.1); }
      if (style === 'braids' || style === 'pigtails') for (const s of [-1, 1]) { const p = B(0.32, 1.1, 0.32, 0.8 * s, 0.55, -0.25, 0.14); p.rotation.z = s * 0.25; }
      break;
    default: { // messy
      dome(head, 0.76, 0.6, c, 0, 1.2, -0.02); B(1.3, 0.8, 0.4, 0, 1.0, -0.46, 0.18);
      for (const s of [-1, 1]) B(0.2, 0.6, 1.1, 0.68 * s, 1.14, -0.06, 0.08);
      for (let i = 0; i < 8; i++) { const m = B(0.34 + r() * 0.2, 0.5, 0.34, (r() - 0.5) * 1.1, 1.62, (r() - 0.5) * 1.0, 0.08); m.rotation.set((r() - 0.5), r() * 3, (r() - 0.5) * 1.2); }
    }
  }
}
function hatBuild(head, kind, c) {
  switch (kind) {
    case 'police': cyl(head, 0.72, 0.66, 0.36, '#1c2a5c', 0, 1.78, 0); cyl(head, 0.6, 0.6, 0.2, '#141e44', 0, 1.56, 0); box(head, 1.1, 0.08, 0.5, '#0e0e12', 0, 1.52, 0.62, 0.03).rotation.x = 0.18; box(head, 0.24, 0.26, 0.05, '#f2c230', 0, 1.76, 0.72, 0.04, { metalness: 0.6, roughness: 0.3 }); break;
    case 'chef': cyl(head, 0.66, 0.62, 0.5, '#fff', 0, 1.75, 0); sph(head, 0.75, '#fff', 0, 2.25, 0); break;
    case 'top': cyl(head, 0.95, 0.95, 0.08, '#1a1a1e', 0, 1.6, 0, 22); cyl(head, 0.6, 0.6, 1.0, '#1a1a1e', 0, 2.1, 0, 22); cyl(head, 0.61, 0.61, 0.18, '#c8202e', 0, 1.72, 0, 22); break;
    case 'crown': for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; box(head, 0.36, 0.55, 0.1, '#f2c230', Math.sin(a) * 0.6, 1.85, Math.cos(a) * 0.6, 0.03, { metalness: 0.7, roughness: 0.3 }).rotation.y = a; } cyl(head, 0.68, 0.68, 0.25, '#f2c230', 0, 1.65, 0, 20, { metalness: 0.7, roughness: 0.3 }); break;
    case 'hard': sph(head, 0.78, '#ffcf1a', 0, 1.6, 0); box(head, 1.7, 0.08, 1.7, '#ffcf1a', 0, 1.55, 0.1, 0.03); break;
    case 'cowboy': cyl(head, 1.3, 1.3, 0.08, c || '#8b5a3c', 0, 1.62, 0, 22); cyl(head, 0.6, 0.66, 0.7, c || '#8b5a3c', 0, 1.95, 0, 22); break;
    case 'beanie': sph(head, 0.78, c || '#e0473c', 0, 1.55, 0); cyl(head, 0.74, 0.74, 0.3, c || '#e0473c', 0, 1.4, 0); sph(head, 0.2, '#fff', 0, 2.3, 0); break;
    case 'firehat': sph(head, 0.8, c || '#e0473c', 0, 1.6, 0); box(head, 1.6, 0.08, 2.0, c || '#e0473c', 0, 1.52, -0.1, 0.04); box(head, 0.4, 0.5, 0.08, '#f2c230', 0, 1.9, 0.72, 0.03); break;
    case 'judge': for (let i = 0; i < 6; i++) sph(head, 0.36, '#f2f2f2', (i % 3 - 1) * 0.5, 1.7 - Math.floor(i / 3) * 0.6, -0.4); break;
    case 'bus': cyl(head, 0.7, 0.7, 0.3, '#2b7de0', 0, 1.7, 0); box(head, 1.0, 0.07, 0.5, '#1f5fb0', 0, 1.55, 0.6, 0.03); break;
    case 'party': cone(head, 0.5, 1.2, '#ff6fa8', 0, 2.15, 0); break;
    case 'shades': box(head, 1.25, 0.32, 0.06, '#111', 0, 0.9, 0.64, 0.05); break;
  }
}
function accBuild(c, acc, ac) {
  const head = c.P.head;
  if (acc === 'glasses') { for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.05, 8, 18), mat('#1a1a1a')); m.position.set(0.3 * s, 0.94, 0.66); head.add(m); } box(head, 0.2, 0.05, 0.05, '#1a1a1a', 0, 0.96, 0.66, 0.02); }
  else if (acc === 'shades') hatBuild(head, 'shades');
  else if (acc === 'headphones') { const m = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.09, 8, 24, Math.PI), mat(ac || '#222')); m.position.set(0, 1.0, 0); head.add(m); for (const s of [-1, 1]) box(head, 0.3, 0.6, 0.55, ac || '#222', 0.78 * s, 0.85, 0, 0.12); }
  else if (acc === 'headband') box(head, 1.42, 0.22, 1.32, ac || '#fff', 0, 1.28, 0, 0.08);
  else if (acc === 'bow') { box(head, 0.4, 0.34, 0.2, ac || '#ff6fa8', 0.35, 1.75, 0.2, 0.12); box(head, 0.4, 0.34, 0.2, ac || '#ff6fa8', 0.75, 1.75, 0.2, 0.12); }
  else if (acc) hatBuild(head, acc, ac);
}
const headGeoCache = {};
function headGeo(r, h, br) { const k = r + ':' + h; if (headGeoCache[k]) return headGeoCache[k]; const pts = []; pts.push(new THREE.Vector2(0, -h / 2)); for (let i = 0; i <= 8; i++) { const a = -Math.PI / 2 + i / 8 * Math.PI / 2; pts.push(new THREE.Vector2(r - br + Math.cos(a) * br, -h / 2 + br + Math.sin(a) * br)); } for (let i = 0; i <= 8; i++) { const a = i / 8 * Math.PI / 2; pts.push(new THREE.Vector2(r - br + Math.cos(a) * br, h / 2 - br + Math.sin(a) * br)); } pts.push(new THREE.Vector2(0, h / 2)); const g = new THREE.LatheGeometry(pts, 40); g.computeVertexNormals(); return (headGeoCache[k] = g); }
const domeG = {};
function dome(p, r, sy, c, x, y, z) { const m = new THREE.Mesh(domeG[r] ||= new THREE.SphereGeometry(r, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(c)); m.scale.y = sy; m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; p.add(m); return m; }
const GRAPHICS = ['star', 'heart', 'bolt', 'num', 'stripe', 'smile', 'circle', 'none'];
const gfxCache = {};
function shirtGfx(kind, tc) { const k = kind + tc; if (gfxCache[k]) return gfxCache[k]; const fg = new THREE.Color(tc).getHSL({}).l > 0.6 ? '#1d1d28' : '#ffffff'; const acc = pick(['#ffd23a', '#ff4f7a', '#3fd0ff', '#7dff6a'], rng(kind.length * 31 + tc.length)); return (gfxCache[k] = canvasTex(256, 256, (g) => { g.clearRect(0, 0, 256, 256); g.lineJoin = 'round'; g.fillStyle = acc; g.strokeStyle = fg; g.lineWidth = 12;
  if (kind === 'star') { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? 45 : 100; g.lineTo(128 + Math.cos(a) * rr, 132 + Math.sin(a) * rr); } g.closePath(); g.fill(); g.stroke(); }
  else if (kind === 'heart') { g.beginPath(); g.moveTo(128, 210); g.bezierCurveTo(20, 130, 60, 40, 128, 90); g.bezierCurveTo(196, 40, 236, 130, 128, 210); g.fill(); g.stroke(); }
  else if (kind === 'bolt') { g.beginPath(); [[150, 20], [70, 140], [120, 140], [100, 236], [190, 100], [138, 100], [170, 20]].forEach(([x, y]) => g.lineTo(x, y)); g.closePath(); g.fill(); g.stroke(); }
  else if (kind === 'num') { g.font = '900 170px Cap'; g.textAlign = 'center'; g.textBaseline = 'middle'; const n = String(1 + Math.floor(rng(tc.charCodeAt(2))() * 98)); g.strokeText(n, 128, 140); g.fillText(n, 128, 140); }
  else if (kind === 'stripe') { g.fillStyle = fg; g.fillRect(0, 80, 256, 34); g.fillStyle = acc; g.fillRect(0, 130, 256, 34); }
  else if (kind === 'smile') { g.beginPath(); g.arc(128, 128, 95, 0, 7); g.fillStyle = '#ffd23a'; g.fill(); g.stroke(); g.fillStyle = '#1d1d28'; g.beginPath(); g.ellipse(95, 105, 12, 20, 0, 0, 7); g.ellipse(161, 105, 12, 20, 0, 0, 7); g.fill(); g.beginPath(); g.lineWidth = 12; g.arc(128, 130, 55, 0.3, Math.PI - 0.3); g.stroke(); }
  else if (kind === 'circle') { g.beginPath(); g.arc(128, 128, 90, 0, 7); g.stroke(); g.beginPath(); g.arc(128, 128, 50, 0, 7); g.fill(); }
})); }
function stripeTex(c1, c2) { return canvasTex(64, 64, (g) => { g.fillStyle = c1; g.fillRect(0, 0, 64, 64); g.fillStyle = c2; for (let i = 0; i < 64; i += 16) g.fillRect(i, 0, 6, 64); }, [2, 2]); }

const PATS = ['hstripe', 'vstripe', 'polka', 'plaid', 'flowers', 'raglan', 'stars', 'check'];
const patCache = new Map();
function patMat(kind, base) {
  const key = kind + base; if (patCache.has(key)) return patCache.get(key);
  const b = base, d = shade(base, -0.22), l = shade(base, 0.28), W = '#ffffff';
  const t = canvasTex(128, 128, (g) => {
    g.fillStyle = b; g.fillRect(0, 0, 128, 128);
    if (kind === 'hstripe') { g.fillStyle = W; for (let y = 0; y < 128; y += 32) g.fillRect(0, y, 128, 13); }
    else if (kind === 'vstripe') { g.fillStyle = l; for (let x = 0; x < 128; x += 26) g.fillRect(x, 0, 9, 128); }
    else if (kind === 'polka') { g.fillStyle = W; for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.beginPath(); g.arc(16 + x * 32 + (y % 2) * 16, 16 + y * 32, 7, 0, 7); g.fill(); } }
    else if (kind === 'plaid') { g.globalAlpha = 0.55; g.fillStyle = d; for (let i = 0; i < 128; i += 42) { g.fillRect(i, 0, 16, 128); g.fillRect(0, i, 128, 16); } g.globalAlpha = 0.8; g.fillStyle = l; for (let i = 21; i < 128; i += 42) { g.fillRect(i, 0, 3, 128); g.fillRect(0, i, 128, 3); } g.globalAlpha = 1; }
    else if (kind === 'flowers') { for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) { const cx = 22 + x * 42 + (y % 2) * 18, cy = 22 + y * 42; g.fillStyle = W; for (let k = 0; k < 5; k++) { const a = k * 1.2566; g.beginPath(); g.arc(cx + Math.cos(a) * 7, cy + Math.sin(a) * 7, 6, 0, 7); g.fill(); } g.fillStyle = '#ffd23a'; g.beginPath(); g.arc(cx, cy, 4.5, 0, 7); g.fill(); } }
    else if (kind === 'stars') { g.fillStyle = l; for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) { const cx = 22 + x * 42 + (y % 2) * 16, cy = 22 + y * 42; g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? 4 : 10; g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } g.fill(); } }
    else if (kind === 'check') { g.fillStyle = d; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if ((x + y) % 2) g.fillRect(x * 16, y * 16, 16, 16); }
    else if (kind === 'raglan') { g.fillStyle = W; g.fillRect(0, 0, 128, 18); g.fillRect(0, 110, 128, 18); }
  }, [1, 1]);
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.55, metalness: 0 }); patCache.set(key, m); return m;
}
// rig: root > [lLeg,rLeg] , torso > [lArm,rArm, head]
function humanoid(o) {
  const root = new THREE.Group(); const body = new THREE.Group(); root.add(body);
  const P = { body };
  const skin = o.skin || SKIN.a;
  const top = o.top || 'tee'; const tc = o.tc || '#ddd'; const pc = o.pc || '#2f3a56';
  const stone = o.stone; const M = (c) => (stone ? '#9aa0a8' : c);
  const legs = !o.noLegs;
  for (const s of [-1, 1]) {
    const piv = new THREE.Group(); piv.position.set(0.5 * s, 2.0, 0); body.add(piv);
    if (legs) {
      box(piv, 0.96, 1.7, 0.96, M(top === 'dress' ? skin : pc), 0, -0.85, 0, 0.1);
      const sh = o.shoes || pick(['#f2f2f2', '#1f1f26', '#e0473c', '#2b7de0', '#f2f2f2'], rng((o.seed || 5) * 7 + pc.length));
      box(piv, 1.0, 0.3, 1.1, M(sh), 0, -1.78, 0.06, 0.12);
      box(piv, 1.02, 0.12, 1.14, M(shade(sh, sh === '#f2f2f2' ? -0.35 : 0.35)), 0, -1.95, 0.06, 0.05);
      if (top !== 'dress') box(piv, 1.0, 0.14, 1.0, M(shade(top === 'dress' ? skin : pc, -0.12)), 0, -1.56, 0, 0.05);
    }
    P[s < 0 ? 'rLeg' : 'lLeg'] = piv;
  }
  const torso = new THREE.Group(); torso.position.set(0, 2.0, 0); body.add(torso); P.torso = torso;
  const tw = o.buff ? 2.5 : 2.0;
  const usePat = o.pat && !stone && !o.ghost && !o.robot && top !== 'suit' && top !== 'cop' && top !== 'lab';
  box(torso, tw, 2.0, 1.0, usePat ? patMat(o.pat, tc) : M(tc), 0, 1.0, 0, 0.14, o.tmap ? { map: o.tmap } : undefined);
  if (!stone && !o.ghost && (top === 'tee' || top === 'tank' || top === 'sweater')) {
    box(torso, 1.0, 0.16, 0.7, M(shade(tc, -0.18)), 0, 1.97, 0.06, 0.07);
    const gk = o.gfx || pick(GRAPHICS, rng((o.seed || 7) * 13 + tc.length + tc.charCodeAt(1)));
    if (gk !== 'none' && !o.name && !usePat) { const gm = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), new THREE.MeshStandardMaterial({ map: shirtGfx(gk, tc), transparent: true, roughness: 0.6 })); gm.position.set(0, 1.0, 0.508); torso.add(gm); }
    if (top === 'sweater') for (const y of [0.15, 1.85]) box(torso, tw + 0.04, 0.14, 1.04, M(shade(tc, -0.12)), 0, y, 0, 0.05);
  }
  if (legs && !o.ghost && top !== 'dress' && top !== 'overalls') { box(torso, tw + 0.04, 0.2, 1.04, M(o.belt || '#2a2320'), 0, 0.08, 0, 0.05); box(torso, 0.3, 0.16, 0.06, '#d9b24a', 0, 0.08, 0.52, 0.03, { metalness: 0.6, roughness: 0.3 }); }
  if (top === 'dress') { const sk = cone(torso, 1.45, 1.6, M(tc), 0, -0.4, 0, 4); sk.rotation.y = Math.PI / 4; sk.scale.z = 0.7; }
  if (o.ghost) { const sk = cone(torso, 1.4, 2.4, '#f4f6ff', 0, -0.6, 0, 16); sk.rotation.x = Math.PI; }
  if (top === 'hoodie') { box(torso, 1.6, 0.5, 1.2, M(shade(tc, -0.15)), 0, 1.98, -0.05, 0.2); box(torso, 1.5, 0.9, 0.5, M(shade(tc, -0.15)), 0, 2.1, -0.62, 0.22); box(torso, 1.3, 0.55, 0.08, M(shade(tc, -0.1)), 0, 0.45, 0.52, 0.06); for (const s of [-1, 1]) box(torso, 0.08, 0.7, 0.08, '#f0f0f0', 0.25 * s, 1.5, 0.56, 0.03); }
  if (top === 'jacket' || top === 'suit' || top === 'cop' || top === 'lab' || top === 'raincoat' || top === 'fire') {
    const inner = top === 'suit' ? '#ffffff' : top === 'lab' ? '#cfe3ff' : top === 'cop' ? '#2b3a6c' : top === 'fire' ? '#f2c230' : '#f4f4f4';
    box(torso, 0.7, 1.9, 0.08, M(inner), 0, 1.0, 0.52, 0.03);
    if (top === 'suit') box(torso, 0.22, 1.2, 0.1, '#c8202e', 0, 1.2, 0.56, 0.03);
    if (top === 'cop') box(torso, 0.3, 0.34, 0.1, '#f2c230', -0.55, 1.45, 0.56, 0.04, { metalness: 0.6, roughness: 0.3 });
    if (top === 'fire') for (const y of [0.4, 1.1]) box(torso, 2.04, 0.16, 1.04, '#f2f26a', 0, y, 0, 0.03, { emissive: '#666600', emissiveIntensity: 0.3 });
  }
  if (top === 'overalls') { box(torso, 1.6, 1.1, 1.04, M(pc), 0, 0.55, 0, 0.08); for (const s of [-1, 1]) box(torso, 0.25, 1.0, 1.04, M(pc), 0.55 * s, 1.5, 0, 0.04); }
  if (top === 'vest') box(torso, 2.04, 2.0, 1.04, M(shade(tc, -0.25)), 0, 1.0, 0, 0.1).scale.set(1, 1, 1);
  if (top === 'space') { box(torso, 1.0, 0.6, 0.1, '#2b7de0', 0, 1.3, 0.52, 0.04); }
  if (o.sash) { const s = box(torso, 0.38, 2.75, 0.1, '#c8202e', 0.05, 1.0, 0.56, 0.04); s.rotation.z = 0.72; }
  if (o.cape) { const cp = box(torso, 2.2, 3.6, 0.12, o.cape, 0, 0.3, -0.62, 0.05); cp.rotation.x = 0.12; }
  for (const s of [-1, 1]) {
    const piv = new THREE.Group(); piv.position.set((tw / 2 + 0.5) * s, 1.85, 0); torso.add(piv);
    const sleeve = top === 'tank' || top === 'dress' ? skin : tc;
    box(piv, 0.96, 1.55, 0.96, usePat && sleeve !== skin ? patMat(o.pat === 'raglan' ? 'plain' : o.pat, o.pat === 'raglan' ? shade(tc, -0.3) : tc) : M(o.ghost ? '#f4f6ff' : sleeve), 0, -0.62, 0, 0.14);
    if (!o.ghost && sleeve !== skin) box(piv, 1.0, 0.14, 1.0, M(shade(sleeve, -0.15)), 0, -1.32, 0, 0.05);
    box(piv, 0.86, 0.5, 0.86, M(o.ghost ? '#f4f6ff' : skin), 0, -1.68, 0, 0.14);
    const hand = new THREE.Group(); hand.position.set(0, -1.95, 0.1); piv.add(hand);
    P[s < 0 ? 'rArm' : 'lArm'] = piv; P[s < 0 ? 'rHand' : 'lHand'] = hand;
  }
  const head = new THREE.Group(); head.position.set(0, 2.0, 0); torso.add(head); P.head = head;
  box(head, 0.55, 0.3, 0.55, M(skin), 0, 0.1, 0, 0.05);
  const hs = o.bigHead || 1;
  const hg = new THREE.Group(); head.add(hg); hg.scale.setScalar(hs);
  if (o.alien) { box(hg, 1.5, 1.5, 1.3, '#7ee05a', 0, 0.95, 0, 0.5); for (const s of [-1, 1]) { const a = cyl(hg, 0.05, 0.05, 0.8, '#7ee05a', 0.4 * s, 1.9, 0); a.rotation.z = -0.3 * s; sph(hg, 0.16, '#b6ff8a', 0.55 * s, 2.3, 0); } }
  else { const hm = new THREE.Mesh(headGeo(0.66, 1.24, 0.24), mat(M(skin))); hm.position.set(0, 0.82, 0); hm.castShadow = hm.receiveShadow = true; hg.add(hm); }
  const face = o.alien ? makeFace(hg, 1.12, 0.95, 0.66, { lash: o.fem }) : makeFace(hg, 1.16, 0.84, 0, { lash: o.fem, curve: 0.672 });
  if (o.hair && !o.alien) hairBuild(hg, o.hair, M(o.hc || '#121212'), rng(o.seed || 3));
  const c = { root, P, face, height: 6.1 * hs, headY: 4.85 + (hs - 1) * 0.9, kind: 'human', o };
  c.P.head = head; c.hg = hg;
  if (o.acc) accBuild(c, o.acc, o.ac);
  if (o.hat) hatBuild(hg, o.hat, o.ac);
  if (o.name && !o.noTag) { // name tag sticker
    const t = textBoard(torso, `HELLO\n${o.name}`, 0.85, { bg: '#ffffff', color: '#d01f2b', fs: 70, pad: 18, rad: 10 }); t.position.set(-0.5 + (top === 'hoodie' ? 0 : 0), 1.25, 0.535);
    if (top === 'hoodie') t.position.set(-0.62, 1.3, 0.535);
  }
  if (o.robot) { for (const s of [-1, 1]) box(hg, 0.18, 0.5, 0.18, '#9aa4b0', 0.75 * s, 0.85, 0, 0.05); cyl(hg, 0.04, 0.04, 0.6, '#9aa4b0', 0, 1.7, 0); sph(hg, 0.12, '#ff3b3b', 0, 2.0, 0, { emissive: '#ff0000', emissiveIntensity: 0.6 }); }
  return c;
}
function shade(hex, k) { const c = new THREE.Color(hex); const h = {}; c.getHSL(h); c.setHSL(h.h, h.s, clamp(h.l + k)); return '#' + c.getHexString(); }

// upright toy animals sharing the same rig keys
const ANI = {
  dog: { c: '#c98a4b', b: '#f1d2a8', ear: 'flop', snout: 'long', ec: '#7a4a26', tail: 1 },
  cat: { c: '#ff9f43', b: '#fff1dc', ear: 'point', snout: 'small', tail: 1 },
  pigeon: { c: '#8a93a3', b: '#c9ced6', ear: 0, snout: 'beak', bc: '#f2a33a', wing: 1, neck: '#4fa38a' },
  duck: { c: '#f6f1e2', b: '#ffffff', ear: 0, snout: 'bill', bc: '#ffa21f', wing: 1 },
  chicken: { c: '#f7f2ea', b: '#ffffff', ear: 0, snout: 'beak', bc: '#ffb02e', wing: 1, comb: 1 },
  frog: { c: '#5cc84a', b: '#c8f0a0', ear: 0, snout: 0, frog: 1 },
  bear: { c: '#7a4a26', b: '#c99a6a', ear: 'round', snout: 'small', big: 1.35 },
  penguin: { c: '#22252e', b: '#ffffff', ear: 0, snout: 'beak', bc: '#ffb02e', wing: 1 },
  goat: { c: '#efe8d8', b: '#ffffff', ear: 'side', snout: 'long', horn: 1, beard: 1 },
  sheep: { c: '#4a4a52', b: '#fafaf2', ear: 'side', snout: 'small', wool: 1 },
  cow: { c: '#ffffff', b: '#ffc2d1', ear: 'side', snout: 'pig', horn: 1, spots: 1, big: 1.2 },
  hamster: { c: '#e2a45c', b: '#fff1dc', ear: 'round', snout: 'small', small: 0.7 },
  mouse: { c: '#b8b8c2', b: '#ffd6e0', ear: 'big', snout: 'small', small: 0.6, tail: 1 },
  squirrel: { c: '#c46a2a', b: '#f6d2a8', ear: 'point', snout: 'small', small: 0.7, bush: 1 },
  pony: { c: '#e7b9ff', b: '#fff', ear: 'point', snout: 'long', mane: '#ff6fa8' },
  giraffe: { c: '#f2c230', b: '#fff1c4', ear: 'side', snout: 'long', spots: 1, sc: '#a8622a', neckLong: 1, horn: 1 },
  snail: { c: '#9be06a', b: '#c8f0a0', ear: 0, snout: 0, snail: 1, small: 0.8 },
};
function animal(kind, o = {}) {
  const A = { ...ANI[kind], ...(o.c ? { c: o.c } : {}) };
  const root = new THREE.Group(); const body = new THREE.Group(); root.add(body);
  const P = { body };
  const sc = (A.big || 1) * (A.small || 1);
  body.scale.setScalar(sc);
  for (const s of [-1, 1]) {
    const piv = new THREE.Group(); piv.position.set(0.42 * s, 0.75, 0); body.add(piv);
    if (!A.snail) { box(piv, 0.5, 0.75, 0.55, A.wing || A.frog ? A.bc || A.c : A.c, 0, -0.38, 0.05, 0.15); box(piv, 0.56, 0.2, 0.7, A.bc || shade(A.c, -0.15), 0, -0.68, 0.14, 0.08); }
    P[s < 0 ? 'rLeg' : 'lLeg'] = piv;
  }
  const torso = new THREE.Group(); torso.position.set(0, 0.75, 0); body.add(torso); P.torso = torso;
  if (A.snail) { box(torso, 1.2, 0.5, 2.4, A.c, 0, -0.5, 0.3, 0.25); const shl = sph(torso, 1.0, '#c46a2a', 0, 0.4, -0.4); shl.scale.set(0.7, 1, 1); }
  else {
    box(torso, 1.5, 1.6, 1.2, A.c, 0, 0.8, 0, 0.4);
    box(torso, 1.0, 1.1, 0.12, A.b, 0, 0.7, 0.58, 0.1);
    if (A.wool) for (let i = 0; i < 10; i++) sph(torso, 0.42, A.b, (i % 3 - 1) * 0.5, 0.4 + Math.floor(i / 3) * 0.4, (i % 2) * 0.3 - 0.1);
    if (A.spots) for (let i = 0; i < 5; i++) box(torso, 0.4, 0.35, 0.05, A.sc || '#222', (i % 3 - 1) * 0.45, 0.4 + (i % 2) * 0.7, 0.61, 0.1);
    if (A.tail) { const tl = box(torso, 0.18, 0.9, 0.18, A.c, 0, 0.5, -0.7, 0.08); tl.rotation.x = -0.7; P.tail = tl; }
    if (A.bush) { const tl = sph(torso, 0.6, A.c, 0, 1.2, -0.8); tl.scale.set(0.8, 1.4, 0.8); }
  }
  for (const s of [-1, 1]) {
    const piv = new THREE.Group(); piv.position.set(0.85 * s, 1.35, 0.05); torso.add(piv);
    if (A.wing) { const w = box(piv, 0.25, 1.1, 0.8, shade(A.c, -0.08), 0, -0.45, 0, 0.12); w.rotation.z = 0.1 * s; }
    else if (!A.snail) { box(piv, 0.38, 0.9, 0.4, A.c, 0, -0.4, 0.05, 0.15); box(piv, 0.42, 0.25, 0.45, A.b, 0, -0.85, 0.05, 0.12); }
    const hand = new THREE.Group(); hand.position.set(0, -1.0, 0.15); piv.add(hand);
    P[s < 0 ? 'rArm' : 'lArm'] = piv; P[s < 0 ? 'rHand' : 'lHand'] = hand;
  }
  const head = new THREE.Group(); head.position.set(0, A.snail ? 0.6 : 1.6, A.snail ? 1.1 : 0.05); torso.add(head); P.head = head;
  if (A.neckLong) { box(torso, 0.6, 2.4, 0.6, A.c, 0, 2.6, 0, 0.2); head.position.y = 3.5; }
  const hw = A.frog ? 1.6 : 1.3;
  box(head, hw, 1.15, 1.1, A.c, 0, 0.6, 0, 0.35);
  if (A.neck) box(head, 1.32, 0.3, 1.12, A.neck, 0, 0.08, 0, 0.1);
  if (A.frog) for (const s of [-1, 1]) sph(head, 0.32, A.c, 0.45 * s, 1.2, 0.2);
  const face = makeFace(head, 1.0, A.frog ? 0.68 : 0.72, 0.56);
  const sn = A.snout;
  if (sn === 'long') { box(head, 0.62, 0.4, 0.45, A.b, 0, 0.36, 0.7, 0.14); box(head, 0.24, 0.16, 0.12, '#111', 0, 0.5, 0.94, 0.06); }
  if (sn === 'small') { box(head, 0.2, 0.14, 0.1, '#ff8fa3', 0, 0.55, 0.6, 0.05); }
  if (sn === 'pig') { box(head, 0.7, 0.42, 0.3, A.b, 0, 0.32, 0.62, 0.14); }
  if (sn === 'beak') { const b = cone(head, 0.18, 0.4, A.bc, 0, 0.45, 0.72, 4); b.rotation.x = Math.PI / 2; }
  if (sn === 'bill') box(head, 0.7, 0.18, 0.5, A.bc, 0, 0.38, 0.72, 0.08);
  if (A.comb) for (let i = 0; i < 3; i++) sph(head, 0.16, '#e0303a', 0, 1.25 + i * 0.05, -0.1 + i * 0.2);
  if (A.mane) box(head, 0.3, 1.3, 1.2, A.mane, 0, 1.0, -0.2, 0.12);
  const ec = A.ec || shade(A.c, -0.18);
  for (const s of [-1, 1]) {
    if (A.ear === 'flop') { const e = box(head, 0.28, 0.8, 0.5, ec, 0.72 * s, 0.55, -0.05, 0.12); e.rotation.z = s * 0.2; }
    if (A.ear === 'point') { const e = cone(head, 0.26, 0.55, A.c, 0.42 * s, 1.35, 0, 4); e.rotation.y = Math.PI / 4; }
    if (A.ear === 'round') sph(head, 0.25, A.c, 0.5 * s, 1.2, -0.05);
    if (A.ear === 'big') { const e = cyl(head, 0.42, 0.42, 0.1, A.b, 0.55 * s, 1.3, 0); e.rotation.x = Math.PI / 2; }
    if (A.ear === 'side') { const e = box(head, 0.55, 0.22, 0.3, A.c, 0.8 * s, 0.85, 0, 0.08); e.rotation.z = -0.3 * s; }
    if (A.horn) { const h = cone(head, 0.1, 0.45, '#efe2c0', 0.35 * s, 1.35, -0.1, 8); h.rotation.z = -0.3 * s; }
  }
  if (A.beard) box(head, 0.25, 0.45, 0.2, '#fff', 0, -0.05, 0.55, 0.08);
  const height = (A.snail ? 2 : (A.neckLong ? 5.4 : 3.0)) * sc;
  const c = { root, P, face, height, headY: (A.neckLong ? 4.75 : A.snail ? 1.6 : 2.95) * sc, kind: 'animal', o };
  if (o.hat) { const hg = new THREE.Group(); hg.position.y = -0.35; hg.scale.setScalar(0.92); head.add(hg); hatBuild(hg, o.hat, o.ac); }
  return c;
}
// objects with faces (and small arms)
function objectChar(kind, o = {}) {
  const root = new THREE.Group(); const body = new THREE.Group(); root.add(body);
  const P = { body };
  const torso = new THREE.Group(); body.add(torso); P.torso = torso;
  let h = 3, faceY = 2, faceZ = 0.6, fs = 1.1, armY = 1.5, armX = 1.1, legs = true;
  if (kind === 'toaster') { box(torso, 2.2, 1.8, 1.4, '#c9ced6', 0, 1.6, 0, 0.35, { metalness: 0.5, roughness: 0.3 }); for (const s of [-1, 1]) box(torso, 0.5, 0.1, 1.0, '#333', 0.5 * s, 2.52, 0, 0.03); const tst = new THREE.Group(); torso.add(tst); P.extra = tst; for (const s of [-1, 1]) box(tst, 0.45, 0.8, 0.9, '#d9a35a', 0.5 * s, 2.5, 0, 0.12); h = 3.2; faceY = 1.55; faceZ = 0.71; fs = 1.2; armY = 1.6; armX = 1.25; }
  if (kind === 'fridge') { box(torso, 2.6, 5.2, 1.8, '#f2f4f6', 0, 2.8, 0, 0.25); box(torso, 2.5, 0.06, 0.05, '#c9ced6', 0, 3.8, 0.91, 0.02); box(torso, 0.12, 0.9, 0.15, '#9aa4b0', 0.95, 4.6, 0.95, 0.04); h = 5.6; faceY = 2.6; faceZ = 0.91; fs = 2.0; armY = 3; armX = 1.45; }
  if (kind === 'vacuum') { cyl(torso, 1.1, 1.15, 0.45, '#2c3142', 0, 0.45, 0, 28); cyl(torso, 0.5, 0.5, 0.48, '#3fbf6a', 0, 0.48, 0, 20, { emissive: '#0a5a1a', emissiveIntensity: 0.4 }); h = 1.2; faceY = 0.55; faceZ = 1.1; fs = 0.6; legs = false; armY = 0.5; armX = 1.1; }
  if (kind === 'cactus') { cyl(torso, 0.55, 0.65, 0.8, '#c0663a', 0, 0.4, 0); box(torso, 1.3, 3.2, 1.3, '#4caf50', 0, 2.3, 0, 0.6); for (const s of [-1, 1]) { box(torso, 0.6, 0.5, 0.6, '#4caf50', 0.85 * s, 2.4, 0, 0.25); box(torso, 0.5, 1.0, 0.5, '#4caf50', 1.05 * s, 2.9, 0, 0.22); } for (let i = 0; i < 12; i++) box(torso, 0.04, 0.2, 0.04, '#fff', ((i % 4) - 1.5) * 0.3, 1.2 + Math.floor(i / 4) * 0.9, 0.66, 0.01); h = 3.9; faceY = 2.6; faceZ = 0.66; fs = 1.0; legs = false; armX = 0; }
  if (kind === 'flower') { cyl(torso, 0.4, 0.5, 0.6, '#c0663a', 0, 0.3, 0); box(torso, 0.2, 2, 0.2, '#3fae49', 0, 1.6, 0, 0.05); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; sph(torso, 0.45, '#ff6fa8', Math.cos(a) * 0.65, 3 + Math.sin(a) * 0.65, -0.05); } sph(torso, 0.6, '#ffd23a', 0, 3, 0).scale.z = 0.5; h = 3.8; faceY = 3; faceZ = 0.32; fs = 0.9; legs = false; armX = 0; }
  if (kind === 'rock') { const r = sph(torso, 0.9, '#8a8a94', 0, 0.75, 0); r.scale.set(1.2, 0.85, 1); h = 1.6; faceY = 0.8; faceZ = 0.92; fs = 0.9; legs = false; armX = 0; }
  if (kind === 'hydrant') { cyl(torso, 0.7, 0.8, 2.4, '#e0303a', 0, 1.2, 0); sph(torso, 0.72, '#e0303a', 0, 2.4, 0); cyl(torso, 0.2, 0.2, 0.4, '#e0303a', 0, 3.1, 0); for (const s of [-1, 1]) { const n = cyl(torso, 0.25, 0.25, 0.5, '#c8202e', 0.85 * s, 1.6, 0); n.rotation.z = Math.PI / 2; } h = 3.3; faceY = 1.9; faceZ = 0.74; fs = 0.9; legs = false; armX = 0; }
  if (kind === 'lamp') { cyl(torso, 0.18, 0.24, 6, '#3c4250', 0, 3, 0, 10); box(torso, 1.0, 0.7, 1.0, '#fff6c8', 0, 6.2, 0, 0.15, { emissive: '#fff3b0', emissiveIntensity: 0.4 }); h = 6.6; faceY = 6.2; faceZ = 0.51; fs = 0.8; legs = false; armX = 0; }
  if (kind === 'vending') { box(torso, 2.6, 5.4, 1.8, '#d01f2b', 0, 2.7, 0, 0.15); box(torso, 1.8, 3.2, 0.1, '#bfe6ff', -0.25, 3.3, 0.9, 0.05, { roughness: 0.1 }); for (let i = 0; i < 9; i++) box(torso, 0.4, 0.4, 0.1, SHIRTS[i], -0.85 + (i % 3) * 0.6, 2.2 + Math.floor(i / 3) * 0.9, 0.95, 0.05); h = 5.6; faceY = 4.6; faceZ = 0.96; fs = 1.1; legs = false; armX = 1.5; armY = 3; }
  if (kind === 'fishbowl') { const g = sph(torso, 1.1, '#bfe6ff', 0, 1.1, 0, { transparent: true, opacity: 0.35, roughness: 0.05 }); g.castShadow = false; const f = box(torso, 0.8, 0.6, 0.3, '#ff8a1f', 0, 1.0, 0, 0.2); box(f, 0.4, 0.5, 0.1, '#ff8a1f', -0.55, 0, 0, 0.05); h = 2.3; faceY = 1.05; faceZ = 0.17; fs = 0.5; legs = false; armX = 0; }
  if (kind === 'statue') { const c = humanoid({ skin: '#9aa0a8', stone: 1, top: 'suit', hair: 'slick', hc: '#9aa0a8' }); c.kind = 'human'; c.o = o; return c; }
  if (kind === 'shadow') { const c = humanoid({ skin: '#16161a', top: 'tee', tc: '#16161a', pc: '#16161a', shoes: '#16161a', hair: 'slick', hc: '#0a0a0c' }); c.o = o; return c; }
  const face = makeFace(torso, fs, faceY, faceZ);
  for (const s of [-1, 1]) {
    const piv = new THREE.Group(); piv.position.set(armX * s, armY, 0); torso.add(piv);
    if (armX) { box(piv, 0.14, 1.0, 0.14, '#222', 0, -0.45, 0, 0.05); sph(piv, 0.22, '#fff', 0, -0.95, 0); }
    const hand = new THREE.Group(); hand.position.set(0, -1.0, 0.1); piv.add(hand);
    P[s < 0 ? 'rArm' : 'lArm'] = piv; P[s < 0 ? 'rHand' : 'lHand'] = hand;
    const lp = new THREE.Group(); lp.position.set(0.5 * s, 0.4, 0); body.add(lp);
    if (legs) { box(lp, 0.14, 0.6, 0.14, '#222', 0, -0.1, 0, 0.05); box(lp, 0.4, 0.18, 0.5, '#222', 0, -0.4, 0.1, 0.06); }
    P[s < 0 ? 'rLeg' : 'lLeg'] = lp;
  }
  if (legs) torso.position.y = 0.45;
  P.head = new THREE.Group(); torso.add(P.head);
  if (o.hat) { const hg = new THREE.Group(); hg.position.y = h - 1.5; P.head.add(hg); hatBuild(hg, o.hat, o.ac); }
  return { root, P, face, height: h + (legs ? 0.45 : 0), headY: faceY + (legs ? 0.45 : 0), kind: 'object', o };
}

const ARCH = {
  boy: () => ({ hair: pick(['messy', 'spiky', 'curly', 'fade', 'bowl', 'cap', 'slick']), top: pick(['tee', 'hoodie', 'jacket']) }),
  girl: () => ({ hair: pick(['pony', 'bob', 'long', 'buns', 'braids', 'pigtails', 'puffs']), top: pick(['tee', 'hoodie', 'dress', 'sweater']) }),
  man: () => ({ hair: pick(['messy', 'slick', 'bald', 'fade', 'curly', 'cap']), top: pick(['tee', 'jacket', 'sweater', 'vest']) }),
  woman: () => ({ hair: pick(['bob', 'long', 'bun', 'pony', 'curly']), top: pick(['dress', 'sweater', 'tee', 'jacket']) }),
  kid: () => ({ hair: pick(['messy', 'pony', 'bowl', 'buns', 'curly']), top: pick(['tee', 'hoodie', 'overalls']), scale: 0.78 }),
  baby: () => ({ hair: 'bald', top: 'tee', tc: '#bfe6ff', pc: '#ffffff', scale: 0.5, bigHead: 1.3 }),
  grandma: () => ({ hair: 'bun', hc: '#e8e8e8', top: 'sweater', tc: pick(['#ff9ec2', '#b48ae8', '#8fd0ff']), acc: 'glasses' }),
  grandpa: () => ({ hair: 'bald', hc: '#e8e8e8', top: 'vest', tc: pick(['#8b5a3c', '#4a6fbf', '#6b8f3a']), acc: 'glasses' }),
  mom: () => ({ hair: 'bob', top: 'sweater' }), dad: () => ({ hair: 'slick', top: 'tee' }),
  mayor: () => ({ hair: 'slick', hc: '#8a8a8a', top: 'suit', tc: '#2c3142', pc: '#2c3142', sash: 1, hat: 'top' }),
  cop: () => ({ hair: 'fade', top: 'cop', tc: '#1c2a5c', pc: '#1c2a5c', hat: 'police' }),
  doctor: () => ({ hair: 'slick', top: 'lab', tc: '#f8f8f8', pc: '#5fa8d3', acc: 'glasses' }),
  chef: () => ({ hair: 'messy', top: 'jacket', tc: '#ffffff', pc: '#3c3f47', hat: 'chef' }),
  baker: () => ({ hair: 'bun', top: 'jacket', tc: '#ffffff', pc: '#c9a46a', hat: 'chef' }),
  teacher: () => ({ hair: 'bun', top: 'sweater', tc: '#6b8f3a', pc: '#3c3f47', acc: 'glasses' }),
  principal: () => ({ hair: 'bald', top: 'suit', tc: '#4a3a2a', pc: '#4a3a2a', acc: 'glasses' }),
  judge: () => ({ hair: 'slick', top: 'suit', tc: '#16161a', pc: '#16161a', hat: 'judge' }),
  agent: () => ({ hair: 'slick', top: 'suit', tc: '#33363f', pc: '#2a2c33', acc: 'shades' }),
  buff: () => ({ hair: 'fade', top: 'tank', tc: '#e0473c', buff: 1, acc: 'headband' }),
  mailman: () => ({ hair: 'cap', hc: '#2b5fb0', top: 'tee', tc: '#7fb2ff', pc: '#2b3a6c' }),
  worker: () => ({ hair: 'messy', top: 'vest', tc: '#ff9a1f', hat: 'hard' }),
  robot: () => ({ skin: '#c9ced6', top: 'tee', tc: '#9aa4b0', pc: '#7a8490', hair: 'bald', robot: 1 }),
  alien: () => ({ skin: '#7ee05a', top: 'tee', tc: '#c9ced6', pc: '#9aa4b0', alien: 1 }),
  ghost: () => ({ skin: '#f4f6ff', top: 'tee', tc: '#f4f6ff', ghost: 1, noLegs: 1, hair: 'bald' }),
  genie: () => ({ skin: '#5aa8ff', top: 'vest', tc: '#c84bd6', ghost: 1, noLegs: 1, hair: 'mohawk', hc: '#121212' }),
};
const OBJECTS = new Set(['toaster', 'fridge', 'vacuum', 'cactus', 'flower', 'rock', 'hydrant', 'lamp', 'vending', 'fishbowl', 'statue', 'shadow']);
let charSeed = 1;
function makeCharacter(spec, extra = {}) {
  const k = spec.k;
  const r = rng(500 + EP * 31 + charSeed++ * 13);
  let c;
  if (ANI[k]) c = animal(k, { ...spec, ...extra });
  else if (OBJECTS.has(k)) c = objectChar(k, { ...spec, ...extra });
  else {
    const base = (ARCH[k] || ARCH.man)();
    const o = { skin: pick(Object.values(SKIN), r), tc: pick(SHIRTS, r), pc: pick(PANTS, r), hc: pick(HAIRC.slice(0, 6), r), seed: Math.floor(r() * 100), ...base, ...spec, ...extra };
    if (spec.top && !spec.tc) o.tc = pick(SHIRTS, r);
    if (!o.pat && r() < 0.55) o.pat = pick(PATS, r);
    if (SKIN[o.skin]) o.skin = SKIN[o.skin];
    if (k === 'baby') o.name = null;
    o.fem = ['girl', 'woman', 'grandma', 'mom', 'teacher', 'baker'].includes(k) || ['pony', 'bob', 'long', 'buns', 'braids', 'pigtails', 'puffs', 'bun'].includes(o.hair);
    c = humanoid({ ...o, name: spec.isHero ? spec.n : null });
    if (o.scale) c.root.scale.setScalar(o.scale);
    c.baseScale = o.scale || 1;
  }
  c.baseScale = c.baseScale || 1;
  c.spec = spec;
  return c;
}

// ================= props =================
function prop(kind, o = {}) {
  const g = new THREE.Group(); let w = 1.5, h = 1.5;
  switch (kind) {
    case 'cash': for (let i = 0; i < 6; i++) box(g, 1.2, 0.22, 0.6, '#5fbf4c', (i % 2) * 0.1, 0.11 + i * 0.22, 0, 0.03); box(g, 1.22, 1.3, 0.2, '#f2c230', 0, 0.65, 0, 0.02).scale.set(1, 1, 0.1); break;
    case 'coin': { const c = cyl(g, 0.4, 0.4, 0.1, '#f2c230', 0, 0.4, 0, 22, { metalness: 0.7, roughness: 0.25, emissive: '#5a4500', emissiveIntensity: 0.3 }); c.rotation.x = Math.PI / 2; break; }
    case 'phone': box(g, 0.5, 0.9, 0.08, '#16181d', 0, 0.45, 0, 0.06); box(g, 0.42, 0.78, 0.02, '#4aa6ff', 0, 0.45, 0.05, 0.02, { emissive: '#2a6bff', emissiveIntensity: 0.5 }); w = h = 0.9; break;
    case 'cake': cyl(g, 1.0, 1.0, 0.7, '#ffd6e0', 0, 0.35, 0, 22); cyl(g, 0.75, 0.75, 0.5, '#ff9ec2', 0, 0.95, 0, 22); for (let i = 0; i < 3; i++) { cyl(g, 0.05, 0.05, 0.4, '#7fd1ff', (i - 1) * 0.3, 1.4, 0, 6); sph(g, 0.08, '#ffcc33', (i - 1) * 0.3, 1.65, 0, { emissive: '#ff9900', emissiveIntensity: 1 }); } w = 2; h = 1.7; break;
    case 'pizza': { const p = cyl(g, 1.0, 1.0, 0.12, '#f2b45a', 0, 0.06, 0, 24); cyl(g, 0.88, 0.88, 0.14, '#e0503a', 0, 0.08, 0, 24); for (let i = 0; i < 7; i++) cyl(g, 0.12, 0.12, 0.16, '#b8323a', Math.cos(i) * 0.5, 0.1, Math.sin(i * 1.7) * 0.5, 10); g.rotation.x = o.held ? 1.3 : 0; w = 2; h = 0.4; break; }
    case 'sandwich': box(g, 1.2, 0.2, 1.0, '#e8c07a', 0, 0.1, 0, 0.08); box(g, 1.25, 0.12, 1.05, '#5fbf4c', 0, 0.25, 0, 0.04); box(g, 1.2, 0.14, 1.0, '#e0503a', 0, 0.36, 0, 0.04); box(g, 1.2, 0.2, 1.0, '#e8c07a', 0, 0.52, 0, 0.08); break;
    case 'trophy': cyl(g, 0.5, 0.6, 0.35, '#6b4a3a', 0, 0.18, 0); cyl(g, 0.12, 0.12, 0.6, '#f2c230', 0, 0.65, 0, 12, { metalness: 0.7, roughness: 0.25 }); cyl(g, 0.65, 0.3, 0.9, '#f2c230', 0, 1.4, 0, 20, { metalness: 0.7, roughness: 0.25, emissive: '#4a3500', emissiveIntensity: 0.3 }); h = 2; break;
    case 'crown': hatBuild(g, 'crown'); g.children.forEach((m) => (m.position.y -= 1.55)); h = 0.6; break;
    case 'book': box(g, 0.9, 1.2, 0.25, '#c8202e', 0, 0.6, 0, 0.04); box(g, 0.85, 1.1, 0.22, '#fff8e6', 0.04, 0.6, 0, 0.02); break;
    case 'laptop': box(g, 1.4, 0.08, 1.0, '#c9ced6', 0, 0.04, 0, 0.03); { const s = box(g, 1.4, 0.95, 0.06, '#c9ced6', 0, 0.5, -0.5, 0.03); s.rotation.x = -0.2; const sc = box(g, 1.25, 0.8, 0.02, '#4aa6ff', 0, 0.5, -0.46, 0.02, { emissive: '#2a6bff', emissiveIntensity: 0.5 }); sc.rotation.x = -0.2; } break;
    case 'mic': cyl(g, 0.05, 0.05, 3.5, '#333', 0, 1.75, 0, 8); sph(g, 0.22, '#555', 0, 3.6, 0); cyl(g, 0.5, 0.6, 0.1, '#333', 0, 0.05, 0); h = 3.8; break;
    case 'balloon': { const r = pick(['#ff3b3b', '#3fbf6a', '#ffd23a', '#2fb8d8']); for (let i = 0; i < 3; i++) { const c = ['#ff3b3b', '#3fbf6a', '#ffd23a'][i]; const b = sph(g, 0.6, c, (i - 1) * 0.6, 3.4 + (i % 2) * 0.4, 0, { roughness: 0.2 }); b.scale.y = 1.2; cyl(g, 0.01, 0.01, 3, '#eee', (i - 1) * 0.3, 1.6, 0, 4).rotation.z = (i - 1) * 0.2; } h = 4.5; break; }
    case 'gift': box(g, 1.0, 0.9, 1.0, '#ff6fa8', 0, 0.45, 0, 0.06); box(g, 1.04, 0.94, 0.2, '#ffd23a', 0, 0.45, 0, 0.03); box(g, 0.2, 0.94, 1.04, '#ffd23a', 0, 0.45, 0, 0.03); break;
    case 'box': box(g, 1.4, 1.0, 1.0, '#c9a46a', 0, 0.5, 0, 0.05); break;
    case 'bag': sph(g, 0.6, '#c9a46a', 0, 0.6, 0).scale.y = 1.1; box(g, 0.3, 0.4, 0.3, '#c9a46a', 0, 1.25, 0, 0.1); break;
    case 'burger': cyl(g, 0.6, 0.5, 0.25, '#e8a85a', 0, 0.12, 0); cyl(g, 0.62, 0.62, 0.2, '#6b3a1e', 0, 0.35, 0); cyl(g, 0.66, 0.66, 0.08, '#5fbf4c', 0, 0.48, 0); sph(g, 0.6, '#e8a85a', 0, 0.55, 0).scale.y = 0.6; h = 1; break;
    case 'icecream': cone(g, 0.3, 0.9, '#e8b878', 0, 0.45, 0).rotation.x = Math.PI; sph(g, 0.36, '#ff9ec2', 0, 1.0, 0); sph(g, 0.3, '#fff3d6', 0, 1.4, 0); h = 1.7; break;
    case 'flower': box(g, 0.1, 1.2, 0.1, '#3fae49', 0, 0.6, 0, 0.03); for (let i = 0; i < 5; i++) sph(g, 0.2, '#ff6fa8', Math.cos(i * 1.26) * 0.25, 1.3 + Math.sin(i * 1.26) * 0.25, 0); sph(g, 0.15, '#ffd23a', 0, 1.3, 0.05); break;
    case 'letter': case 'ticket': case 'card': box(g, 1.0, 0.7, 0.04, kind === 'card' ? '#7fd1ff' : '#fffef4', 0, 0.35, 0, 0.02); box(g, 0.7, 0.05, 0.05, '#c9c4b0', 0, 0.45, 0.02, 0.01); box(g, 0.7, 0.05, 0.05, '#c9c4b0', 0, 0.3, 0.02, 0.01); w = 1; h = 0.7; break;
    case 'bread': box(g, 1.1, 0.6, 0.7, '#e0a050', 0, 0.3, 0, 0.28); break;
    case 'scissors': for (const s of [-1, 1]) { const b = box(g, 0.12, 1.0, 0.06, '#c9ced6', 0.1 * s, 0.6, 0, 0.02, { metalness: 0.6 }); b.rotation.z = 0.25 * s; } break;
    case 'car': case 'police': case 'icetruck': case 'bus': return vehicle(kind, o);
    case 'rocket': cyl(g, 1.1, 1.1, 5, '#f4f4f4', 0, 3.5, 0); cone(g, 1.1, 2, '#e0303a', 0, 7, 0); for (let i = 0; i < 3; i++) { const f = box(g, 0.15, 1.6, 1.2, '#e0303a', 0, 1.4, 0, 0.05); f.rotation.y = i * 2.09; f.translateZ(1.2); } const wi = cyl(g, 0.4, 0.4, 0.1, '#7fd1ff', 0, 4.5, 1.1, 20); wi.rotation.x = Math.PI / 2; h = 8; w = 3; break;
    case 'ufo': { const s = sph(g, 2.2, '#c9ced6', 0, 0, 0, { metalness: 0.6, roughness: 0.25 }); s.scale.y = 0.3; const d = sph(g, 1.0, '#7fe0ff', 0, 0.5, 0, { transparent: true, opacity: 0.7 }); for (let i = 0; i < 8; i++) sph(g, 0.15, '#ffd23a', Math.cos(i * 0.785) * 2, -0.1, Math.sin(i * 0.785) * 2, { emissive: '#ffcc00', emissiveIntensity: 1 }); const beam = cone(g, 2.2, 8, '#bfffb0', 0, -4.2, 0, 24, { transparent: true, opacity: 0.25, emissive: '#bfffb0', emissiveIntensity: 0.6, depthWrite: false }); beam.castShadow = false; g.position.y = 9; h = 10; w = 5; break; }
    case 'bed': box(g, 3, 0.8, 5, '#8b5a3c', 0, 0.4, 0, 0.1); box(g, 2.9, 0.4, 4.6, '#ffffff', 0, 1.0, 0.1, 0.15); box(g, 2.9, 0.42, 3.0, o.c || '#7fb2ff', 0, 1.05, 0.9, 0.12); box(g, 1.4, 0.4, 0.8, '#ffffff', 0, 1.35, -1.7, 0.2); box(g, 3, 2, 0.3, '#8b5a3c', 0, 1.2, -2.4, 0.08); h = 2; w = 3; break;
    case 'couch': box(g, 4.4, 1.0, 1.8, o.c || '#d94a4a', 0, 0.8, 0, 0.2); box(g, 4.4, 1.6, 0.5, o.c || '#d94a4a', 0, 1.6, -0.75, 0.2); for (const s of [-1, 1]) box(g, 0.5, 1.4, 1.8, o.c || '#d94a4a', 2.1 * s, 1.0, 0, 0.2); h = 2.4; w = 4.4; break;
    case 'tv': box(g, 3, 1.9, 0.2, '#16181d', 0, 2.6, 0, 0.05); box(g, 2.8, 1.7, 0.05, '#4aa6ff', 0, 2.6, 0.1, 0.02, { emissive: '#3a8aff', emissiveIntensity: 0.6 }); box(g, 2, 1.6, 1.0, '#8b5a3c', 0, 0.8, 0, 0.06); h = 3.6; w = 3; break;
    case 'desk': box(g, 3.4, 0.25, 1.6, '#8b5a3c', 0, 2.2, 0, 0.05); for (const s of [-1, 1]) box(g, 0.25, 2.1, 1.4, '#7a4424', 1.55 * s, 1.05, 0, 0.04); h = 2.3; w = 3.4; break;
    case 'table': cyl(g, 1.4, 1.4, 0.2, '#b07a48', 0, 2.0, 0, 24); cyl(g, 0.15, 0.15, 2.0, '#6b4a3a', 0, 1.0, 0, 10); h = 2.1; w = 2.8; break;
    case 'chair': box(g, 1.5, 0.25, 1.5, '#8b5a3c', 0, 1.6, 0, 0.05); box(g, 1.5, 1.6, 0.2, '#8b5a3c', 0, 2.4, -0.7, 0.05); for (const a of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(g, 0.15, 1.6, 0.15, '#6b4a3a', 0.6 * a[0], 0.8, 0.6 * a[1], 0.03); break;
    case 'fridge': box(g, 2.6, 5.2, 1.8, '#f2f4f6', 0, 2.6, 0, 0.25); h = 5.2; w = 2.6; break;
    case 'freezer': box(g, 3.2, 2.0, 1.6, '#f2f4f6', 0, 1.0, 0, 0.2); box(g, 3.0, 0.1, 1.4, '#bfe6ff', 0, 2.02, 0, 0.03); for (let i = 0; i < 4; i++) sph(g, 0.3, ['#ff9ec2', '#fff3d6', '#8b5a3c', '#9ad13b'][i], -1.1 + i * 0.7, 2.1, 0); w = 3.2; h = 2.2; break;
    case 'cone': cone(g, 0.45, 1.3, '#ff7a1f', 0, 0.7, 0, 16); box(g, 1.0, 0.1, 1.0, '#ff7a1f', 0, 0.05, 0, 0.03); cyl(g, 0.32, 0.36, 0.18, '#fff', 0, 0.75, 0, 16); break;
    case 'egg': { const e = sph(g, 0.45, '#fff6e6', 0, 0.5, 0); e.scale.y = 1.3; w = 1; h = 1.1; break; }
    case 'fish': box(g, 1.0, 0.5, 0.25, '#7fb2ff', 0, 0.3, 0, 0.2); break;
    case 'ladder': for (const s of [-1, 1]) box(g, 0.15, 9, 0.15, '#c9a46a', 0.6 * s, 4.5, 0, 0.03); for (let i = 0; i < 12; i++) box(g, 1.2, 0.1, 0.12, '#c9a46a', 0, 0.5 + i * 0.75, 0, 0.02); h = 9; break;
    case 'wrench': box(g, 0.15, 1.2, 0.1, '#9aa4b0', 0, 0.6, 0, 0.03, { metalness: 0.6 }); box(g, 0.45, 0.3, 0.1, '#9aa4b0', 0, 1.25, 0, 0.05, { metalness: 0.6 }); break;
    case 'cup': case 'milk': cyl(g, 0.3, 0.25, 0.7, kind === 'milk' ? '#fff' : '#ffe14a', 0, 0.35, 0, 14); if (kind === 'cup') cyl(g, 0.27, 0.27, 0.05, '#fff6a0', 0, 0.68, 0, 14); break;
    case 'camera': box(g, 0.9, 0.6, 0.5, '#2a2a2e', 0, 0.3, 0, 0.08); cyl(g, 0.22, 0.22, 0.3, '#111', 0, 0.3, 0.35, 14).rotation.x = Math.PI / 2; break;
    case 'spider': sph(g, 0.3, '#16161a', 0, 0.3, 0); for (let i = 0; i < 8; i++) { const l = box(g, 0.6, 0.05, 0.05, '#16161a', (i < 4 ? -1 : 1) * 0.35, 0.3, ((i % 4) - 1.5) * 0.15, 0.01); l.rotation.z = (i < 4 ? 1 : -1) * 0.5; } break;
    case 'soup': cyl(g, 0.7, 0.5, 0.6, '#f4f4f4', 0, 0.3, 0, 20); cyl(g, 0.65, 0.65, 0.05, '#e0703a', 0, 0.58, 0, 20); break;
    case 'salad': cyl(g, 0.7, 0.5, 0.5, '#f4f4f4', 0, 0.25, 0, 20); for (let i = 0; i < 8; i++) sph(g, 0.22, i % 3 ? '#5fbf4c' : '#e0503a', Math.cos(i) * 0.35, 0.55, Math.sin(i) * 0.35); break;
    case 'pancakes': for (let i = 0; i < 5; i++) cyl(g, 0.6, 0.6, 0.14, '#e8b060', 0, 0.1 + i * 0.15, 0, 20); box(g, 0.3, 0.12, 0.3, '#ffe680', 0, 0.86, 0, 0.05); break;
    case 'carrot': cone(g, 0.18, 0.9, '#ff8a1f', 0, 0.45, 0, 10).rotation.x = Math.PI; for (let i = 0; i < 3; i++) box(g, 0.06, 0.4, 0.06, '#3fae49', (i - 1) * 0.08, 1.05, 0, 0.02); break;
    case 'apple': sph(g, 0.35, '#e0303a', 0, 0.4, 0); box(g, 0.05, 0.2, 0.05, '#6b4a3a', 0, 0.8, 0, 0.02); break;
    case 'broccoli': box(g, 0.25, 0.6, 0.25, '#7fc85a', 0, 0.3, 0, 0.08); for (let i = 0; i < 5; i++) sph(g, 0.3, '#3a9a3a', Math.cos(i * 1.25) * 0.25, 0.8, Math.sin(i * 1.25) * 0.25); break;
    case 'chips': box(g, 0.7, 0.9, 0.2, '#ffd23a', 0, 0.45, 0, 0.1); break;
    case 'microwave': box(g, 1.6, 1.0, 1.0, '#e8e8e8', 0, 0.5, 0, 0.08); box(g, 1.0, 0.7, 0.05, '#2a2a2e', -0.2, 0.5, 0.5, 0.03); w = 1.6; break;
    case 'tie': box(g, 0.3, 1.0, 0.05, '#c8202e', 0, 0.5, 0, 0.05); break;
    case 'fly': sph(g, 0.4, '#2a2a2e', 0, 0.4, 0); for (const s of [-1, 1]) { const wng = box(g, 0.6, 0.05, 0.35, '#cfe6ff', 0.45 * s, 0.6, 0, 0.1, { transparent: true, opacity: 0.6 }); wng.rotation.z = 0.4 * s; } break;
    case 'rock': case 'pebble': { const r = sph(g, kind === 'rock' ? 0.5 : 0.3, '#8a8a94', 0, 0.35, 0); r.scale.set(1.2, 0.85, 1); break; }
    case 'shoe': box(g, 0.6, 0.35, 1.0, '#e0473c', 0, 0.18, 0, 0.12); break;
    case 'globe': cyl(g, 0.4, 0.5, 0.2, '#8b5a3c', 0, 0.1, 0); sph(g, 0.8, '#3a8aff', 0, 1.1, 0); for (let i = 0; i < 4; i++) sph(g, 0.35, '#5fbf4c', Math.cos(i * 1.6) * 0.55, 1.1 + Math.sin(i) * 0.3, Math.sin(i * 1.6) * 0.55); h = 2; break;
    case 'map': box(g, 3, 2, 0.1, '#fff6d6', 0, 3, 0, 0.03); for (let i = 0; i < 4; i++) box(g, 0.6, 0.4, 0.05, '#5fbf4c', -0.9 + i * 0.6, 3 + (i % 2) * 0.4, 0.06, 0.1); h = 4; break;
    case 'podium': box(g, 2.2, 3.2, 1.4, '#8b5a3c', 0, 1.6, 0, 0.1); box(g, 1.4, 0.8, 0.1, '#f2c230', 0, 2.2, 0.72, 0.05); h = 3.2; w = 2.2; break;
    case 'stand': box(g, 3.4, 2.0, 1.4, '#ffe14a', 0, 1.0, 0, 0.1); for (const s of [-1, 1]) box(g, 0.15, 2.4, 0.15, '#8b5a3c', 1.55 * s, 3.2, 0.6, 0.03); box(g, 3.8, 0.2, 1.8, '#ff6fa8', 0, 4.4, 0.4, 0.05); for (let i = 0; i < 3; i++) cyl(g, 0.25, 0.22, 0.6, '#fff26a', -0.8 + i * 0.8, 2.3, 0.2, 12); h = 4.5; w = 3.8; break;
    case 'vault': cyl(g, 2.3, 2.3, 0.6, '#9aa4b0', 0, 2.5, 0, 28, { metalness: 0.7, roughness: 0.3 }).rotation.x = Math.PI / 2; for (let i = 0; i < 4; i++) box(g, 0.2, 2.4, 0.2, '#6b737e', 0, 2.5, 0.35, 0.05).rotation.z = i * 0.785; h = 4.8; w = 4.6; break;
    case 'bars': for (let i = 0; i < 9; i++) cyl(g, 0.08, 0.08, 6, '#6b737e', -4 + i, 3, 0, 8, { metalness: 0.7 }); box(g, 9, 0.25, 0.25, '#6b737e', 0, 5.8, 0, 0.05); box(g, 9, 0.25, 0.25, '#6b737e', 0, 0.2, 0, 0.05); h = 6; w = 9; break;
    case 'chain': for (let i = 0; i < 6; i++) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.07, 8, 14), mat('#9aa4b0', { metalness: 0.7 })); t.position.set(-1.2 + i * 0.45, 2.6, 0); t.rotation.y = i % 2 ? Math.PI / 2 : 0; g.add(t); } box(g, 0.6, 0.6, 0.3, '#f2c230', 0, 2.2, 0.1, 0.06, { metalness: 0.6 }); break;
    case 'sign': { cyl(g, 0.1, 0.1, 4, '#9aa4b0', 0, 2, 0, 8); const b = textBoard(g, (o.text || 'SIGN').replace(/_/g, '\n'), 2.2, { bg: '#ffffff', border: '#d01f2b', color: '#111', fs: 110 }); b.position.set(0, 4.2, 0.12); h = 5.4; break; }
    case 'trafficlight': box(g, 0.2, 5, 0.2, '#3c4250', 0, 2.5, 0, 0.05); box(g, 0.8, 2.2, 0.6, '#222', 0, 5.6, 0, 0.1); ['#ff3b3b', '#ffd23a', '#3fbf6a'].forEach((c, i) => sph(g, 0.25, c, 0, 6.3 - i * 0.7, 0.3, { emissive: c, emissiveIntensity: 0.3 })); h = 6.8; break;
    case 'wheel': { const t = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.12, 10, 30), mat('#ff6fa8')); t.position.y = 1.5; g.add(t); box(g, 0.2, 1.5, 0.2, '#9aa4b0', 0, 0.75, 0, 0.05); h = 2.9; break; }
    case 'turntable': box(g, 3.2, 2.2, 1.4, '#2a2a2e', 0, 1.1, 0, 0.1); for (const s of [-1, 1]) cyl(g, 0.55, 0.55, 0.08, '#16161a', 0.8 * s, 2.25, 0, 22); box(g, 3.3, 0.2, 0.1, '#c84bd6', 0, 1.6, 0.71, 0.03, { emissive: '#c84bd6', emissiveIntensity: 1 }); h = 2.4; w = 3.2; break;
    case 'blender': cyl(g, 0.6, 0.7, 0.6, '#2a2a2e', 0, 0.3, 0); cyl(g, 0.7, 0.5, 1.6, '#bfe6ff', 0, 1.4, 0, 18, { transparent: true, opacity: 0.6 }); h = 2.2; break;
    case 'corn': box(g, 0.4, 1.2, 0.4, '#ffd23a', 0, 0.6, 0, 0.18); for (const s of [-1, 1]) { const l = box(g, 0.25, 1.0, 0.1, '#3fae49', 0.2 * s, 0.4, 0, 0.05); l.rotation.z = 0.3 * s; } break;
    case 'candle': cyl(g, 0.2, 0.2, 1.0, '#fff6e6', 0, 0.5, 0, 12); sph(g, 0.14, '#ffb02e', 0, 1.15, 0, { emissive: '#ff8800', emissiveIntensity: 1.5 }); break;
    case 'leaf': { const l = sph(g, 0.6, '#5fbf4c', 0, 0.1, 0); l.scale.set(1, 0.15, 0.6); break; }
    case 'pan': cyl(g, 0.8, 0.7, 0.2, '#2a2a2e', 0, 0.1, 0, 20); break;
    case 'tree': { const tr = makeTree(g, 0, 0, rng(3)); h = 7; w = 3; break; }
    case 'moon': case 'moonface': { const m = sph(g, 2.5, '#f4f0d0', 0, 3, 0, { emissive: '#bdb78a', emissiveIntensity: 0.5 }); if (kind === 'moonface') { const f = makeFace(g, 3.2, 3.2, 2.55); f('happy'); } h = 5.5; w = 5; break; }
    case 'clocktower': landmarkBuild(g, 'clocktower'); h = 18; w = 6; break;
    case 'well': cyl(g, 1.4, 1.5, 1.4, '#9aa0a8', 0, 0.7, 0, 18); cyl(g, 1.2, 1.2, 0.1, '#3a8aff', 0, 1.3, 0, 18); for (const s of [-1, 1]) box(g, 0.2, 2.6, 0.2, '#8b5a3c', 1.2 * s, 2.3, 0, 0.03); { const rf = cone(g, 2.0, 1.2, '#c8202e', 0, 4.1, 0, 4); rf.rotation.y = Math.PI / 4; } h = 4.8; w = 3; break;
    case 'jello': box(g, 3, 1.6, 3, '#ff3b5a', 0, 0.8, 0, 0.5, { transparent: true, opacity: 0.8, roughness: 0.1 }); break;
    case 'ball': sph(g, 0.6, '#ff8a1f', 0, 0.6, 0); break;
    default: box(g, 1, 1, 1, '#ff6fa8', 0, 0.5, 0, 0.1);
  }
  g.userData = { w, h, kind };
  return g;
}
function vehicle(kind, o = {}) {
  const g = new THREE.Group();
  const isBus = kind === 'bus', isTruck = kind === 'icetruck';
  const L = isBus ? 9 : isTruck ? 7 : 6.2, Wd = 3.2;
  const col = o.c || (kind === 'police' ? '#f4f4f4' : isBus ? '#ffcf1a' : isTruck ? '#ffffff' : pick(['#e0303a', '#2b7de0', '#3fbf6a', '#ffb02e', '#c84bd6']));
  box(g, Wd, 1.3, L, col, 0, 1.15, 0, 0.3);
  if (isBus || isTruck) {
    box(g, Wd, 3.0, L * (isBus ? 0.95 : 0.6), col, 0, 3.2, isBus ? 0 : -L * 0.18, 0.25);
    for (let i = 0; i < (isBus ? 5 : 2); i++) for (const s of [-1, 1]) box(g, 0.1, 1.1, 1.2, '#bfe6ff', (Wd / 2 + 0.02) * s, 3.5, (isBus ? -3.4 : -2.4) + i * 1.6, 0.04, { roughness: 0.1 });
    box(g, Wd - 0.4, 1.3, 0.1, '#bfe6ff', 0, 3.4, isBus ? L / 2 - 0.2 : 0.95, 0.04, { roughness: 0.1 });
    if (isBus) { box(g, Wd + 0.04, 0.3, L, '#16181d', 0, 2.2, 0, 0.03); }
    if (isTruck) { const s = textBoard(g, (o.text || 'ICE CREAM').replace(/_/g, ' '), 3.2, { bg: '#ff6fa8', color: '#fff', fs: 90 }); s.position.set(0, 5.2, -0.8); const ic = prop('icecream'); ic.scale.setScalar(1.6); ic.position.set(0, 4.8, -2.2); g.add(ic); }
  } else {
    box(g, Wd - 0.2, 0.9, 2.0, kind === 'police' ? '#16181d' : shade(col, -0.1), 0, 1.25, L / 2 - 1.0, 0.25);
    box(g, 2.9, 0.08, 0.1, '#bfe6ff', 0, 2.1, 0.8, 0.03);
    { const ws = box(g, 2.9, 0.9, 0.08, '#bfe6ff', 0, 2.25, 0.75, 0.03, { transparent: true, opacity: 0.45, roughness: 0.05 }); ws.rotation.x = -0.35; }
    for (const x of [-0.75, 0.75]) { box(g, 1.2, 1.4, 0.35, '#3a3d45', x, 2.0, -0.6, 0.12); }
    box(g, 2.9, 0.5, 2.4, '#3a3d45', 0, 1.75, -0.2, 0.1);
    if (kind === 'police') { const bR = box(g, 1.0, 0.35, 0.5, '#ff2a2a', -0.55, 3.0, -0.6, 0.1, { emissive: '#ff0000', emissiveIntensity: 1.5 }); const bB = box(g, 1.0, 0.35, 0.5, '#2a6bff', 0.55, 3.0, -0.6, 0.1, { emissive: '#0040ff', emissiveIntensity: 1.5 }); box(g, 0.1, 1.1, 0.1, '#ccc', 0, 2.4, -0.6, 0.03); g.userData.lights = [bR, bB]; bR.material = bR.material.clone(); bB.material = bB.material.clone(); }
    const sw = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.06, 8, 20), mat('#16181d')); sw.position.set(-0.75, 2.45, 0.45); sw.rotation.x = -0.6; g.add(sw);
  }
  for (const s of [-1, 1]) box(g, 0.6, 0.35, 0.1, '#fff7c4', s * 1.1, 1.4, L / 2 + 0.01, 0.08, { emissive: '#fff2a0', emissiveIntensity: 0.6 });
  for (const [x, z] of [[-1.6, L / 2 - 1.3], [1.6, L / 2 - 1.3], [-1.6, -L / 2 + 1.3], [1.6, -L / 2 + 1.3]]) { const w = cyl(g, 0.7, 0.7, 0.5, '#1b1b1f', x, 0.7, z, 18); w.rotation.z = Math.PI / 2; const hb = cyl(g, 0.32, 0.32, 0.52, '#c9ced6', x, 0.7, z, 10); hb.rotation.z = Math.PI / 2; }
  g.userData = { w: Wd, h: isBus || isTruck ? 4.8 : 3, kind, L, seat: isBus ? [-0.8, 1.5, L / 2 - 1.6] : [-0.75, 1.55, -0.2] };
  return g;
}

// ================= town =================
const TOWN = ST.town;
const PAL = {
  pastel: ['#ffb3c7', '#ffe08a', '#a9e5ff', '#c4f0a8', '#ffc59a', '#d9c4ff', '#ffffff'],
  warm: ['#ffcf8a', '#ffb07a', '#f2e0c0', '#ff9a7a', '#ffe7a8', '#e8c7a0'],
  cool: ['#a9d8ff', '#c9e6ff', '#e6f2ff', '#b8c8ff', '#d0f0f0', '#ffffff'],
  bright: ['#ff6f6f', '#ffd23a', '#4ac0ff', '#7ae06a', '#ff9ad5', '#b08aff'],
  earth: ['#e8c7a0', '#c9a46a', '#f2e0c0', '#b8d0a0', '#d8b890', '#f0e8d8'],
  beach: ['#ffffff', '#a9f0ff', '#ffe08a', '#ffc0d8', '#b0ffe0', '#7fd8ff'],
  green: ['#c4f0a8', '#e6ffd0', '#a8e0b0', '#f0f8d8', '#d0e8a0'],
  dark: ['#6b6b8a', '#8a7aa8', '#5a6a7a', '#7a6a6a', '#9a8ab0'],
  city: ['#d0d8e8', '#a8b8d0', '#e8e8f0', '#f0d8c0', '#c0d0e0', '#ffe0a8'],
  farm: ['#e0503a', '#f2e0c0', '#ffffff', '#ffd08a', '#d8b890'],
  clean: ['#ffffff', '#e8f4ff', '#f0f0f0', '#d8ecff', '#fff4e0'],
  neon: ['#ff6fd8', '#6f8aff', '#8affd8', '#ffd86f', '#c86fff'],
  desert: ['#f2d0a0', '#e8b880', '#f8e0c0', '#d8a070', '#fff0d8'],
};
const ROOFS = ['#d94a4a', '#3c6fd6', '#7a4a32', '#2f8f5a', '#e07b2c', '#5a5a6a'];
const GROUND = { grass: ['#5fbf4c', '#56b244'], snow: ['#f4f8ff', '#e2ecf8'], sand: ['#f2d79a', '#e8c987'], autumn: ['#8fbf4c', '#82b044'] };
const SKY = {
  day: ['#3f9dff', '#9fd3ff', '#e4f4ff'], sunset: ['#5a4aa8', '#ff8a6a', '#ffd08a'], night: ['#060a24', '#16245a', '#2c3a78'],
  purple: ['#3a1a6a', '#8a4ad8', '#ffa8d8'], gray: ['#6a7a8a', '#9aa8b4', '#c8d0d8'],
};
function skyTex(kind) {
  const s = SKY[kind] || SKY.day;
  return canvasTex(16, 512, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, s[0]); gr.addColorStop(0.55, s[1]); gr.addColorStop(1, s[2]); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
}
function studTex(base, line, rep = 120) { return canvasTex(128, 128, (g) => { g.fillStyle = base; g.fillRect(0, 0, 128, 128); g.strokeStyle = line; g.lineWidth = 3; g.strokeRect(0, 0, 128, 128); g.fillStyle = line; g.beginPath(); g.arc(64, 64, 20, 0, 7); g.fill(); g.fillStyle = base; g.beginPath(); g.arc(61, 61, 16, 0, 7); g.fill(); }, [rep, rep]); }
function makeTree(p, x, z, r, type = TOWN.trees) {
  const g = new THREE.Group(); g.position.set(x, 0, z); p.add(g);
  if (type === 'palm') {
    let y = 0; for (let i = 0; i < 6; i++) { const s = box(g, 0.6 - i * 0.03, 1.2, 0.6 - i * 0.03, '#a07040', i * 0.12, y + 0.6, 0, 0.1); s.rotation.z = -0.08; y += 1.15; }
    for (let i = 0; i < 7; i++) { const l = box(g, 0.5, 0.12, 3.2, i % 2 ? '#3fae49' : '#4cc256', 0.7, y + 0.2, 0, 0.05); l.rotation.y = i / 7 * Math.PI * 2; l.rotation.x = 0.35; l.translateZ(1.4); }
  } else if (type === 'pine') {
    box(g, 0.6, 1.6, 0.6, '#7a5232', 0, 0.8, 0, 0.08);
    const snow = TOWN.ground === 'snow';
    for (let i = 0; i < 3; i++) { const c = cone(g, 2.0 - i * 0.5, 2.2, '#2f8f4a', 0, 2.4 + i * 1.3, 0, 8); if (snow) cone(g, 1.0 - i * 0.25, 1.0, '#ffffff', 0, 3.0 + i * 1.3, 0, 8); }
  } else if (type === 'cactus') {
    box(g, 0.9, 3.6, 0.9, '#4caf50', 0, 1.8, 0, 0.4); for (const s of [-1, 1]) { box(g, 0.8, 0.5, 0.5, '#4caf50', 0.6 * s, 1.8 + s * 0.3, 0, 0.2); box(g, 0.5, 1.2, 0.5, '#4caf50', 0.85 * s, 2.4 + s * 0.3, 0, 0.2); }
  } else if (type === 'dead') {
    box(g, 0.5, 3.5, 0.5, '#4a3a3a', 0, 1.75, 0, 0.08); for (let i = 0; i < 4; i++) { const b = box(g, 0.2, 1.6, 0.2, '#4a3a3a', 0, 3 + i * 0.3, 0, 0.05); b.rotation.z = (i % 2 ? 1 : -1) * 0.8; b.rotation.y = i; }
  } else if (type === 'willow') {
    box(g, 0.7, 2.8, 0.7, '#7a5232', 0, 1.4, 0, 0.08); sph(g, 2.0, '#6cbf4c', 0, 4.0, 0).scale.y = 0.8; for (let i = 0; i < 8; i++) box(g, 0.3, 2.2, 0.3, '#5aa83c', Math.cos(i * 0.785) * 1.7, 2.8, Math.sin(i * 0.785) * 1.7, 0.1);
  } else {
    const gc = TOWN.ground === 'autumn' ? pick(['#e0803a', '#f2b030', '#d0503a'], r) : pick(['#3fae49', '#4cc256', '#36a043'], r);
    cyl(g, 0.3, 0.42, 3.0, '#7a5232', 0, 1.5, 0, 10); sph(g, 1.9, gc, 0, 4.2, 0); sph(g, 1.3, shade(gc, 0.06), 0.9, 4.9, 0.4); sph(g, 1.3, shade(gc, -0.05), -0.9, 4.6, -0.3); sph(g, 1.1, gc, 0.2, 5.6, -0.2);
  }
  return g;
}
const NIGHT_MATS = [];
function house(p, x, z, face, r) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = face; p.add(g);
  const pal = PAL[TOWN.pal] || PAL.pastel;
  const w = 7 + r() * 1.5, h = 4.6 + r() * 2.4, d = 6;
  const col = pick(pal, r);
  box(g, w, h, d, col, 0, h / 2, 0, 0.15);
  const two = r() > 0.6; if (two) box(g, w * 0.6, 3, d - 1, col, -w * 0.15, h + 1.5, -0.3, 0.12);
  const rh = two ? h + 3 : h;
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, (w / 2 + 0.6) * 1.15, d + 0.8, 3, 1), mat(pick(ROOFS, r)));
  roof.rotation.order = 'ZXY'; roof.rotation.set(Math.PI / 2, 0, Math.PI); roof.scale.set(1, 1, 0.62); roof.position.set(0, rh + 1.45, 0); roof.castShadow = true; g.add(roof);
  if (TOWN.ground === 'snow') { const sr = roof.clone(); sr.material = mat('#ffffff'); sr.scale.set(0.98, 1.02, 0.3); sr.position.y += 0.5; g.add(sr); }
  // siding lines
  for (let yy = 0.6; yy < h - 0.2; yy += 0.55) box(g, w + 0.04, 0.05, d + 0.04, shade(col, -0.08), 0, yy, 0, 0.01);
  box(g, w + 0.2, 0.3, d + 0.2, shade(col, -0.25), 0, 0.15, 0, 0.04);
  const trim = '#ffffff';
  for (const sx of [-1, 1]) box(g, 0.22, h, 0.22, trim, sx * w / 2, h / 2, d / 2, 0.04);
  // door with frame, knob, porch
  const dc = pick(['#8b5a3c', '#3c6fd6', '#d94a4a', '#2f8f5a', '#1f3a5c'], r);
  box(g, 1.7, 2.7, 0.14, trim, 0, 1.35, d / 2 + 0.03, 0.04); box(g, 1.3, 2.4, 0.2, dc, 0, 1.2, d / 2 + 0.06, 0.06);
  for (const yy of [0.7, 1.7]) box(g, 0.9, 0.7, 0.06, shade(dc, -0.12), 0, yy, d / 2 + 0.17, 0.03);
  sph(g, 0.09, '#e0c050', 0.45, 1.2, d / 2 + 0.22, { metalness: 0.7, roughness: 0.3 });
  const porch = r() > 0.35;
  if (porch) { box(g, 4.2, 0.3, 2.2, '#d8d2c8', 0, 0.15, d / 2 + 1.1, 0.04); box(g, 4.4, 0.18, 2.4, trim, 0, 3.0, d / 2 + 1.1, 0.04); for (const sx of [-1, 1]) cyl(g, 0.12, 0.12, 2.75, trim, sx * 1.95, 1.6, d / 2 + 2.1, 10); for (let i = 0; i < 2; i++) box(g, 1.4, 0.18, 0.45, '#c9ccd3', 0, 0.09 + i * 0, d / 2 + 2.4 + i * 0.4, 0.03); }
  else box(g, 1.4, 0.2, 2, '#c9ccd3', 0, 0.1, d / 2 + 1, 0.04);
  const wm = new THREE.MeshStandardMaterial({ color: '#bfe6ff', roughness: 0.1, emissive: '#ffd27a', emissiveIntensity: 0 }); NIGHT_MATS.push(wm);
  const win = (x, y) => { box(g, 1.8, 1.6, 0.14, trim, x, y, d / 2 + 0.03, 0.05); const wn = box(g, 1.45, 1.25, 0.16, '#bfe6ff', x, y, d / 2 + 0.06, 0.03); wn.material = wm; box(g, 0.1, 1.25, 0.12, trim, x, y, d / 2 + 0.15, 0.02); box(g, 1.45, 0.1, 0.12, trim, x, y, d / 2 + 0.15, 0.02); box(g, 1.9, 0.14, 0.32, trim, x, y - 0.84, d / 2 + 0.14, 0.03);
    if (r() > 0.4) { box(g, 1.7, 0.36, 0.42, '#8b5a3c', x, y - 1.05, d / 2 + 0.3, 0.05); for (let i = 0; i < 5; i++) sph(g, 0.16, pick(['#ff4f7a', '#ffd23a', '#ff8a3a', '#c86bff', '#ffffff'], r), x - 0.64 + i * 0.32, y - 0.8, d / 2 + 0.32); }
    if (r() > 0.5) for (const sx of [-1, 1]) box(g, 0.55, 1.6, 0.1, pick(['#2f5a8c', '#2f8f5a', '#7a3a3a', '#3a3a46'], r), x + sx * 1.22, y, d / 2 + 0.06, 0.03); };
  for (const s of [-1, 1]) win(s * w * 0.3, Math.min(h * 0.6, 2.6));
  if (h > 5.8) for (const s of [-1, 0, 1]) win(s * w * 0.3, h - 1.4);
  if (two) for (const s of [-1, 1]) win(-w * 0.15 + s * w * 0.16, h + 1.5);
  if (r() > 0.4) box(g, 0.9, 2.4, 0.9, '#a0503c', w * 0.28, rh + 1.8, -0.8, 0.06);
  // yard: picket fence + bushes
  for (let k = 0; k < 2; k++) { sph(g, 0.65, '#3fae49', (k ? 1 : -1) * (w / 2 - 0.8), 0.5, d / 2 + 0.7); sph(g, 0.45, '#4cc256', (k ? 1 : -1) * (w / 2 - 1.5), 0.4, d / 2 + 0.6); }
  if (r() > 0.3) { const fz = d / 2 + 3.4; for (const sx of [-1, 1]) { for (let px = 1.4; px < w / 2 + 0.4; px += 0.45) { box(g, 0.22, 1.1, 0.1, trim, sx * px, 0.55, fz, 0.03); const tip = box(g, 0.16, 0.16, 0.1, trim, sx * px, 1.12, fz, 0.02); tip.rotation.z = Math.PI / 4; } for (const yy of [0.35, 0.85]) box(g, w / 2 - 1.0, 0.1, 0.08, trim, sx * (w / 4 + 0.7), yy, fz - 0.08, 0.02); } }
  return g;
}
function lampPost(p, x, z, s) {
  cyl(p, 0.12, 0.16, 5.2, '#3c4250', x, 2.6, z, 8); box(p, 1.0, 0.14, 0.2, '#3c4250', x - 0.45 * s, 5.15, z, 0.04);
  const bulb = box(p, 0.5, 0.25, 0.5, '#fff6c8', x - 0.9 * s, 5.0, z, 0.08); bulb.material = new THREE.MeshStandardMaterial({ color: '#fff6c8', emissive: '#fff3b0', emissiveIntensity: 0.4 }); NIGHT_MATS.push(bulb.material);
}
function mountains(p) {
  const r = rng(77 + EP);
  const base = TOWN.ground === 'snow' ? '#8fa8c8' : TOWN.ground === 'sand' ? '#d8a070' : '#3f9a4a';
  for (let i = 0; i < 26; i++) {
    const a = i / 26 * Math.PI * 2 + r() * 0.2; const d = 210 + r() * 60;
    const hgt = 40 + r() * 50; const rad = 40 + r() * 30;
    const m = cone(p, rad, hgt, base, Math.cos(a) * d, hgt / 2 - 2, Math.sin(a) * d, 6); m.castShadow = false;
    if (TOWN.ground === 'snow' || r() > 0.6) { const cap = cone(p, rad * 0.35, hgt * 0.35, '#ffffff', Math.cos(a) * d, hgt - hgt * 0.175 - 2, Math.sin(a) * d, 6); cap.castShadow = false; }
  }
}
function landmarkBuild(g, kind) {
  const pal = PAL[TOWN.pal] || PAL.pastel; const A = pal[0], B = pal[2] || '#fff';
  const gold = { metalness: 0.6, roughness: 0.3 };
  switch (kind) {
    case 'fountain': cyl(g, 6, 6.4, 1.2, '#c9ccd3', 0, 0.6, 0, 32); cyl(g, 5.4, 5.4, 0.2, '#4ab8ff', 0, 1.15, 0, 32, { roughness: 0.1, emissive: '#1a6aa8', emissiveIntensity: 0.3 }); cyl(g, 0.8, 1.0, 4, '#c9ccd3', 0, 3, 0, 16); cyl(g, 2.6, 2.0, 0.5, '#c9ccd3', 0, 5, 0, 24); cyl(g, 0.4, 1.4, 2.2, '#7fd1ff', 0, 6.3, 0, 16, { transparent: true, opacity: 0.6, emissive: '#7fd1ff', emissiveIntensity: 0.4 }); break;
    case 'clocktower': box(g, 6, 18, 6, '#e8d8b8', 0, 9, 0, 0.2); box(g, 7, 1, 7, '#c9a46a', 0, 18.5, 0, 0.1); { const rf = cone(g, 5.2, 6, '#3c6fd6', 0, 22, 0, 4); rf.rotation.y = Math.PI / 4; } for (let s = 0; s < 4; s++) { const f = new THREE.Group(); f.rotation.y = s * Math.PI / 2; g.add(f); const cf = cyl(f, 2.2, 2.2, 0.2, '#ffffff', 0, 15, 3.05, 28); cf.rotation.x = Math.PI / 2; const h1 = box(f, 0.2, 1.6, 0.1, '#111', 0, 15.6, 3.2, 0.03); const h2 = box(f, 0.2, 1.2, 0.1, '#111', 0.5, 15.2, 3.2, 0.03); h2.rotation.z = -1.0; } break;
    case 'statue': box(g, 6, 2.5, 6, '#c9ccd3', 0, 1.25, 0, 0.1); { const st = humanoid({ skin: '#c9a846', stone: 0, top: 'suit', tc: '#c9a846', pc: '#c9a846', shoes: '#c9a846', hair: 'slick', hc: '#c9a846' }); st.root.scale.setScalar(2); st.root.position.y = 2.5; st.P.lArm.rotation.x = -2.6; st.face('smug'); g.add(st.root); } break;
    case 'windmill': cyl(g, 3.2, 4.2, 14, '#f2e0c0', 0, 7, 0, 8); cone(g, 4, 4, '#d94a4a', 0, 16, 0, 8); { const bl = new THREE.Group(); bl.position.set(0, 13, 4); g.add(bl); g.userData.spin = bl; for (let i = 0; i < 4; i++) { const b = box(bl, 1.6, 9, 0.2, '#ffffff', 0, 4.5, 0, 0.05); b.rotation.z = 0; const pv = new THREE.Group(); pv.rotation.z = i * Math.PI / 2; bl.add(pv); pv.add(b); } } break;
    case 'bigtree': box(g, 4, 14, 4, '#7a5232', 0, 7, 0, 0.3); for (let i = 0; i < 6; i++) sph(g, 6, '#3fae49', Math.cos(i) * 5, 16 + (i % 3) * 2, Math.sin(i) * 5); break;
    case 'lighthouse': cyl(g, 2.4, 3.4, 20, '#ffffff', 0, 10, 0, 18); for (let i = 0; i < 3; i++) cyl(g, 2.5 + 0.3 * (2 - i), 2.6 + 0.3 * (2 - i), 2.2, '#e0303a', 0, 3 + i * 6, 0, 18); cyl(g, 2, 2, 2.5, '#ffe680', 0, 21.3, 0, 12, { emissive: '#ffd040', emissiveIntensity: 1 }); cone(g, 2.6, 2.5, '#e0303a', 0, 23.8, 0, 12); break;
    case 'castle': for (const [x, z] of [[-6, 0], [6, 0]]) { cyl(g, 2.6, 2.6, 16, '#8a8aa0', x, 8, z, 10); cone(g, 3.2, 5, '#5a3a7a', x, 18.5, z, 10); } box(g, 12, 11, 4, '#8a8aa0', 0, 5.5, 0, 0.1); box(g, 3, 5, 0.3, '#3a2a2a', 0, 2.5, 2.05, 0.3); break;
    case 'courthouse': case 'bankdome': case 'cityhall': case 'library': box(g, 16, 1.2, 9, '#e8e8e8', 0, 0.6, 0, 0.05); box(g, 14, 9, 7, B, 0, 5.7, -0.5, 0.1); for (let i = 0; i < 6; i++) cyl(g, 0.5, 0.5, 8, '#ffffff', -6 + i * 2.4, 5.2, 3.4, 14); { const rf = cone(g, 9.5, 3, '#e8e8e8', 0, 11.6, 1, 4); rf.rotation.y = Math.PI / 4; rf.scale.z = 0.5; } if (kind !== 'courthouse' && kind !== 'library') sph(g, 4, kind === 'bankdome' ? '#f2c230' : '#7fb2ff', 0, 11, -1, gold); break;
    case 'tower': box(g, 9, 34, 9, '#a8c8e8', 0, 17, 0, 0.2, { roughness: 0.15 }); for (let i = 0; i < 10; i++) box(g, 9.1, 0.3, 9.1, '#ffffff', 0, 3 + i * 3.2, 0, 0.05); cyl(g, 0.2, 0.2, 8, '#ccc', 0, 38, 0, 6); break;
    case 'school': box(g, 18, 9, 8, '#e8a07a', 0, 4.5, 0, 0.1); box(g, 4, 12, 4, '#e8a07a', 0, 6, 1, 0.1); cone(g, 3, 3, '#d94a4a', 0, 13.5, 1, 4).rotation.y = Math.PI / 4; for (let i = 0; i < 6; i++) box(g, 1.6, 1.6, 0.2, '#bfe6ff', -7.5 + i * 3 + (i > 2 ? 3 : 0), 5.5, 4.05, 0.04); break;
    case 'barn': case 'farmsilo': box(g, 12, 8, 9, '#c8302a', 0, 4, 0, 0.1); { const rf = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 8.2, 9.8, 3), mat('#5a3a2a')); rf.rotation.order = 'ZXY'; rf.rotation.set(Math.PI / 2, 0, Math.PI); rf.scale.set(1, 1, 0.5); rf.position.y = 10.4; g.add(rf); } box(g, 4, 5, 0.3, '#ffffff', 0, 2.5, 4.55, 0.05); cyl(g, 2.4, 2.4, 14, '#c9ccd3', 9, 7, 0, 16); sph(g, 2.4, '#c9ccd3', 9, 14, 0); break;
    case 'rocketpad': box(g, 10, 1, 10, '#9aa4b0', 0, 0.5, 0, 0.05); { const r = prop('rocket'); r.scale.setScalar(2.2); r.position.y = 1; g.add(r); } break;
    case 'observatory': cyl(g, 6, 6, 6, '#e8e8f0', 0, 3, 0, 24); sph(g, 6, '#c9ced6', 0, 6, 0, gold); { const t = cyl(g, 1, 1.2, 6, '#3c4250', 0, 10, 3, 14); t.rotation.x = 0.8; } break;
    case 'bonetower': for (let i = 0; i < 3; i++) { const b = box(g, 2, 9, 2, '#fff6e6', 0, 4.5 + i * 0.1, 0, 0.8); b.rotation.z = i * 0.2; } for (const s of [-1, 1]) { sph(g, 2, '#fff6e6', 1.4 * s, 9.5, 0); sph(g, 2, '#fff6e6', 1.4 * s, -0.2, 0); } g.scale.setScalar(1.4); break;
    case 'watertower': for (const [x, z] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) cyl(g, 0.3, 0.3, 12, '#8b5a3c', x, 6, z, 8); cyl(g, 5, 5, 6, '#9ad1ff', 0, 15, 0, 22); cone(g, 5.4, 2.5, '#6b8fbf', 0, 19.2, 0, 22); { const t = textBoard(g, TOWN.name, 7, { color: '#ffffff', fs: 90, stroke: '#2a4a7a' }); t.position.set(0, 15, 5.05); } break;
    case 'bakery': case 'firestation': case 'mall': case 'club': break;
    case 'igloo': { const d = sph(g, 7, '#ffffff', 0, 0, 0); d.scale.y = 0.85; const e = cyl(g, 2, 2, 4, '#ffffff', 0, 1.8, 6, 16); e.rotation.x = Math.PI / 2; } break;
    case 'waterslide': for (let i = 0; i < 4; i++) box(g, 0.4, 14, 0.4, '#ffffff', (i % 2 ? 3 : -3), 7, (i < 2 ? -3 : 3), 0.05); box(g, 8, 0.4, 8, '#ffffff', 0, 14, 0, 0.05); for (let i = 0; i < 14; i++) { const s = box(g, 2.4, 0.5, 2.4, i % 2 ? '#ff6fa8' : '#4ab8ff', Math.cos(i * 0.6) * 5, 13 - i, Math.sin(i * 0.6) * 5, 0.2); s.rotation.y = -i * 0.6; } break;
    case 'volcano': { const v = cone(g, 28, 30, '#6a4a3a', 0, 15, 0, 10); cyl(g, 5, 5, 1, '#ff5a1a', 0, 29.6, 0, 10, { emissive: '#ff3a00', emissiveIntensity: 1.5 }); } break;
    case 'giantdoor': box(g, 14, 2, 6, '#e8e8e8', 0, 1, 0, 0.1); box(g, 13, 26, 3, '#d4af37', 0, 15, 0, 0.2, gold); box(g, 10.6, 23, 3.4, '#c8202e', 0, 14, 0, 0.1); for (let i = 0; i < 4; i++) box(g, 4.2, 4.6, 0.3, '#a81820', (i % 2 ? 2.4 : -2.4), 8 + Math.floor(i / 2) * 9, 1.8, 0.1); for (let i = 0; i < 10; i++) { const b = sph(g, 0.8, SHIRTS[i % SHIRTS.length], -6 + (i % 5) * 3, 27 + (i % 3), 1.5, { roughness: 0.2 }); b.scale.y = 1.2; } break;
    case 'well': { const w = prop('well'); w.scale.setScalar(3); g.add(w); } break;
    default: box(g, 6, 10, 6, A, 0, 5, 0, 0.2);
  }
}
const ANCHORS = {
  street: [0, 0, 18], plaza: [0, 0, -24], landmark: [0, 0, -36], park: [70, 0, 10], beach: [-75, 0, 10], farm: [70, 0, -60], pool: [-70, 0, -60],
  mansion: [70, 0, 70], bakery: [-70, 0, 70], firestation: [-70, 0, 130], party: [0, 0, 80], space: [0, 300, 0],
};
const OUTDOOR = new Set(Object.keys(ANCHORS));
const anchorFace = {}; // yaw so camera looks toward building
let TOWNSCENE = null, TOWNLIGHT = null;
function buildTown() {
  const sc = new THREE.Scene(); TOWNSCENE = sc;
  sc.userData.sky = { day: skyTex(TOWN.sky === 'night' ? 'day' : TOWN.sky), night: skyTex('night'), sunset: skyTex('sunset') };
  sc.background = sc.userData.sky.day;
  const gcol = GROUND[TOWN.ground] || GROUND.grass;
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), new THREE.MeshStandardMaterial({ map: studTex(gcol[0], gcol[1], 200), roughness: 0.85 }));
  grass.rotation.x = -Math.PI / 2; grass.receiveShadow = true; sc.add(grass);
  const roadTex = canvasTex(128, 256, (g) => { g.fillStyle = '#4c4f58'; g.fillRect(0, 0, 128, 256); g.fillStyle = '#f2c230'; g.fillRect(58, 0, 12, 128); }, [1, 50]);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(9, 400), new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.75 })); road.rotation.x = -Math.PI / 2; road.position.set(0, 0.02, 60); road.receiveShadow = true; sc.add(road);
  const swTex = canvasTex(128, 128, (g) => { g.fillStyle = '#d4d6dc'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#bcc0c8'; g.lineWidth = 4; g.strokeRect(0, 0, 128, 128); }, [1, 120]);
  for (const s of [-1, 1]) { const sw = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.24, 400), new THREE.MeshStandardMaterial({ map: swTex, roughness: 0.7 })); sw.position.set(s * 6.1, 0.12, 60); sw.receiveShadow = true; sc.add(sw); }
  const cross = new THREE.Mesh(new THREE.PlaneGeometry(400, 9), new THREE.MeshStandardMaterial({ color: '#4c4f58', roughness: 0.75 })); cross.rotation.x = -Math.PI / 2; cross.position.set(0, 0.015, 40); sc.add(cross);
  const r = rng(11 + EP * 17);
  for (let z = 150; z > -2; z -= 11) {
    if (Math.abs(z - 40) < 8) continue;
    for (const s of [-1, 1]) {
      house(sc, s * 16, z + r() * 2, s > 0 ? -Math.PI / 2 : Math.PI / 2, r);
      if (r() > 0.2) makeTree(sc, s * 10, z - 5 + r(), r);
      if (Math.round(z) % 22 < 11) lampPost(sc, s * 7.4, z - 2.5, s);
      for (let k = 0; k < 4; k++) box(sc, 0.2, 0.9, 1.8, '#ffffff', s * 11.6, 0.45, z - 3 + k * 2.1, 0.04);
      if (r() > 0.75 && Math.abs(z - 18) > 14 && Math.abs(z - 80) > 14) { const car = vehicle('car'); car.position.set(s * 3.2, 0, z); car.rotation.y = s > 0 ? Math.PI : 0; sc.add(car); }
    }
  }
  // plaza
  const pl = new THREE.Mesh(new THREE.CylinderGeometry(26, 26, 0.3, 48), new THREE.MeshStandardMaterial({ map: studTex('#d2c2a6', '#bba98c', 16), roughness: 0.7 })); pl.position.set(0, 0.1, -30); pl.receiveShadow = true; sc.add(pl);
  const lm = new THREE.Group(); lm.position.set(0, 0.2, -48); sc.add(lm); landmarkBuild(lm, TOWN.land); sc.userData.landmark = lm;
  for (let i = 0; i < 10; i++) { const a = Math.PI * 0.15 + i / 9 * Math.PI * 0.7; makeTree(sc, Math.cos(a) * 24, -30 - Math.sin(a) * 24, r); }
  for (let i = 0; i < 6; i++) { const a = -Math.PI * 0.1 - i * 0.18; lampPost(sc, Math.cos(a) * 18 * (i % 2 ? 1 : -1), -30 + Math.sin(a) * 18, 1); }
  // shops around plaza
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
    const g = new THREE.Group(); g.position.set(s * (30 + i * 2), 0, -18 - i * 14); g.rotation.y = -s * Math.PI / 2 * 0.8; sc.add(g);
    const c = pick(PAL[TOWN.pal] || PAL.pastel, r); box(g, 12, 8, 8, c, 0, 4, 0, 0.1); box(g, 12.4, 1.2, 2, pick(['#e0473c', '#3fbf6a', '#2b7de0', '#ff6fa8'], r), 0, 5.2, 4.4, 0.1);
    box(g, 9, 3.6, 0.2, '#bfe6ff', 0, 2.2, 4.05, 0.05, { roughness: 0.1 });
    const name = pick(['SHOP', 'CAFE', 'TOYS', 'PIZZA', 'BOOKS', 'DINER', 'MARKET', 'SWEETS', 'GAMES', 'TACOS'], r);
    const t = textBoard(g, name, 6, { color: '#ffffff', stroke: '#222', fs: 120, glow: 0.2 }); t.position.set(0, 7, 4.12);
  }
  // welcome sign at street start
  { const g = new THREE.Group(); g.position.set(-8.5, 0, 34); g.rotation.y = 0.5; sc.add(g); for (const s of [-1, 1]) box(g, 0.4, 5, 0.4, '#8b5a3c', 3.5 * s, 2.5, 0, 0.05); box(g, 8.6, 3.4, 0.4, '#ffffff', 0, 5.3, 0, 0.2); const t = textBoard(g, `WELCOME TO\n${TOWN.name}`, 8, { color: '#2a6a3a', fs: 110, pad: 20 }); t.position.set(0, 5.3, 0.22); }
  // park
  { const [x, , z] = ANCHORS.park; for (let i = 0; i < 16; i++) makeTree(sc, x + (r() - 0.5) * 50, z - 10 - r() * 30, r); const pond = cyl(sc, 7, 7, 0.1, '#4ab8ff', x + 12, 0.06, z - 14, 28, { roughness: 0.1 }); pond.receiveShadow = true; for (let i = 0; i < 3; i++) { const b = new THREE.Group(); b.position.set(x - 8 + i * 8, 0, z - 6); sc.add(b); box(b, 3, 0.25, 1, '#8b5a3c', 0, 1, 0, 0.05); box(b, 3, 1, 0.2, '#8b5a3c', 0, 1.6, -0.45, 0.05); } for (let i = 0; i < 20; i++) sph(sc, 0.25, pick(['#ff6fa8', '#ffd23a', '#ffffff', '#c84bd6'], r), x + (r() - 0.5) * 30, 0.25, z + (r() - 0.5) * 8 - 4); }
  // beach
  { const [x, , z] = ANCHORS.beach; const sand = cyl(sc, 45, 45, 0.2, '#f2d79a', x, 0.05, z - 10, 40); sand.receiveShadow = true; const water = new THREE.Mesh(new THREE.PlaneGeometry(84, 110), new THREE.MeshStandardMaterial({ color: '#2fa8e8', roughness: 0.1, metalness: 0.1, emissive: '#0a4a7a', emissiveIntensity: 0.25 })); water.rotation.x = -Math.PI / 2; water.position.set(x - 6, 0.3, z - 72); sc.add(water); for (let i = 0; i < 6; i++) { makeTree(sc, x - 20 + i * 8, z - 8 - r() * 6, r, 'palm'); } for (let i = 0; i < 4; i++) { const u = new THREE.Group(); u.position.set(x - 12 + i * 8, 0, z - 4); sc.add(u); cyl(u, 0.08, 0.08, 4, '#fff', 0, 2, 0, 6); cone(u, 2.2, 1, i % 2 ? '#ff6fa8' : '#2fb8d8', 0, 4.2, 0, 10); box(u, 1.4, 0.15, 3, '#fff', 1.6, 0.4, 0.5, 0.05); } }
  // farm
  { const [x, , z] = ANCHORS.farm; const b = new THREE.Group(); b.position.set(x, 0, z - 18); sc.add(b); landmarkBuild(b, 'barn'); for (let i = 0; i < 16; i++) box(sc, 0.2, 1.2, 2.4, '#ffffff', x - 16 + i * 2.2, 0.6, z + 6, 0.04); for (let i = 0; i < 6; i++) { const hb = cyl(sc, 1, 1, 1.6, '#f2d07a', x - 12 + i * 2.5, 0.8, z - 6 - (i % 2) * 2, 14); hb.rotation.z = Math.PI / 2; } }
  // pool
  { const [x, , z] = ANCHORS.pool; box(sc, 26, 0.5, 18, '#e8f4ff', x, 0.25, z - 8, 0.1); const w = box(sc, 22, 0.3, 14, TOWN.land === 'waterslide' || ST.title === 'Jello Pool' ? '#ff3b5a' : '#3ac8ff', x, 0.55, z - 8, 0.05, { roughness: 0.05, emissive: '#1a6aa8', emissiveIntensity: 0.25 }); for (let i = 0; i < 4; i++) { const u = new THREE.Group(); u.position.set(x - 10 + i * 6.5, 0, z + 4); sc.add(u); cyl(u, 0.08, 0.08, 4, '#fff', 0, 2, 0, 6); cone(u, 2.2, 1, i % 2 ? '#ffd23a' : '#ff6fa8', 0, 4.2, 0, 10); } const ws = new THREE.Group(); ws.position.set(x + 8, 0, z - 22); sc.add(ws); landmarkBuild(ws, 'waterslide'); }
  // mansion
  { const [x, , z] = ANCHORS.mansion; const g = new THREE.Group(); g.position.set(x, 0, z - 16); sc.add(g); box(g, 24, 10, 10, '#fff4e0', 0, 5, 0, 0.15); box(g, 10, 14, 10, '#fff4e0', 0, 7, 1, 0.15); for (let i = 0; i < 6; i++) cyl(g, 0.5, 0.5, 9, '#ffffff', -6 + i * 2.4, 4.5, 5.5, 12); box(g, 26, 1, 12, '#d4af37', 0, 10.5, 0, 0.1, { metalness: 0.6, roughness: 0.3 }); box(g, 4, 6, 0.3, '#8b5a3c', 0, 3, 6.1, 0.1); for (let i = 0; i < 8; i++) box(g, 1.8, 2, 0.2, '#bfe6ff', -10 + i * 2.8 + (i > 3 ? 2.6 : 0), 6.5, 5.1, 0.05); for (let i = 0; i < 8; i++) makeTree(sc, x - 20 + i * 5.7, z - 2, r, 'round'); const fnt = new THREE.Group(); fnt.position.set(x, 0, z + 6); fnt.scale.setScalar(0.5); sc.add(fnt); landmarkBuild(fnt, 'fountain'); }
  // storefront exteriors
  const front = (key, color, label, extra) => { const [x, , z] = ANCHORS[key]; const g = new THREE.Group(); g.position.set(x, 0, z - 12); sc.add(g); box(g, 18, 10, 9, color, 0, 5, 0, 0.12); box(g, 18.6, 1.4, 2.4, '#ffffff', 0, 6.8, 4.8, 0.1); const t = textBoard(g, label, 12, { color: '#ffffff', stroke: '#222', fs: 130, glow: 0.2 }); t.position.set(0, 8.7, 4.6); extra && extra(g); for (let i = 0; i < 6; i++) makeTree(sc, x - 16 + i * 6.4, z - 24, r); return g; };
  front('bakery', '#ffcf8a', 'BAKERY', (g) => { box(g, 10, 4, 0.2, '#bfe6ff', 0, 2.8, 4.55, 0.05, { roughness: 0.1 }); const b = prop('bread'); b.scale.setScalar(4); b.position.set(0, 10.2, 2); g.add(b); });
  front('firestation', '#d8302a', 'FIRE STATION', (g) => { for (let i = 0; i < 2; i++) box(g, 6, 6, 0.2, '#e8e8e8', -4 + i * 8, 3, 4.55, 0.05); });
  // party street: string lights + stage
  { const [x, , z] = ANCHORS.party; for (let i = 0; i < 6; i++) { const l = new THREE.Group(); sc.add(l); for (let k = 0; k < 16; k++) { const b = sph(l, 0.22, pick(['#ffd23a', '#ff6fa8', '#7fe0ff', '#9ad13b']), -7 + k * 0.93, 6.5 - Math.sin(k / 15 * Math.PI) * 1.2, z - 14 + i * 6, { emissive: '#ffcc66', emissiveIntensity: 1.2 }); } } const st = box(sc, 14, 1.4, 6, '#2a2a3a', x, 0.7, z - 22, 0.1); const bnr = textBoard(sc, 'PARTY', 8, { color: '#ff6fd8', stroke: '#2a0a3a', fs: 140, glow: 1 }); bnr.position.set(x, 8, z - 24); }
  // space backdrop far above
  { const [x, y, z] = ANCHORS.space; const g = new THREE.Group(); g.position.set(x, y, z); sc.add(g); sc.userData.space = g; const moon = cyl(g, 30, 30, 4, '#c9c4b0', 0, -2, -10, 40); moon.receiveShadow = true; for (let i = 0; i < 12; i++) { const cr = cyl(g, 1 + r() * 2, 1.4 + r() * 2, 0.4, '#a8a290', (r() - 0.5) * 40, 0.1, -10 + (r() - 0.5) * 30, 16); } const earth = sph(g, 18, '#3a8aff', 30, 30, -120, { emissive: '#1a3a8a', emissiveIntensity: 0.6 }); for (let i = 0; i < 6; i++) sph(g, 7, '#5fbf4c', 30 + Math.cos(i) * 12, 30 + Math.sin(i * 2) * 10, -105, { emissive: '#2a6a2a', emissiveIntensity: 0.5 }); }
  mountains(sc);
  // clouds
  const cr = rng(9 + EP); sc.userData.clouds = [];
  for (let i = 0; i < 22; i++) { const g = new THREE.Group(); g.position.set((cr() - 0.5) * 300, 45 + cr() * 25, -40 - cr() * 160); sc.add(g); sc.userData.clouds.push(g); for (let k = 0; k < 4; k++) box(g, 8 + cr() * 8, 3 + cr() * 2, 5 + cr() * 4, '#ffffff', (cr() - 0.5) * 12, cr() * 2, (cr() - 0.5) * 4, 0.8, { emissive: '#ffffff', emissiveIntensity: 0.3 }); }
  // stars
  const sg = new THREE.BufferGeometry(); const pts = []; for (let i = 0; i < 900; i++) { const a = cr() * Math.PI * 2, e = 0.15 + cr() * 1.3; pts.push(Math.cos(a) * Math.cos(e) * 400, Math.sin(e) * 400, Math.sin(a) * Math.cos(e) * 400); }
  sg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#ffffff', size: 1.6, sizeAttenuation: false, fog: false })); sc.add(stars); sc.userData.stars = stars;
  // lights
  const hemi = new THREE.HemisphereLight('#dcefff', '#8aa86a', 1.3); sc.add(hemi);
  const sun = new THREE.DirectionalLight('#fff3df', 2.5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 160 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3;
  sc.add(sun, sun.target); const moonL = new THREE.PointLight('#ffd9a0', 0, 60); sc.add(moonL);
  TOWNLIGHT = { hemi, sun, moonL };
  sc.fog = new THREE.Fog('#cfe9ff', 120, 420);
}
function setTownTime(mode, focus) {
  const sc = TOWNSCENE, L = TOWNLIGHT; const d = sc.userData;
  const night = mode === 'night', sunset = mode === 'sunset';
  sc.background = night ? d.sky.night : sunset ? d.sky.sunset : d.sky.day;
  d.stars.visible = night || mode === 'space';
  L.hemi.intensity = night ? 0.55 : sunset ? 1.0 : 1.3;
  L.hemi.color.set(night ? '#6a7ad8' : sunset ? '#ffd0b0' : '#dcefff');
  L.sun.intensity = night ? 0.5 : sunset ? 1.9 : 2.5;
  L.sun.color.set(night ? '#8aa0ff' : sunset ? '#ffb070' : '#fff3df');
  L.moonL.intensity = night ? 80 : 0; L.moonL.position.set(focus.x + 3, focus.y + 9, focus.z + 6);
  sc.fog.color.set(night ? '#1a2350' : sunset ? '#ffc0a0' : '#cfe9ff');
  for (const m of NIGHT_MATS) m.emissiveIntensity = night ? 1.4 : 0.0;
  const sp = sunset ? [-40, 18, 10] : [24, 40, 26];
  L.sun.position.set(focus.x + sp[0], focus.y + sp[1], focus.z + sp[2]); L.sun.target.position.copy(focus);
  d.clouds.forEach((c) => (c.visible = !night));
}

// ================= interiors =================
const INT = {};
function interior(kind) {
  if (INT[kind]) return INT[kind];
  const sc = new THREE.Scene(); INT[kind] = sc;
  const pal = PAL[TOWN.pal] || PAL.pastel;
  const cfg = {
    house: { wall: '#f6e6c8', floor: ['#c08a58', '#b07a48'] }, kitchen: { wall: '#dff3ea', floor: ['#f4f4f4', '#9fd8c8'], tile: 1 }, bedroom: { wall: '#d8e4ff', floor: ['#c08a58', '#b07a48'] },
    school: { wall: '#fff0c8', floor: ['#d8c0a0', '#c8b090'] }, shop: { wall: '#ffe4f0', floor: ['#f4f4f4', '#e4e4e4'], tile: 1 }, mall: { wall: '#f4f0ff', floor: ['#ffffff', '#ececf4'], tile: 1 },
    office: { wall: '#e8eef4', floor: ['#8a96a8', '#7a8698'] }, hospital: { wall: '#e0f4f0', floor: ['#ffffff', '#c8ece4'], tile: 1 }, court: { wall: '#e8d8c0', floor: ['#8b5a3c', '#7a4a2c'] },
    jail: { wall: '#b8bcc4', floor: ['#8a8e96', '#7a7e86'], tile: 1 }, bank: { wall: '#f4ecd8', floor: ['#ffffff', '#e8e0c8'], tile: 1 }, library: { wall: '#f0e0c8', floor: ['#a87048', '#986038'] },
    gym: { wall: '#3a3f4a', floor: ['#5a5a62', '#4a4a52'] }, stage: { wall: '#2a1a3a', floor: ['#8b5a3c', '#7a4a2c'] },
  }[kind] || { wall: pick(pal), floor: ['#c08a58', '#b07a48'] };
  sc.background = new THREE.Color(cfg.wall);
  const ft = canvasTex(128, 128, (g) => { g.fillStyle = cfg.floor[0]; g.fillRect(0, 0, 128, 128); g.fillStyle = cfg.floor[1]; if (cfg.tile) { g.fillRect(0, 0, 64, 64); g.fillRect(64, 64, 64, 64); } else for (let i = 0; i < 128; i += 32) g.fillRect(0, i, 128, 4); }, [16, 16]);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(44, 44), new THREE.MeshStandardMaterial({ map: ft, roughness: 0.45 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; sc.add(floor);
  const wall = (w, h, x, y, z, ry = 0) => { const m = box(sc, w, h, 0.5, cfg.wall, x, y, z, 0.05); m.rotation.y = ry; return m; };
  wall(44, 20, 0, 10, -8); wall(30, 20, -13, 10, 6, Math.PI / 2); wall(30, 20, 13, 10, 6, Math.PI / 2);
  box(sc, 44, 1.0, 0.3, shade(cfg.wall, -0.15), 0, 0.5, -7.7, 0.05);
  // window
  const win = (x, y) => { box(sc, 4.4, 3.8, 0.3, '#ffffff', x, y, -7.7, 0.08); const g = box(sc, 3.9, 3.3, 0.2, '#8fd0ff', x, y, -7.55, 0.04); g.material = new THREE.MeshStandardMaterial({ color: '#8fd0ff', emissive: '#bfe6ff', emissiveIntensity: 0.7 }); sc.userData.win = (sc.userData.win || []).concat(g.material); box(sc, 0.18, 3.3, 0.25, '#ffffff', x, y, -7.5, 0.03); box(sc, 3.9, 0.18, 0.25, '#ffffff', x, y, -7.5, 0.03); };
  const R2 = rng(kind.length * 31 + EP);
  const shelf = (x, z, ry, items = 'mix') => { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; sc.add(g); box(g, 6, 7, 1.4, '#8b5a3c', 0, 3.5, 0, 0.05); for (let s = 0; s < 4; s++) { box(g, 5.8, 0.15, 1.3, '#a06a40', 0, 0.8 + s * 1.7, 0.05, 0.03); for (let i = 0; i < 8; i++) box(g, 0.5, items === 'books' ? 1.2 : 0.8 + R2() * 0.6, 0.8, pick(SHIRTS, R2), -2.5 + i * 0.7, 1.4 + s * 1.7, 0.2, 0.06); } return g; };
  switch (kind) {
    case 'house': win(-5, 7.5); win(5, 7.5); { const c = prop('couch', { c: pick(['#d94a4a', '#3c6fd6', '#2f8f5a']) }); c.position.set(-6, 0, -5.5); sc.add(c); const tv = prop('tv'); tv.position.set(7, 0, -6.5); sc.add(tv); const rug = cyl(sc, 5, 5, 0.05, '#e8b0c0', 0, 0.03, -1, 30); box(sc, 2.6, 3.4, 0.15, '#ffffff', 0, 9, -7.7, 0.05); box(sc, 2.2, 3.0, 0.1, pick(['#ff9ec2', '#7fd1ff', '#ffd23a']), 0, 9, -7.6, 0.05); const lampF = new THREE.Group(); lampF.position.set(-10, 0, -6); sc.add(lampF); cyl(lampF, 0.1, 0.3, 6, '#3c4250', 0, 3, 0, 8); cone(lampF, 1, 1.2, '#fff6c8', 0, 6.3, 0, 12); } break;
    case 'kitchen': win(0, 8); for (let i = 0; i < 6; i++) { box(sc, 3, 3.2, 2.2, '#ffffff', -10 + i * 3.4, 1.6, -6.6, 0.08); box(sc, 3.1, 0.2, 2.3, '#9fd8c8', -10 + i * 3.4, 3.3, -6.6, 0.04); box(sc, 3, 2.4, 1.2, '#ffffff', -10 + i * 3.4 + (i > 1 && i < 4 ? 40 : 0), 10.5, -7.2, 0.08); } { const f = prop('fridge'); f.position.set(9, 0, -6.2); sc.add(f); const t = prop('table'); t.position.set(-4, 0, 0); } break;
    case 'bedroom': win(5, 8); { const b = prop('bed', { c: pick(['#7fb2ff', '#ff9ec2', '#9ad13b']) }); b.position.set(-5, 0, -4.5); sc.add(b); box(sc, 3, 4, 2, '#c08a58', 7, 2, -6.5, 0.08); for (let i = 0; i < 3; i++) box(sc, 1.8, 2.4, 0.1, pick(SHIRTS), -8 + i * 2.6, 9, -7.7, 0.04); } break;
    case 'school': { box(sc, 14, 5.5, 0.2, '#2f5a3a', 0, 7.5, -7.7, 0.05); box(sc, 14.6, 6.1, 0.15, '#8b5a3c', 0, 7.5, -7.8, 0.05); sc.userData.board = 1; win(-10, 7.5); win(10, 7.5); for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { const d = new THREE.Group(); d.position.set(-6 + i * 6, 0, 6 + j * 6); sc.add(d); box(d, 2.6, 0.2, 1.6, '#d8a060', 0, 2.2, 0, 0.04); box(d, 0.2, 2.1, 1.4, '#9aa4b0', 0, 1.05, 0, 0.03); } const cl = cyl(sc, 1.1, 1.1, 0.2, '#ffffff', 10, 12, -7.6, 22); cl.rotation.x = Math.PI / 2; const ab = textBoard(sc, 'A B C 1 2 3', 10, { color: '#ffffff', fs: 90 }); ab.position.set(0, 7.5, -7.55); } break;
    case 'shop': case 'mall': case 'library': { const books = kind === 'library'; for (let i = 0; i < 6; i++) shelf(-15 + i * 6.2, -6.8, 0, books ? 'books' : 'mix'); if (kind === 'mall') { box(sc, 44, 0.6, 8, '#ffffff', 0, 9.5, -4, 0.05); for (let i = 0; i < 5; i++) shelf(-14 + i * 7, -6.8 + 40, 0); for (let i = 0; i < 4; i++) { const p = makeTree(sc, -12 + i * 8, 2, R2, 'palm'); p.scale.setScalar(0.7); } } if (kind !== 'library') { const cnt = box(sc, 6, 2.6, 2, '#ff6fa8', 8, 1.3, 2, 0.1); } else { for (let i = 0; i < 2; i++) { const t = prop('table'); t.position.set(-6 + i * 12, 0, 4); sc.add(t); } } } break;
    case 'office': win(-6, 8); win(6, 8); for (let i = 0; i < 3; i++) { const d = prop('desk'); d.position.set(-8 + i * 8, 0, -3); sc.add(d); const l = prop('laptop'); l.position.set(-8 + i * 8, 2.32, -3); sc.add(l); } { const pl = makeTree(sc, 11, -6, R2, 'round'); pl.scale.setScalar(0.5); } break;
    case 'hospital': win(5, 8); { const b = prop('bed', { c: '#bfe6ff' }); b.position.set(-6, 0, -4); sc.add(b); box(sc, 2.4, 6, 0.1, '#ffffff', 9, 7, -7.7, 0.04); box(sc, 0.6, 2.2, 0.12, '#e0303a', 9, 7, -7.6, 0.02); box(sc, 2.2, 0.6, 0.12, '#e0303a', 9, 7, -7.6, 0.02); cyl(sc, 0.08, 0.08, 6, '#c9ced6', -10, 3, -4, 8); } break;
    case 'court': { box(sc, 12, 4.5, 3, '#6b3a1e', 0, 2.25, -5.5, 0.08); box(sc, 4, 6, 0.2, '#e8e8e8', 0, 10, -7.7, 0.05); const sl = cyl(sc, 1.4, 1.4, 0.2, '#d4af37', 0, 10, -7.5, 24, { metalness: 0.6 }); sl.rotation.x = Math.PI / 2; for (const s of [-1, 1]) box(sc, 1.6, 9, 0.3, '#3a5fb0', 8 * s, 7, -7.6, 0.05); for (let i = 0; i < 2; i++) box(sc, 14, 1.2, 1, '#8b5a3c', 0, 0.9, 8 + i * 4, 0.08); } break;
    case 'jail': { const b = prop('bars'); b.position.set(0, 0, 2); b.scale.set(2.6, 1.4, 1); sc.add(b); box(sc, 3, 0.8, 1.4, '#9aa4b0', -4, 1.2, -6, 0.1); } break;
    case 'bank': { box(sc, 18, 3, 2, '#d4af37', 0, 1.5, -3, 0.08, { metalness: 0.5, roughness: 0.3 }); for (let i = 0; i < 4; i++) cyl(sc, 0.6, 0.6, 14, '#ffffff', -12 + i * 8, 7, -6.5, 16); const v = prop('vault'); v.position.set(8, 0, -7.4); v.scale.setScalar(1.4); sc.add(v); for (let i = 0; i < 4; i++) { const c = prop('cash'); c.position.set(-6 + i * 1.6, 3, -3); sc.add(c); } } break;
    case 'gym': { for (let i = 0; i < 6; i++) { const l = box(sc, 0.4, 0.2, 10, '#ffffff', -10 + i * 4, 15, -2, 0.05, { emissive: '#ffffff', emissiveIntensity: 1.2 }); } for (let i = 0; i < 4; i++) { const b = new THREE.Group(); b.position.set(-9 + i * 6, 0, -5.5); sc.add(b); box(b, 3, 0.8, 1.2, '#e0303a', 0, 0.8, 0, 0.1); } box(sc, 40, 5, 0.1, '#16181d', 0, 7, -7.7, 0.02); const t = textBoard(sc, 'GYM', 8, { color: '#ff3b3b', fs: 150, glow: 0.8 }); t.position.set(0, 12, -7.6); } break;
    case 'stage': { const st = box(sc, 30, 1.6, 12, '#8b5a3c', 0, 0.8, -2, 0.05); for (const s of [-1, 1]) box(sc, 8, 18, 1, '#a8203a', 12 * s, 9, -6, 0.2); box(sc, 32, 3, 1, '#a8203a', 0, 17, -6, 0.2); for (let i = 0; i < 5; i++) { const sp = new THREE.SpotLight(['#ffffff', '#ff9ec2', '#7fd1ff', '#ffd23a', '#ffffff'][i], 120, 40, 0.4, 0.5); sp.position.set(-12 + i * 6, 16, 10); sp.target.position.set(0, 1.6, -2); sc.add(sp, sp.target); } sc.userData.floorY = 1.6; } break;
  }
  if (kind === 'stage') sc.background = new THREE.Color('#140a20');
  sc.add(new THREE.HemisphereLight('#ffffff', '#c8b8a0', kind === 'stage' ? 0.5 : 1.25));
  const sun = new THREE.DirectionalLight('#fff5e6', kind === 'stage' ? 0.6 : 2.0); sun.position.set(6, 16, 14); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 60 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sc.add(sun);
  const pl = new THREE.PointLight('#fff1d6', 40, 30); pl.position.set(0, 12, 6); sc.add(pl);
  sc.userData.lights = { sun, pl };
  return sc;
}

// ================= shot parsing / building =================
const CAMS = new Set(['close', 'med', 'full', 'wide', 'aerial', 'low']);
const castKeys = Object.keys(ST.cast);
const CAST = {}; for (const k of castKeys) CAST[k] = { ...ST.cast[k], isHero: k === 'H' };
const namedShown = new Set();
function parseShot(spec) {
  const s = { loc: 'street', cam: 'med', actors: [], fx: [], props: [], time: null, sign: null, pop: null };
  const toks = spec.split(' ');
  let last = null;
  for (const t of toks) {
    if (!t) continue;
    if (t[0] === '@') s.loc = t.slice(1);
    else if (CAMS.has(t)) s.cam = t;
    else if (t[0] === '+') s.fx.push(t.slice(1));
    else if (t === 'night' || t === 'sunset' || t === 'day') s.time = t;
    else if (t.includes('=')) {
      const [k, v] = t.split('=');
      if (k === 'prop') s.props.push(v);
      else if (k === 'sign') s.sign = v.replace(/_/g, ' ');
      else if (k === 'pop') s.pop = v.replace(/_/g, ' ');
      else if (last) { if (k === 'scale') last.scale = +v; else last[k] = v; }
    } else {
      const [who, act, face] = t.split(':');
      last = { who, act: act || 'idle', face: face || null }; s.actors.push(last);
    }
  }
  return s;
}

// map loc -> scene + anchor
function locInfo(loc) {
  if (OUTDOOR.has(loc)) return { scene: TOWNSCENE, anchor: new THREE.Vector3(...ANCHORS[loc]), outdoor: true };
  const known = ['house', 'kitchen', 'bedroom', 'school', 'shop', 'mall', 'office', 'hospital', 'court', 'jail', 'bank', 'library', 'gym', 'stage'];
  return { scene: interior(known.includes(loc) ? loc : 'house'), anchor: new THREE.Vector3(0, 0, 0), outdoor: false };
}

// faster cutting (reference videos cut every ~1.2-1.5s): split long shots into a second angle
const SWAPCAM = { close: 'med', med: 'close', full: 'med', wide: 'full', low: 'med' };
const SPLIT = [];
TM.shots.forEach((sh) => {
  const d = sh.e - sh.s; const toks = sh.spec.split(/\s+/); const ci = toks.findIndex((t) => CAMS.has(t)); const cm = ci >= 0 ? toks[ci] : 'med';
  if (d > 1.55 && cm !== 'aerial' && !/\bsign\b|"/.test(sh.spec)) {
    const m = Math.round((sh.s + d * 0.5) * 24) / 24; const t2 = toks.slice(); if (ci >= 0) t2[ci] = SWAPCAM[cm]; else t2.push(SWAPCAM[cm]);
    SPLIT.push({ ...sh, e: m }, { ...sh, s: m, spec: t2.join(' '), sub: 1 });
  } else SPLIT.push(sh);
});
const SHOTS = SPLIT.map((sh, i) => ({ ...sh, i, P: parseShot(sh.spec) }));
buildTown();
const charCache = {};
function getActor(a, shotIdx, slot) {
  if (a.who === 'crowd') return null;
  let spec;
  if (CAST[a.who]) spec = CAST[a.who];
  else spec = { k: a.who };
  const extra = {};
  if (a.hair) extra.hair = a.hair;
  if (a.hat) { if (ANI[spec.k] || OBJECTS.has(spec.k)) extra.hat = a.hat; else extra.hat = a.hat; }
  const key = CAST[a.who] ? a.who + JSON.stringify(extra) : `${a.who}#${shotIdx}#${slot}`;
  if (!charCache[key]) charCache[key] = makeCharacter(spec, extra);
  return charCache[key];
}
// crowd builder
function makeCrowd(n, seed, act, face, extra = {}) {
  const r = rng(seed);
  const kinds = extra.k ? [extra.k] : ['man', 'woman', 'boy', 'girl', 'kid', 'grandma', 'grandpa', 'man', 'woman'];
  const ex = { ...extra }; delete ex.k;
  const arr = [];
  for (let i = 0; i < n; i++) { const c = makeCharacter({ k: pick(kinds, r) }, ex); arr.push(c); }
  return arr;
}

// prepare each shot: instantiate actors, props, fx objects (kept in group added at render time)
for (const S of SHOTS) {
  const P = S.P; const L = locInfo(P.loc); S.L = L;
  const grp = new THREE.Group(); S.group = grp; grp.position.copy(L.anchor);
  const floorY = L.scene.userData.floorY || 0; grp.position.y += floorY;
  S.members = [];
  const main = P.actors.filter((a) => a.who !== 'crowd');
  const n = main.length;
  const spread = P.cam === 'close' ? 3.2 : P.cam === 'med' || P.cam === 'low' ? 3.4 : 4.2;
  main.forEach((a, k) => {
    const c = getActor(a, S.i, k);
    const inst = { c, a, x: 0, z: 0, ry: 0 };
    if (n === 1) { inst.x = 0; }
    else { inst.x = (k - (n - 1) / 2) * spread; inst.z = k === 0 ? 0.4 : -0.3; inst.ry = -Math.sign(inst.x) * 0.35; }
    if (P.cam === 'close' && k > 0) { inst.x = (k % 2 ? 1 : -1) * (spread * 0.9); inst.z = -2.5; }
    S.members.push(inst);
  });
  const crowdTok = P.actors.find((a) => a.who === 'crowd');
  S.crowd = [];
  if (crowdTok) {
    const extra = { ...(crowdTok.hair ? { hair: crowdTok.hair } : {}), ...(crowdTok.kind ? { k: crowdTok.kind } : {}), ...(crowdTok.c ? { c: crowdTok.c } : {}), ...(crowdTok.tc ? { tc: crowdTok.tc } : {}) };
    const cr = makeCrowd(P.cam === 'aerial' ? 24 : 14, 900 + S.i * 7, crowdTok.act, crowdTok.face, extra);
    const r = rng(77 + S.i);
    cr.forEach((c, i) => { const row = Math.floor(i / 6); const x = ((i % 6) - 2.5) * 2.4 + (r() - 0.5) * 0.8 + (row % 2) * 1.2; const z = -3.5 - row * 2.6 - r() * 0.6; S.crowd.push({ c, a: { act: crowdTok.act, face: crowdTok.face || 'happy' }, x: P.cam === 'aerial' ? x * 1.6 : x, z: P.cam === 'aerial' ? z * 1.6 + 6 : z, ry: (r() - 0.5) * 0.4, phase: r() * 6 }); });
    if (!main.length) { S.crowdOnly = true; }
  } else if (L.outdoor && P.cam !== 'close' && P.cam !== 'aerial') {
    // background townspeople so the town feels alive
    const r = rng(311 + S.i * 17); const nb = 4 + Math.floor(r() * 3);
    const cr = makeCrowd(nb, 1300 + S.i * 11, 'idle', 'happy');
    cr.forEach((c, i) => { const sd = i % 2 ? 1 : -1; const x = sd * (5 + r() * 8); const z = -7 - r() * 6; S.crowd.push({ c, a: { act: pick(['idle', 'walk', 'wave', 'talk'], r), face: pick(['happy', 'smile', 'smile'], r) }, x, z, ry: (r() - 0.5) * 1.2, phase: r() * 6 }); });
  }
  // props placed
  S.propObjs = [];
  P.props.forEach((pk, k) => {
    const p = prop(pk, { text: P.sign });
    const ud = p.userData;
    let x = 0, z = -2.5;
    if (['car', 'police', 'bus', 'icetruck'].includes(pk)) { x = 0; z = -4.5; p.rotation.y = Math.PI / 2; if (S.members.some((m) => m.a.act === 'drive')) { p.visible = false; } }
    else if (['rocket', 'ufo', 'clocktower', 'moon', 'moonface', 'tree', 'ladder', 'well', 'vault', 'bars'].includes(pk)) { x = n ? 3.2 : 0; z = -5; if (pk === 'ufo') { x = 0; z = -3; } if (pk === 'bars') { x = 0; z = 2.4; } if (pk === 'moon' || pk === 'moonface') { x = 0; z = -3; } }
    else if (['couch', 'desk', 'table', 'stand', 'podium', 'freezer', 'turntable', 'tv', 'fridge'].includes(pk)) { x = 0; z = pk === 'couch' ? -1.3 : pk === 'stand' || pk === 'podium' || pk === 'turntable' ? 1.4 : 1.6; if (pk === 'fridge' || pk === 'tv') { x = n ? -3.4 : 0; z = -1.5; } }
    else { const side = (k % 2 ? -1 : 1); x = n ? side * 2.2 + (k > 1 ? side * 1.2 : 0) : (k - (P.props.length - 1) / 2) * 2; z = 1.0; if (P.cam === 'close') { x = side * 1.2; z = 1.6; } p.scale.setScalar(pk === 'egg' || pk === 'cash' ? 1.4 : 1); }
    p.position.set(x, 0, z); grp.add(p); S.propObjs.push({ p, k: pk });
  });
  if (P.sign && !P.props.includes('sign')) {
    const b = new THREE.Group(); b.position.set(0, 0, -4.2); grp.add(b);
    const tb = textBoard(b, P.sign.replace(/ /g, ' '), Math.min(7, 1.2 + P.sign.length * 0.38), { bg: '#ffffff', border: '#222', color: '#d01f2b', fs: 120 });
    tb.position.y = P.cam === 'close' ? 6.6 : 8.2; for (const s of [-1, 1]) box(b, 0.2, tb.position.y, 0.2, '#8b5a3c', s * 1.5, tb.position.y / 2, -0.1, 0.03);
    S.signBoard = b;
  }
}

// ================= poses =================
function resetRig(c) { for (const k of ['lArm', 'rArm', 'lLeg', 'rLeg', 'head', 'torso', 'body']) if (c.P[k]) { c.P[k].rotation.set(0, 0, 0); } c.P.body.position.set(0, 0, 0); if (c.kind === 'human') c.P.torso.position.set(0, 2, 0); }
function walkCycle(c, ph, amp = 0.6) { const s = Math.sin(ph); c.P.lLeg.rotation.x = s * amp; c.P.rLeg.rotation.x = -s * amp; c.P.lArm.rotation.x = -s * amp * 0.85; c.P.rArm.rotation.x = s * amp * 0.85; c.P.body.position.y = Math.abs(Math.cos(ph)) * 0.1; }
const HELD = new Map();
function setHeld(inst, kind) {
  const c = inst.c; const prev = HELD.get(c);
  if (prev && prev.k === kind) return; if (prev) { prev.g.parent && prev.g.parent.remove(prev.g); HELD.delete(c); }
  if (!kind) return;
  let g;
  if (CAST[kind] || ANI[kind] || OBJECTS.has(kind)) { const ch = getActor({ who: kind }, -1, kind); g = ch.root; g.scale.setScalar(0.45); resetRig(ch); ch.face('happy'); }
  else { g = prop(kind, { held: 1 }); const s = { cash: 0.8, cake: 0.7, pizza: 0.7, ladder: 0.45, gift: 0.9, box: 0.9, balloon: 1, sandwich: 1.0, fishbowl: 0.6, book: 1, bag: 1, camera: 1, microwave: 0.9, soup: 0.9, salad: 0.9, pancakes: 1 }[kind] || 1; g.scale.multiplyScalar(s); }
  const hand = c.P.lHand || c.P.lArm; hand.add(g);
  g.position.set(0, -0.25, 0.25); g.rotation.set(Math.PI / 2, 0, 0);
  if (kind === 'balloon') { g.rotation.set(Math.PI, 0, 0); g.position.set(0, 0.2, 0); }
  HELD.set(c, { k: kind, g });
}
function applyAct(inst, t, T, S, idx) {
  const c = inst.c, a = inst.a, P = c.P; const act = a.act;
  resetRig(c);
  const sc = (a.scale || 1) * (c.baseScale || 1);
  let x = inst.x, y = 0, z = inst.z, ry = inst.ry;
  const u = clamp(t / T);
  const breath = Math.sin(t * 2.2 + idx) * 0.03;
  P.torso.rotation.x = breath * 0.5;
  P.head.rotation.y = Math.sin(t * 0.9 + idx * 2) * 0.08;
  P.lArm.rotation.z = 0.08; P.rArm.rotation.z = -0.08;
  let hold = a.hold || (idx === 0 ? S.P.hold : null);
  if (idx === 0 && S.P.actors[0] && S.P.actors[0].hold) hold = S.P.actors[0].hold;
  switch (act) {
    case 'walk': case 'march': walkCycle(c, t * 8, 0.6); if (act === 'walk') z += lerp(-1.2, 1.2, u); break;
    case 'run': walkCycle(c, t * 14, 1.0); ry = Math.PI / 2 * (inst.x > 0 ? -1 : 1) * 0.0 + 0; x = inst.x + lerp(-4, 4, u) * (S.members.length > 1 ? 0.5 : 1); ry = Math.PI / 2 * 0.6; P.torso.rotation.x = 0.25; break;
    case 'zoom': x = inst.x + lerp(-6, 6, u); ry = Math.PI / 2; c.P.body.rotation.y = t * 12 * (c.o.k === 'vacuum' ? 1 : 0); break;
    case 'wave': P.lArm.rotation.z = 2.6 + Math.sin(t * 10) * 0.35; break;
    case 'cheer': P.lArm.rotation.z = 2.7 + Math.sin(t * 12) * 0.15; P.rArm.rotation.z = -2.7 - Math.sin(t * 12) * 0.15; y = Math.abs(Math.sin(t * 7)) * 0.6; break;
    case 'dance': { const s = Math.sin(t * 9); P.lArm.rotation.z = 1.5 + s * 1.0; P.rArm.rotation.z = -1.5 + s * 1.0; P.body.rotation.z = s * 0.12; P.head.rotation.z = -s * 0.15; y = Math.abs(s) * 0.3; ry += Math.sin(t * 3) * 0.4; break; }
    case 'jump': case 'land': y = Math.abs(Math.sin(t * 5)) * 2; P.lArm.rotation.z = 2.4; P.rArm.rotation.z = -2.4; break;
    case 'flip': { const k = (t % 1.2) / 1.2; y = Math.sin(k * Math.PI) * 4; P.body.rotation.x = -k * Math.PI * 2; P.lLeg.rotation.x = -1; P.rLeg.rotation.x = -1; break; }
    case 'leap': { x = inst.x + lerp(-5, 5, u); y = Math.sin(u * Math.PI) * 7; P.lArm.rotation.x = -2.8; P.rArm.rotation.x = -2.8; P.lLeg.rotation.x = -0.8; P.rLeg.rotation.x = 0.8; ry = Math.PI / 2 * 0.5; break; }
    case 'fall': { const k = smooth(0, 0.5, u); y = (1 - k) * 5; P.body.rotation.x = k * 1.45; P.lArm.rotation.z = 2.5; P.rArm.rotation.z = -2.5; break; }
    case 'float': case 'fly': y = 2.4 + Math.sin(t * 2.5) * 0.4; P.lArm.rotation.z = 1.3 + (act === 'fly' ? Math.sin(t * 20) * 0.6 : 0); P.rArm.rotation.z = -1.3 - (act === 'fly' ? Math.sin(t * 20) * 0.6 : 0); P.lLeg.rotation.x = 0.3; break;
    case 'sneeze': { const k0 = 0.45; const pre = smooth(k0 - 0.3, k0, u), hit = u > k0 ? Math.exp(-(u - k0) * 14) : 0; P.head.rotation.x = -0.4 * pre * (u < k0 ? 1 : 0) + 0.6 * hit; P.torso.rotation.x = 0.3 * hit; P.lArm.rotation.x = -1.6 * pre; break; }
    case 'point': P.lArm.rotation.x = -1.55; P.lArm.rotation.z = 0.25; break;
    case 'talk': P.lArm.rotation.x = -0.6 + Math.sin(t * 5) * 0.3; P.rArm.rotation.x = -0.4 - Math.sin(t * 4) * 0.2; P.head.rotation.z = Math.sin(t * 3) * 0.06; break;
    case 'shake': case 'scared': x += Math.sin(t * 60) * 0.06; P.lArm.rotation.x = -1.2; P.rArm.rotation.x = -1.2; P.lArm.rotation.z = -0.4; P.rArm.rotation.z = 0.4; break;
    case 'cry': P.head.rotation.x = 0.3; P.lArm.rotation.x = -2.2; P.rArm.rotation.x = -2.2; P.lArm.rotation.z = -0.5; P.rArm.rotation.z = 0.5; y = Math.sin(t * 20) * 0.03; break;
    case 'laugh': P.head.rotation.x = -0.25 + Math.sin(t * 16) * 0.08; P.body.rotation.x = -0.08; y = Math.abs(Math.sin(t * 14)) * 0.15; P.lArm.rotation.x = -0.6; P.rArm.rotation.x = -0.6; break;
    case 'shrug': P.lArm.rotation.z = 0.9; P.rArm.rotation.z = -0.9; P.lArm.rotation.x = -0.6; P.rArm.rotation.x = -0.6; P.head.rotation.z = 0.15; break;
    case 'sit': case 'drive': case 'type': case 'eat': {
      if (c.kind === 'human') { P.lLeg.rotation.x = -1.55; P.rLeg.rotation.x = -1.55; y = -1.15; }
      if (act === 'type') { P.lArm.rotation.x = -1.3 + Math.sin(t * 25) * 0.08; P.rArm.rotation.x = -1.3 - Math.sin(t * 25) * 0.08; }
      if (act === 'drive') { P.lArm.rotation.x = -1.2 + Math.sin(t * 3) * 0.1; P.rArm.rotation.x = -1.2 - Math.sin(t * 3) * 0.1; }
      if (act === 'eat') { const k = (Math.sin(t * 6) + 1) / 2; P.lArm.rotation.x = -1.6 - k * 0.9; P.lArm.rotation.z = -0.5; }
      if (act === 'eat' && c.kind !== 'human') y = 0;
      break; }
    case 'sleep': { P.body.rotation.x = -Math.PI / 2; y = 1.9; z -= 2.2; break; }
    case 'salute': P.lArm.rotation.x = -2.4; P.lArm.rotation.z = -0.7; break;
    case 'bow': P.torso.rotation.x = 0.7; P.head.rotation.x = 0.3; break;
    case 'pose': case 'flex': P.lArm.rotation.z = act === 'flex' ? 1.6 : 0.6; P.rArm.rotation.z = act === 'flex' ? -1.6 : -0.6; if (act === 'flex') { P.lArm.rotation.x = -0.6; P.rArm.rotation.x = -0.6; } P.torso.rotation.x = -0.08; y = act === 'flex' ? Math.abs(Math.sin(t * 4)) * 0.1 : 0; break;
    case 'hold': case 'give': case 'hug': P.lArm.rotation.x = -1.35 + (act === 'give' ? Math.sin(t * 3) * 0.1 : 0); P.rArm.rotation.x = act === 'hold' ? -1.0 : -1.35; P.rArm.rotation.z = act === 'hug' ? 0.3 : -0.1; P.lArm.rotation.z = act === 'hug' ? -0.3 : 0.1; if (act === 'hug') P.torso.rotation.x = 0.12; if (!hold && act !== 'hug') hold = act === 'give' ? 'gift' : null; break;
    case 'knock': P.lArm.rotation.x = -1.6 + Math.abs(Math.sin(t * 9)) * 0.4; break;
    case 'slam': { const k = (t * 2.2) % 1; P.lArm.rotation.x = k < 0.6 ? -2.6 * smooth(0, 0.6, k) : lerp(-2.6, -0.8, smooth(0.6, 0.72, k)); break; }
    case 'spin': ry += t * 9; P.lArm.rotation.z = 1.4; P.rArm.rotation.z = -1.4; break;
    case 'pop': { y = Math.abs(Math.sin(t * 6)) * 0.4; if (P.extra) P.extra.position.y = Math.abs(Math.sin(t * 6)) * 1.2; break; }
    case 'climb': y = lerp(0, 4, u); z -= 4.4; x = (S.members.length > 1 ? x : 3.2); P.lArm.rotation.x = -2.8 + Math.sin(t * 8) * 0.3; P.rArm.rotation.x = -2.8 - Math.sin(t * 8) * 0.3; P.lLeg.rotation.x = Math.sin(t * 8) * 0.6; P.rLeg.rotation.x = -Math.sin(t * 8) * 0.6; ry = Math.PI; break;
    case 'fix': P.lArm.rotation.x = -1.4 + Math.sin(t * 10) * 0.3; hold = hold || 'wrench'; break;
    case 'lift': P.lArm.rotation.z = 2.9; P.rArm.rotation.z = -2.9; y = Math.sin(t * 3) * 0.05; break;
    case 'scare': P.lArm.rotation.x = -2.6; P.rArm.rotation.x = -2.6; P.torso.rotation.x = 0.2 + Math.sin(t * 6) * 0.05; z += 0.6; break;
    case 'stare': P.torso.rotation.x = 0.1; P.head.rotation.set(0, 0, 0); break;
    case 'spray': break;
    default: break;
  }
  c.root.position.set(x, y * sc, z); c.root.rotation.y = ry; c.root.scale.setScalar(sc);
  setHeld(inst, hold);
  return { x, y, z };
}

// face/mouth
function mouthAt(t) { const f = t * FPS; const i = Math.floor(f); const a = TM.mouth[i] || 0, b = TM.mouth[i + 1] || 0; return clamp(lerp(a, b, f - i) * 1.2); }
const DEFAULT_FACE = { idle: 'smile', wave: 'happy', cheer: 'happy', dance: 'happy', laugh: 'happy', cry: 'sad', shake: 'scared', scared: 'scared', sneeze: 'shock', sleep: 'sleepy', stare: 'stare', pose: 'cool', flex: 'cool', talk: 'smile', fall: 'shock', float: 'happy', fly: 'happy', leap: 'happy', flip: 'cool', hug: 'happy', eat: 'happy', run: 'happy', walk: 'smile', scare: 'angry' };

// ================= fx =================
const fxCache = new Map();
function buildFx(S) {
  if (fxCache.has(S.i)) return fxCache.get(S.i);
  const g = new THREE.Group(); const items = [];
  const r = rng(300 + S.i);
  const P = S.P;
  const head = () => { const m = S.members[0]; return m ? new THREE.Vector3(m.x, m.c.headY * (m.a.scale || 1) * (m.c.baseScale || 1) + 0.4, m.z) : new THREE.Vector3(0, 4, 0); };
  for (const f of P.fx) {
    if (f === 'coins' || f === 'money') {
      for (let i = 0; i < (f === 'money' ? 26 : 10); i++) {
        let m;
        if (f === 'coins') { m = new THREE.Group(); const c = cyl(m, 0.42, 0.42, 0.12, '#f2c230', 0, 0, 0, 22, { metalness: 0.7, roughness: 0.25, emissive: '#6a5000', emissiveIntensity: 0.4 }); c.rotation.x = Math.PI / 2; const d = textBoard(m, '$', 0.5, { color: '#b88a10', fs: 120, pad: 4 }); d.position.z = 0.07; }
        else { m = new THREE.Sprite(new THREE.SpriteMaterial({ map: icon('bill'), transparent: true })); m.scale.set(1.2, 1.2, 1); }
        g.add(m); items.push({ m, type: f, d: i * (f === 'money' ? 0.08 : 0.25), x: (r() - 0.5) * (f === 'money' ? 9 : 2.6), z: (r() - 0.5) * 3, sp: 2 + r() * 2, rot: r() * 6 });
      }
      if (f === 'coins') { const s = textSprite('+$1', 0.9, { color: '#ffe14a', stroke: '#3a2a00', fs: 120 }); g.add(s); items.push({ m: s, type: 'plus', d: 0.2 }); }
    } else if (f === 'hearts' || f === 'sparkle' || f === 'q' || f === '!' || f === 'zzz' || f === 'stars') {
      const k = { hearts: 'heart', sparkle: 'spark', q: 'q', '!': '!', zzz: 'z', stars: 'spark' }[f];
      const n = { hearts: 6, sparkle: 9, q: 1, '!': 1, zzz: 3, stars: 14 }[f];
      for (let i = 0; i < n; i++) { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: icon(k), transparent: true, depthTest: f === 'sparkle' || f === 'stars' })); g.add(m); items.push({ m, type: f, d: i * 0.18, x: (r() - 0.5) * 3.2, y: r() * 2.5, ph: r() * 6 }); }
    } else if (f === 'confetti') {
      for (let i = 0; i < 80; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.12), new THREE.MeshBasicMaterial({ color: pick(SHIRTS, r), side: THREE.DoubleSide })); g.add(m); items.push({ m, type: 'confetti', x: (r() - 0.5) * 12, y0: 9 + r() * 6, z: (r() - 0.5) * 6, sp: 1.5 + r() * 2, rot: r() * 6 }); }
    } else if (f === 'tears') {
      for (let i = 0; i < 8; i++) { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: icon('drop'), transparent: true })); m.scale.set(0.3, 0.3, 1); g.add(m); items.push({ m, type: 'tear', side: i % 2 ? 1 : -1, d: i * 0.15 }); }
    } else if (f === 'fire') {
      for (let i = 0; i < 18; i++) { const m = cone(g, 0.5 + r() * 0.6, 1.6 + r() * 1.6, pick(['#ff5a1a', '#ffb02e', '#ff3a1a']), 0, 0, 0, 6, { emissive: '#ff4a00', emissiveIntensity: 1.6 }); m.castShadow = false; items.push({ m, type: 'fire', x: (r() - 0.5) * 9, z: -2 - r() * 4, ph: r() * 6 }); }
      const pl = new THREE.PointLight('#ff7a2a', 60, 20); pl.position.set(0, 3, 0); g.add(pl); items.push({ m: pl, type: 'firelight' });
    } else if (f === 'rain' || f === 'snow') {
      for (let i = 0; i < 160; i++) { const m = f === 'rain' ? new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.6, 0.03), new THREE.MeshBasicMaterial({ color: '#cfe6ff', transparent: true, opacity: 0.6 })) : new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 4), new THREE.MeshBasicMaterial({ color: '#ffffff' })); g.add(m); items.push({ m, type: f, x: (r() - 0.5) * 16, z: (r() - 0.5) * 12 + 2, y0: r() * 14, sp: f === 'rain' ? 16 + r() * 6 : 1.5 + r() }); }
    } else if (f === 'splash') {
      for (let i = 0; i < 30; i++) { const m = sph(g, 0.15 + r() * 0.15, '#7fd1ff', 0, 0, 0, { transparent: true, opacity: 0.85 }); m.castShadow = false; items.push({ m, type: 'splash', vx: (r() - 0.5) * 6, vy: 5 + r() * 6, vz: (r() - 0.5) * 4 }); }
    }
  }
  if (P.pop) { const s = textSprite(P.pop, 1.1, { color: '#ffe14a', stroke: '#1a1a1a', fs: 130, sw: 26 }); g.add(s); items.push({ m: s, type: 'pop' }); }
  // name labels for named cast on first appearance
  S.members.forEach((m) => {
    const key = Object.keys(CAST).find((k) => charCache[k + '{}'] === m.c || charCache[k + JSON.stringify({ hair: m.a.hair })] === m.c);
    const spec = m.c.spec || {};
    if (spec.n && !namedShown.has(spec.n) && S.P.cam !== 'aerial') { namedShown.add(spec.n); const s = textSprite(spec.n + '!', 0.6, { color: '#ffffff', stroke: '#1a5ad8', fs: 110, sw: 22 }); g.add(s); items.push({ m: s, type: 'name', who: m }); }
  });
  const res = { g, items, head };
  fxCache.set(S.i, res); return res;
}
function updateFx(F, S, t, T) {
  const h = F.head();
  for (const it of F.items) {
    const m = it.m; const tt = t - (it.d || 0);
    switch (it.type) {
      case 'coins': { const k = (tt % 1.6); m.visible = tt > 0; m.position.set(h.x + it.x, h.y + 0.5 + k * it.sp, h.z + it.z + 0.6); m.rotation.y = tt * 6 + it.rot; m.scale.setScalar(k < 0.1 ? k * 10 : 1); break; }
      case 'money': { const k = (tt * 0.45 + it.x * 0.1) % 1; m.visible = tt > 0; m.position.set(h.x + it.x, h.y + 6 - k * 10, h.z + it.z + 1); m.material.rotation = tt * 3 + it.rot; break; }
      case 'plus': { const k = clamp(tt / 0.9); m.position.set(h.x + 0.9, h.y + 1.2 + k * 1.2, h.z + 0.8); m.material.opacity = 1 - smooth(0.7, 1, (tt % 1.6) / 1.6); break; }
      case 'hearts': case 'zzz': { const k = (tt * 0.5 + it.ph) % 1; m.visible = tt > 0; m.position.set(h.x + it.x * 0.7, h.y + 0.6 + k * 2.5, h.z + 0.6); const s = (it.type === 'zzz' ? 0.6 : 0.7) * Math.sin(k * Math.PI); m.scale.set(s, s, 1); break; }
      case 'sparkle': case 'stars': { const k = (tt * 0.9 + it.ph) % 1; m.visible = tt > 0; m.position.set(h.x + it.x * 1.2, h.y - 1.5 + it.y * (it.type === 'stars' ? 3 : 1.2), h.z + 0.9); const s = 0.6 * Math.sin(k * Math.PI); m.scale.set(s, s, 1); break; }
      case 'q': case '!': { const k = smooth(0, 0.18, t); m.position.set(h.x + 1.0, h.y + 1.1 + Math.sin(t * 6) * 0.08, h.z + 0.4); m.scale.set(1.3 * k, 1.3 * k, 1); break; }
      case 'confetti': { const k = (t * it.sp * 0.25 + it.rot) % 1; m.position.set(h.x + it.x + Math.sin(t * 3 + it.rot) * 0.5, it.y0 - k * 14, h.z + it.z); m.rotation.set(t * 4 + it.rot, t * 3, it.rot); break; }
      case 'tear': { const k = ((tt * 1.4) % 1); m.visible = tt > 0; m.position.set(h.x + it.side * 0.32, h.y - 0.25 - k * 1.2, h.z + 0.7); break; }
      case 'fire': { const f = 1 + Math.sin(t * 14 + it.ph) * 0.2; m.position.set(it.x, 0.8 * f, it.z); m.scale.set(1, f, 1); break; }
      case 'firelight': m.intensity = 50 + Math.sin(t * 20) * 15; break;
      case 'rain': case 'snow': { const y = (it.y0 - t * it.sp) % 14; m.position.set(h.x + it.x + (it.type === 'snow' ? Math.sin(t + it.x) * 0.4 : 0), y < 0 ? y + 14 : y, h.z + it.z); break; }
      case 'splash': { const k = (t % 1.2); m.position.set(h.x + it.vx * k, 0.5 + it.vy * k - 9 * k * k, h.z + 1 + it.vz * k); m.visible = m.position.y > 0; break; }
      case 'pop': { const k = smooth(0, 0.2, t); const b = 1 + 0.15 * Math.sin(clamp(t / 0.35) * Math.PI); m.position.set(h.x, h.y + 1.6 + t * 0.15, h.z + 0.8); const sc = 1.3 * k * b; const asp = m.material.map.userData.aspect; m.scale.set(sc * asp, sc, 1); break; }
      case 'name': { const w = it.who; const k = smooth(0.05, 0.25, t) * (1 - smooth(T - 0.2, T, t)); const sc = 0.75 * k; const asp = m.material.map.userData.aspect; m.scale.set(sc * asp, sc, 1); m.position.set(w.c.root.position.x, w.c.root.position.y + w.c.height * w.c.root.scale.y + 0.7, w.c.root.position.z); break; }
    }
  }
}

// ================= camera =================
const cam = new THREE.PerspectiveCamera(40, W / H, 0.1, 1500);
function frameShot(S, t, T) {
  const P = S.P; const u = clamp(t / T);
  const m0 = S.members[0];
  const r = rng(4000 + S.i); const side = (r() - 0.5) * 2; const push = r() > 0.35;
  const base = S.group.position;
  let target, h, w;
  if (m0) {
    const sc = (m0.a.scale || 1) * (m0.c.baseScale || 1);
    const rp = m0.c.root.position;
    target = new THREE.Vector3(rp.x, rp.y, rp.z).add(base);
    h = m0.c.height * sc; w = 2.5 * sc;
    if (S.members.length > 1 && P.cam !== 'close') { const xs = S.members.map((m) => m.c.root.position.x); w = Math.max(...xs) - Math.min(...xs) + 3; target.x = base.x + (Math.max(...xs) + Math.min(...xs)) / 2; h = Math.max(...S.members.map((m) => m.c.height * (m.a.scale || 1) * (m.c.baseScale || 1))); }
    var headY = rp.y + m0.c.headY * sc;
  } else { target = base.clone(); h = 6; w = 10; var headY = 4; }
  let fov = 40, dist, lookY, camY, yaw = side * 0.35, k = push ? lerp(1.0, 0.88, smooth(0, 1, u)) : 1, orbit = push ? 0 : lerp(-0.08, 0.08, u) * Math.sign(side || 1);
  const vis = (d) => 2 * d * Math.tan(THREE.MathUtils.degToRad(fov / 2));
  const fitW = (wd) => wd / (2 * Math.tan(THREE.MathUtils.degToRad(fov / 2)) * (W / H));
  const scl = m0 ? (m0.a.scale || 1) * (m0.c.baseScale || 1) : 1;
  const hTop = m0 ? (m0.c.root.position.y + m0.c.height * scl) : 6;
  const tanH = Math.tan(THREE.MathUtils.degToRad(fov / 2));
  let Hv;
  switch (P.cam) {
    case 'close': { fov = 38; Hv = Math.max(6.0 * scl, m0 && m0.c.kind === 'object' ? m0.c.height * 0.9 : 0); if (m0 && m0.c.kind === 'animal') Hv = 4.8 * scl; lookY = base.y + headY - 0.11 * Hv; dist = Hv / (2 * Math.tan(THREE.MathUtils.degToRad(fov / 2))); camY = lookY + 0.25 * scl; break; }
    case 'med': { Hv = Math.max(10.0 * scl, h * 1.5); lookY = base.y + headY - 0.2 * Hv; dist = Math.max(Hv / (2 * tanH), fitW(w + 1.5)); camY = lookY + 0.5 * scl; break; }
    case 'full': { Hv = Math.max(h * 2.3, 11); lookY = base.y + (m0 ? m0.c.root.position.y : 0) + Hv * 0.42; dist = Math.max(Hv / (2 * tanH), fitW(w + 2)); camY = lookY + 1.2; break; }
    case 'wide': fov = 50; dist = Math.max(h * 3.0, fitW(w + 8), 18); lookY = base.y + Math.max(3, h * 0.45); camY = base.y + Math.max(5, h * 0.7); yaw *= 1.4; break;
    case 'low': fov = 55; dist = Math.max(h * 1.4, 6.4); lookY = base.y + headY + 0.6 * scl; camY = base.y + 0.6; break;
    case 'aerial': fov = 50; dist = 60; lookY = base.y; camY = base.y + 48; yaw = side * 0.6 + lerp(-0.15, 0.15, u); k = 1; break;
  }
  if (!S.L.outdoor && P.cam !== 'aerial') { dist = Math.min(dist, 20); }
  if (P.cam === 'aerial' && !S.L.outdoor) { camY = base.y + 18; dist = 14; }
  const ang = yaw + orbit;
  const d = dist * k;
  cam.fov = fov; cam.updateProjectionMatrix();
  let shake = S.P.fx.includes('shake') ? Math.exp(-t * 2.5) * 0.25 : 0;
  cam.position.set(target.x + Math.sin(ang) * d + Math.sin(t * 50) * shake, camY + Math.cos(t * 43) * shake + Math.sin(t * 1.3) * 0.05, target.z + Math.cos(ang) * d);
  cam.lookAt(target.x, lookY, target.z);
}

// ================= captions / overlay =================
const capEl = document.getElementById('cap');
const titleEl = document.getElementById('title');
const flashEl = document.getElementById('flash');
titleEl.innerHTML = `<div class="t1">IN THIS TOWN…</div><div class="t2">${TOWN.name}</div>`;
const heroName = (ST.cast.H.n || '').toUpperCase();
function caption(t) {
  const ws = TM.words; let cur = null;
  for (let i = 0; i < ws.length; i++) { const nx = ws[i + 1]; const end = nx && nx.s - ws[i].e < 0.4 ? nx.s : ws[i].e + 0.25; if (t >= ws[i].s && t < end) { cur = ws[i]; break; } }
  if (!cur) { capEl.textContent = ''; return; }
  const w = cur.w; const up = w.toUpperCase();
  const hi = /\d|\$/.test(w) || (/^[A-Z]/.test(w) && w.length > 1 && !['I', 'In', 'It', 'The', 'My', 'He', 'She', 'His', 'Her', 'They', 'Then', 'But', 'So', 'And', 'Now', 'Every', 'Everyone', 'Nobody', 'Most', 'On', 'At', 'One', 'Last', 'This', 'That', 'Today', 'Yesterday', 'Honestly', 'Next', 'When', 'Even', 'Just', 'What', 'We', 'Our', 'If', 'Not', 'No', 'Then', 'By', 'Without', 'Turns', 'Finally', 'Inside', 'Behind', 'Charging', 'Nobody', 'All', 'People', 'Popular', 'Happy', 'Sad', 'Red', 'Every'].includes(w)) || up === heroName;
  capEl.textContent = up; capEl.className = hi ? 'hi' : '';
  const age = t - cur.s; const sc = 1 + 0.25 * Math.max(0, 1 - age / 0.08);
  capEl.style.transform = `scale(${sc.toFixed(3)})`;
}

// ================= render loop =================
let curShot = -1;
function activate(S) {
  if (curShot >= 0) { const P = SHOTS[curShot]; P.group.parent && P.group.parent.remove(P.group); }
  curShot = S.i;
  const sc = S.L.scene; sc.add(S.group);
  for (const m of S.members) S.group.add(m.c.root);
  for (const m of S.crowd) S.group.add(m.c.root);
  const F = buildFx(S); S.group.add(F.g);
  // vehicles for drivers
  S.members.forEach((m) => { if (m.a.act === 'drive' && !m.car) { const vk = S.P.props.find((p) => ['car', 'police', 'bus', 'icetruck'].includes(p)) || 'car'; const v = prop(vk); m.car = v; } if (m.car) { S.group.add(m.car); } });
  // sit/type/sleep auto furniture
  S.members.forEach((m) => {
    if (m.auto) return; m.auto = [];
    const k = m.a.act;
    if ((k === 'sit' || k === 'type') && m.c.kind === 'human' && !S.P.props.some((p) => ['couch', 'chair'].includes(p))) { const ch = prop('chair'); ch.position.set(m.x, 0, m.z - 0.35); ch.scale.set(1, 0.6, 1); m.auto.push(ch); }
    if (k === 'type' && !S.P.props.includes('desk') && !S.P.props.includes('laptop')) { const d = prop('desk'); d.scale.set(0.7, 0.62, 0.8); d.position.set(m.x, 0, m.z + 1.6); m.auto.push(d); const l = prop('laptop'); l.position.set(m.x, 2.3 * 0.62 + 0.02, m.z + 1.5); l.rotation.y = Math.PI; m.auto.push(l); }
    if (k === 'sleep') { const b = prop('bed'); b.position.set(m.x, 0, m.z - 1.6); m.auto.push(b); }
    if (k === 'climb' && !S.P.props.includes('ladder')) { const l = prop('ladder'); l.position.set(3.2, 0, m.z - 5); m.auto.push(l); }
    if (k === 'lift') { const v = prop('car'); v.rotation.y = Math.PI / 2; v.scale.setScalar(0.8); m.auto.push(v); m.liftCar = v; }
    if (k === 'spray') { m.auto.push(...[]); }
  });
  S.members.forEach((m) => m.auto && m.auto.forEach((o) => S.group.add(o)));
  if (S.L.outdoor) setTownTime(S.P.time || (TOWN.sky === 'night' ? 'night' : TOWN.sky === 'sunset' ? 'sunset' : 'day'), S.group.position);
  else { const night = S.P.time === 'night'; const L = S.L.scene.userData.lights; (S.L.scene.userData.win || []).forEach((w) => { w.color.set(night ? '#1a2350' : '#8fd0ff'); w.emissiveIntensity = night ? 0.2 : 0.7; }); L.sun.intensity = night ? 0.7 : 2.0; L.pl.intensity = night ? 25 : 40; }
}
window.renderAt = (t) => {
  let S = SHOTS.find((s) => t >= s.s && t < s.e) || SHOTS[SHOTS.length - 1];
  if (S.i !== curShot) activate(S);
  const lt = t - S.s, T = S.e - S.s;
  const m = mouthAt(t);
  const shotHasSpeech = TM.words.some((w) => w.line === S.line);
  S.members.forEach((inst, idx) => {
    const p = applyAct(inst, lt, T, S, idx);
    const isHero = inst.c.spec && inst.c.spec.isHero;
    let face = inst.a.face || DEFAULT_FACE[inst.a.act] || 'smile';
    const blink = ((lt + idx * 1.3) % 3.1) < 0.12 ? 1 : 0;
    let mouth = 0;
    if (isHero && shotHasSpeech && S.P.cam !== 'aerial') mouth = m;
    else if (inst.a.act === 'talk') mouth = clamp(Math.abs(Math.sin(lt * 11)) * 0.8 * (Math.sin(lt * 2.3) > -0.6 ? 1 : 0));
    if (inst.a.act === 'wink' || face === 'wink') face = 'wink';
    inst.c.face(face, mouth, blink);
    if (inst.car) { inst.car.position.set(p.x + 0.75, 0, p.z + 0.2); inst.car.rotation.y = 0; inst.c.root.position.y = (inst.car.userData.seat[1] - 0.2) + (inst.c.kind === 'human' ? 0.15 : 0.6); inst.c.root.position.x = p.x; const mv = S.P.cam === 'aerial' ? 0 : 0; if (inst.car.userData.lights) { const ph = Math.floor(lt / 0.18) % 2; inst.car.userData.lights[0].material.emissiveIntensity = ph ? 3 : 0.2; inst.car.userData.lights[1].material.emissiveIntensity = ph ? 0.2 : 3; } }
    if (inst.liftCar) inst.liftCar.position.set(p.x, inst.c.height * 1.1 + Math.sin(lt * 3) * 0.1, p.z);
  });
  S.crowd.forEach((inst, idx) => { applyAct(inst, lt + inst.phase, T, S, idx + 3); inst.c.face(inst.a.face || DEFAULT_FACE[inst.a.act] || 'happy', inst.a.act === 'talk' ? Math.abs(Math.sin(lt * 9 + idx)) : 0, ((lt + idx) % 3.3) < 0.12 ? 1 : 0); });
  for (const po of S.propObjs) { if (po.k === 'ufo') { po.p.position.y = 0 + Math.sin(lt * 2) * 0.3; po.p.rotation.y = lt; } if (po.k === 'rocket' && S.P.fx.includes('fire')) po.p.position.y = Math.max(0, (lt - 0.3) * (lt - 0.3) * 6); if (po.k === 'car' || po.k === 'bus' || po.k === 'police' || po.k === 'icetruck') { if (S.P.fx.includes('shake') || S.P.fx.includes('splash')) po.p.position.x = lerp(-6, 6, clamp(lt / T)); } }
  if (S.L.outdoor && TOWNSCENE.userData.landmark.userData.spin) TOWNSCENE.userData.landmark.userData.spin.rotation.z = t * 0.8;
  const F = buildFx(S); updateFx(F, S, lt, T);
  frameShot(S, lt, T);
  // flash overlay
  flashEl.style.opacity = S.P.fx.includes('flash') ? String(Math.max(0, 1 - lt / 0.35)) : (lt < 0.06 && S.i > 0 ? '0.25' : '0');
  titleEl.style.opacity = String(clamp(t / 0.25) * (1 - smooth(2.6, 3.0, t)));
  titleEl.style.transform = `translateX(-50%) scale(${(1 + 0.2 * Math.max(0, 1 - t / 0.15)).toFixed(3)})`;
  if (!window.NORENDER) renderer.render(S.L.scene, cam);
  caption(t);
  return true;
};

// ================= Blender export =================
const OV = Q.get('ov') === '1';
if (OV) { renderer.domElement.style.display = 'none'; document.body.style.background = 'transparent'; document.documentElement.style.background = 'transparent'; window.NORENDER = true; }
function ab2b64(buf) { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }
const hex = (c) => '#' + c.getHexString();
window.exportShot = async (i) => {
  window.NORENDER = true;
  const S = SHOTS[i]; const fps = 24; const NT = Math.ceil(TM.total * fps);
  const f0 = Math.ceil(S.s * fps - 1e-6); let f1 = Math.ceil(S.e * fps - 1e-6) - 1; if (i === SHOTS.length - 1) f1 = NT - 1;
  window.renderAt(f0 / fps);
  const sc = S.L.scene;
  const all = []; sc.traverse((o) => all.push(o));
  const faces = all.filter((o) => o.isMesh && o.userData.faceF);
  const sprites = all.filter((o) => o.isSprite);
  const lights = all.filter((o) => o.isLight);
  const points = all.filter((o) => o.isPoints);
  const nodes = all.filter((o) => o !== sc && !o.isLight && !o.isSprite && !o.isPoints && !(o.isMesh && o.userData.faceF));
  const ecam = new THREE.PerspectiveCamera(cam.fov, 9 / 16, 0.1, 1500); ecam.name = 'SHOTCAM';
  const rec = new Map(); nodes.forEach((o) => rec.set(o, []));
  const frec = new Map(); faces.forEach((o) => frec.set(o, []));
  const srec = new Map(); sprites.forEach((o) => srec.set(o, []));
  const crec = []; const q = new THREE.Quaternion(), pq = new THREE.Quaternion(), rz = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1);
  const N = f1 - f0 + 1;
  for (let f = f0; f <= f1; f++) {
    window.renderAt(f / fps);
    sc.updateMatrixWorld(true); cam.updateMatrixWorld(true);
    crec.push([...cam.position.toArray(), ...cam.quaternion.toArray(), cam.fov]);
    for (const o of nodes) { const v = o.visible ? 1 : 0; rec.get(o).push([...o.position.toArray(), ...o.quaternion.toArray(), o.scale.x * v, o.scale.y * v, o.scale.z * v]); }
    for (const o of faces) { const a = o.userData.faceF.args || ['smile', 0, 0]; frec.get(o).push(a[0] + '|' + (Math.round(a[1] * 3) / 3).toFixed(2) + '|' + (a[2] > 0.5 ? 1 : 0)); }
    for (const o of sprites) {
      o.parent.getWorldQuaternion(pq); pq.invert(); rz.setFromAxisAngle(Z, o.material.rotation || 0);
      q.copy(pq).multiply(cam.quaternion).multiply(rz);
      const v = (o.visible && (o.material.opacity ?? 1) > 0.08) ? 1 : 0;
      srec.get(o).push([...o.position.toArray(), ...q.toArray(), o.scale.x * v, o.scale.y * v, 1 * v]);
    }
  }
  const times = Array.from({ length: N }, (_, k) => k / fps);
  const tracks = []; const restore = []; const added = [];
  const addTracks = (o, arr) => {
    const P = [], R = [], Sc = []; arr.forEach((a) => { P.push(a[0], a[1], a[2]); R.push(a[3], a[4], a[5], a[6]); Sc.push(a[7], a[8], a[9]); });
    tracks.push(new THREE.VectorKeyframeTrack(o.uuid + '.position', times, P), new THREE.QuaternionKeyframeTrack(o.uuid + '.quaternion', times, R), new THREE.VectorKeyframeTrack(o.uuid + '.scale', times, Sc));
  };
  const changed = (arr) => arr.some((a) => a.some((x, j) => Math.abs(x - arr[0][j]) > 1e-5));
  for (const o of nodes) {
    const arr = rec.get(o);
    if (changed(arr)) addTracks(o, arr);
    else if (arr[0][7] === 0 || !o.visible) { restore.push([o, o.parent]); o.parent.remove(o); }
  }
  // faces -> one static-texture plane per distinct expression key
  for (const o of faces) {
    const keys = frec.get(o); const uniq = [...new Set(keys)];
    restore.push([o, o.parent]); const par = o.parent; par.remove(o);
    for (const k of uniq) {
      const [st, mo, bl] = k.split('|'); const c = document.createElement('canvas'); c.width = c.height = 256;
      drawFace(c.getContext('2d'), st, +mo, +bl, o.userData.faceO);
      const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
      const nm = new THREE.Mesh(o.geometry, new THREE.MeshStandardMaterial({ map: tx, transparent: true, roughness: 0.6 }));
      nm.position.copy(o.position); nm.position.z += 0.015; nm.quaternion.copy(o.quaternion); nm.scale.copy(o.scale); nm.name = 'FACE';
      par.add(nm); added.push(nm);
      if (uniq.length > 1) { const arr = keys.map((kk) => [...nm.position.toArray(), ...nm.quaternion.toArray(), ...(kk === k ? nm.scale.toArray() : [0, 0, 0])]); addTracks(nm, arr); }
    }
  }
  const planeG = new THREE.PlaneGeometry(1, 1);
  for (const o of sprites) {
    const arr = srec.get(o); restore.push([o, o.parent]); const par = o.parent; par.remove(o);
    if (!arr.some((a) => a[7] > 0)) continue;
    const nm = new THREE.Mesh(planeG, new THREE.MeshBasicMaterial({ map: o.material.map, transparent: true, side: THREE.DoubleSide, toneMapped: false }));
    nm.name = 'SPRITE'; par.add(nm); added.push(nm); addTracks(nm, arr);
  }
  const L = [];
  for (const l of lights) {
    const wp = new THREE.Vector3(); l.getWorldPosition(wp); const e = { type: l.type, color: hex(l.color), intensity: l.intensity, pos: wp.toArray(), vis: l.visible };
    if (l.isHemisphereLight) e.ground = hex(l.groundColor);
    if (l.target) { const tp = new THREE.Vector3(); l.target.getWorldPosition(tp); e.target = tp.toArray(); }
    if (l.isPointLight || l.isSpotLight) e.distance = l.distance;
    if (l.isSpotLight) { e.angle = l.angle; e.penumbra = l.penumbra; }
    L.push(e); restore.push([l, l.parent]); l.parent.remove(l);
    if (l.target && l.target.parent) { restore.push([l.target, l.target.parent]); l.target.parent.remove(l.target); }
  }
  for (const p of points) { restore.push([p, p.parent]); p.parent.remove(p); }
  sc.add(ecam); added.push(ecam);
  { const P = [], R = []; crec.forEach((a) => { P.push(a[0], a[1], a[2]); R.push(a[3], a[4], a[5], a[6]); }); tracks.push(new THREE.VectorKeyframeTrack(ecam.uuid + '.position', times, P), new THREE.QuaternionKeyframeTrack(ecam.uuid + '.quaternion', times, R)); }
  const clip = new THREE.AnimationClip('shot', (N - 1) / fps, tracks);
  const bg = sc.background && sc.background.isColor ? hex(sc.background) : null;
  const mode = S.L.outdoor ? (S.P.time || (TOWN.sky === 'night' ? 'night' : TOWN.sky === 'sunset' ? 'sunset' : 'day')) : 'interior';
  const fog = sc.fog ? hex(sc.fog.color) : null;
  let glb;
  try { glb = await new GLTFExporter().parseAsync(sc, { binary: true, animations: [clip], onlyVisible: false, maxTextureSize: 1024 }); }
  finally {
    for (const a of added) a.parent && a.parent.remove(a);
    for (const [o, p] of restore.reverse()) p.add(o);
  }
  return { glb: ab2b64(glb), f0, f1, fov: cam.fov, lights: L, bg, mode, fog, outdoor: !!S.L.outdoor, cam: S.P.cam, flash: S.P.fx.includes('flash') };
};

window.TOTAL = TM.total; window.DBG = { cam, SHOTS };
await document.fonts.load('900 100px Cap');
window.renderAt(0.5);
window.ready = true;
