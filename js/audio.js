// Tiny synthesized sound effects (no audio files needed).

let ctx = null;
let master = null;
let enabled = true;
let noiseBuf = null;
const lastPlay = {};

const readyFns = [];
let primed = false;
let silentEl = null;
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

// Called once the audio context is really running (the music waits for this).
export function onAudioReady(fn) { readyFns.push(fn); }
function fireReady() {
  if (ctx && ctx.state === 'running') for (const fn of readyFns) { try { fn(); } catch { /* ignore */ } }
}

// An endless silent <audio> element: on older iPadOS this moves the page into the
// "playback" audio session so the silent/mute setting does not silence the game.
function silentLoop() {
  if (silentEl) { if (silentEl.paused) silentEl.play().catch(() => {}); return; }
  const rate = 8000, n = rate; // one second of 8-bit silence
  const buf = new ArrayBuffer(44 + n);
  const v = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  str(36, 'data'); v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
  silentEl = document.createElement('audio');
  silentEl.setAttribute('playsinline', '');
  silentEl.setAttribute('x-webkit-airplay', 'deny');
  silentEl.loop = true;
  silentEl.preload = 'auto';
  silentEl.src = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  silentEl.play().catch(() => {});
}

// Must run inside a touch/click handler: creates or wakes the audio context.
export function unlockAudio() {
  try {
    // iPad/iPhone: play like a game or video app, even with the silent/mute setting on.
    if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback';
    else if (isIOS && !navigator.audioSession) silentLoop();
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.32;
      master.connect(ctx.destination);
      ctx.onstatechange = fireReady;
    }
    // 'suspended' before the first touch, 'interrupted' on iOS after leaving the app
    if (ctx.state !== 'running') ctx.resume().then(fireReady).catch(() => {});
    if (!primed) {
      // a one-sample sound inside the touch fully opens the output on iOS
      const b = ctx.createBuffer(1, 1, 22050);
      const s = ctx.createBufferSource();
      s.buffer = b;
      s.connect(ctx.destination);
      s.start(0);
      primed = true;
    }
    fireReady();
  } catch { /* sound is optional */ }
}

// iOS stops the context when the app goes to the background; this lets it be woken again.
export const audioState = () => (ctx ? ctx.state : 'none');

export function setSoundEnabled(on) { enabled = on; }

// The background music shares this AudioContext (created on the first touch).
export const audioCtx = () => ctx;

function ready(name, gap = 0) {
  if (!enabled || !ctx || ctx.state !== 'running') return false;
  const now = ctx.currentTime;
  if (gap && lastPlay[name] !== undefined && now - lastPlay[name] < gap) return false;
  lastPlay[name] = now;
  return true;
}

function tone(freq, dur, { type = 'square', vol = 0.2, to = null, delay = 0 } = {}) {
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(g);
  g.connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise(dur, { vol = 0.25, freq = 1200, to = null, q = 0.8, delay = 0 } = {}) {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t0 = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = q;
  f.frequency.setValueAtTime(freq, t0);
  if (to) f.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  src.connect(f);
  f.connect(g);
  g.connect(master);
  src.start(t0);
  src.stop(t0 + dur + 0.02);
}

const arp = (notes, step, opts) => notes.forEach((f, i) => tone(f, step * 1.8, { ...opts, delay: i * step }));

// Merge notes climb the major scale (do re mi …) with the crop step, so bigger merges sound higher.
const SCALE = [523, 587, 659, 698, 784, 880, 988, 1047, 1175, 1319, 1397, 1568];

export const sfx = {
  plant() { if (ready('plant', 0.04)) { noise(0.07, { vol: 0.14, freq: 700, to: 300 }); tone(330, 0.07, { type: 'triangle', vol: 0.08, to: 440 }); } },
  water() { if (ready('water', 0.06)) { noise(0.18, { vol: 0.12, freq: 2400, to: 1200, q: 2 }); tone(1200, 0.05, { type: 'sine', vol: 0.05, to: 1700, delay: 0.05 }); } },
  pick() { if (ready('pick', 0.04)) tone(500, 0.05, { type: 'triangle', vol: 0.07, to: 620 }); },
  drop() { if (ready('drop', 0.04)) tone(420, 0.06, { type: 'triangle', vol: 0.07, to: 330 }); },
  merge(step = 0) {
    if (!ready('merge', 0.05)) return;
    const f = SCALE[Math.min(SCALE.length - 1, step)];
    tone(f, 0.09, { type: 'square', vol: 0.07 });
    tone(f * 1.5, 0.14, { type: 'triangle', vol: 0.1, delay: 0.06 });
  },
  harvest() { if (ready('harvest', 0.05)) { tone(988, 0.06, { vol: 0.07 }); tone(1319, 0.12, { vol: 0.07, delay: 0.05 }); } },
  gold() { if (ready('gold', 0.5)) arp([1047, 1319, 1568, 2093, 2637], 0.07, { type: 'triangle', vol: 0.16 }); },
  locked() { if (ready('locked', 0.3)) { tone(300, 0.1, { type: 'square', vol: 0.06 }); tone(220, 0.14, { type: 'square', vol: 0.06, delay: 0.1 }); } },
  levelUp() { if (ready('lv', 0.2)) arp([523, 659, 784, 1047, 1319], 0.08, { type: 'triangle', vol: 0.2 }); },
  hire() { if (ready('hire', 0.1)) arp([392, 523, 659], 0.07, { type: 'triangle', vol: 0.15 }); },
  workerUp() { if (ready('wup', 0.1)) { noise(0.1, { vol: 0.2, freq: 4000 }); arp([660, 880, 1320], 0.07, { type: 'square', vol: 0.09 }); } },
  select() { if (ready('select', 0.03)) tone(660, 0.05, { vol: 0.07 }); },
  confirm() { if (ready('confirm', 0.05)) { tone(784, 0.07, { vol: 0.09 }); tone(1175, 0.12, { vol: 0.09, delay: 0.06 }); } },
  denied() { if (ready('denied', 0.15)) tone(200, 0.12, { type: 'square', vol: 0.06, to: 150 }); },
  coins() { if (ready('coins', 0.3)) arp([988, 1319, 988, 1319, 1568], 0.06, { type: 'square', vol: 0.06 }); },
};

// For the automated test: exercises the silent-loop fallback used on older iPadOS.
export function testSilentLoop() { silentLoop(); return !!silentEl; }
