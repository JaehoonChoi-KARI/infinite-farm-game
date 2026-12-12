// Background music, synthesized on the fly: a sunny country farm sound. Whistling, ukulele
// strums, marimba, an oom-pah tuba, woodblock and shaker, on the ordinary major scale with a
// little swing. All tunes are original melodies written for this game (no recordings, no
// borrowed songs).
//
// Notation: one token per step (an eighth note). 'C5' plays a note, 'C4+E4+G4' a chord
// (strummed), '-' holds the previous note one more step, '.' is a rest. Drum lines:
// k soft kick, c clap, s shaker, b woodblock, '.' nothing.

import { audioCtx, onAudioReady } from './audio.js';

const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midi = tok => {
  const m = /^([A-G])(#?)(\d)$/.exec(tok);
  return m ? 12 * (+m[3] + 1) + NOTE[m[1]] + (m[2] ? 1 : 0) : null;
};
const freq = m => 440 * 2 ** ((m - 69) / 12);

function parse(str) {
  const toks = str.replace(/\|/g, ' ').trim().split(/\s+/);
  const events = [];
  let held = [];
  toks.forEach((t, i) => {
    if (t === '-') { for (const e of held) if (e.end === i) e.end = i + 1; return; }
    held = [];
    t.split('+').forEach((n, k) => {
      const m = midi(n);
      if (m !== null) { const e = { step: i, m, end: i + 1, k }; events.push(e); held.push(e); }
    });
  });
  return { len: toks.length, events: events.map(e => ({ step: e.step, m: e.m, len: e.end - e.step, k: e.k })) };
}

function drums(str) {
  const toks = str.replace(/[|\s]/g, '').split('');
  return { len: toks.length, events: toks.map((c, i) => ({ step: i, d: c })).filter(e => e.d !== '.') };
}

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const nameOf = m => `${NAMES[m % 12]}${Math.floor(m / 12) - 1}`;

// Chords for the ukulele, in a comfortable middle range.
const CHORDS = {
  C: 'C4+E4+G4', F: 'F4+A4+C5', G: 'G4+B4+D5', Am: 'A4+C5+E5', Dm: 'D4+F4+A4', Em: 'E4+G4+B4', G7: 'G4+B4+F5',
};
const ROOT = { C: 'C3', F: 'F2', G: 'G2', Am: 'A2', Dm: 'D3', Em: 'E3', G7: 'G2' };

// One bar per chord: 'x' strums the chord, '-' lets it ring, '.' rests.
function strums(chords, pattern) {
  return chords.map(ch => pattern.split('').map(p => (p === 'x' ? CHORDS[ch] : p)).join(' ')).join(' ');
}
// Oom-pah: R the root, 5 the fifth below the next octave, '.' rest, '-' hold.
function oompah(chords, pattern) {
  return chords.map(ch => {
    const r = midi(ROOT[ch]);
    return pattern.split('').map(p => (p === 'R' ? nameOf(r) : p === '5' ? nameOf(r + 7) : p === 'O' ? nameOf(r + 12) : p)).join(' ');
  }).join(' ');
}

const TITLE_CH = ['C', 'F', 'G', 'C', 'C', 'F', 'G7', 'C'];
const FARM_CH = ['C', 'Am', 'F', 'G', 'C', 'F', 'G', 'C', 'F', 'C', 'G', 'C', 'Am', 'F', 'G', 'C'];
const SMART_CH = ['C', 'G', 'Am', 'F', 'C', 'G', 'F', 'G'];

const TRACKS = {
  // title: a farmer whistling on a sunny morning
  title: {
    bpm: 104,
    swing: 0.14,
    voices: [
      { inst: 'whistle', vol: 0.42, ...parse(`
        G4 - C5 - E5 - D5 C5 | A4 - C5 - F5 - E5 D5 | B4 - D5 - G5 - F5 E5 | E5 - - - C5 - . . |
        G5 - E5 - C5 - E5 G5 | A5 - F5 - C5 - A4 C5 | B4 - D5 F5 E5 - D5 - | C5 - - - - - . .`) },
      { inst: 'uke', vol: 0.2, ...parse(strums(TITLE_CH, '.x.x.x.x')) },
      { inst: 'tuba', vol: 0.4, ...parse(oompah(TITLE_CH, 'R...5...')) },
      { inst: 'drum', vol: 0.2, ...drums('k.s.k.s.'.repeat(8)) },
    ],
  },
  // the farm: marimba over ukulele and tuba, light enough to hear for fifteen minutes
  farm: {
    bpm: 112,
    swing: 0.16,
    voices: [
      { inst: 'marimba', vol: 0.5, ...parse(`
        E5 . G5 . C6 . G5 E5 | A4 . C5 . E5 - D5 C5 | F5 . A5 . F5 E5 D5 C5 | D5 - - . G4 . B4 D5 |
        E5 . G5 . C6 . B5 A5 | A5 . F5 . C5 D5 E5 F5 | G5 . F5 E5 D5 . B4 . | C5 - - - . . . . |
        A4 . C5 . F5 . A5 . | G5 . E5 . C5 . E5 G5 | B4 . D5 . G5 F5 E5 D5 | E5 - C5 - G4 - . . |
        C5 . E5 . A5 . G5 E5 | F5 . E5 D5 C5 . A4 C5 | D5 . G5 . F5 . D5 B4 | C5 - - - . . . .`) },
      { inst: 'uke', vol: 0.16, ...parse(strums(FARM_CH, '..x...x.')) },
      { inst: 'tuba', vol: 0.36, ...parse(oompah(FARM_CH, 'R...5...')) },
      { inst: 'drum', vol: 0.18, ...drums('k.bsk.bs'.repeat(16)) },
    ],
  },
  // 스마트팜: brighter and quicker once the farm runs itself, with a glockenspiel
  smart: {
    bpm: 122,
    swing: 0.08,
    voices: [
      { inst: 'bell', vol: 0.3, ...parse(`
        C5 E5 G5 E5 C6 . G5 . | B4 D5 G5 D5 B5 . G5 . | A4 C5 E5 C5 A5 . E5 . | F5 . E5 . D5 . C5 . |
        E5 G5 C6 G5 E6 . D6 C6 | D6 . B5 . G5 . D5 . | C6 . A5 . F5 . A5 C6 | B5 - D6 - C6 - - .`) },
      { inst: 'marimba', vol: 0.26, ...parse(strums(SMART_CH, 'x.x.x.x.')) },
      { inst: 'tuba', vol: 0.34, ...parse(oompah(SMART_CH, 'R.O.R.O.')) },
      { inst: 'drum', vol: 0.22, ...drums('k.s.c.s.'.repeat(8)) },
    ],
  },
};

const JINGLES = {
  levelUp: { bpm: 150, voices: [
    { inst: 'marimba', vol: 0.5, ...parse('C5 E5 G5 C6 - . G5 - C6 - - - - - . .') },
    { inst: 'uke', vol: 0.25, ...parse('. . . . . . . . C4+E4+G4 - - - - - . .') },
    { inst: 'whistle', vol: 0.3, ...parse('. . . . . . . . E6 - - - - - . .') },
  ] },
  gold: { bpm: 150, voices: [
    { inst: 'bell', vol: 0.45, ...parse('C6 E6 G6 C7 - . G6 C7 E7 - - - - - - - . .') },
    { inst: 'marimba', vol: 0.35, ...parse('C5 . G5 . C6 . E5 G5 C6 - - - - - - - . .') },
    { inst: 'drum', vol: 0.25, ...drums('s.s.s.s.c.........') },
  ] },
};

// ---- player --------------------------------------------------------------------------

let enabled = true;
let wanted = null; // track name the game wants playing
let cur = null; // { name, gain, t0, step, spb, track }
let timer = null;
let noiseBuf = null;
const LOOKAHEAD = 0.25;
const STRUM_SEC = 0.014; // the notes of a strummed chord come this far apart

export function setMusicEnabled(on) {
  enabled = on;
  if (!on) stopNow();
  else if (wanted) start(wanted);
}

export function playMusic(name) {
  if (wanted === name && cur && cur.name === name) return;
  wanted = name;
  if (enabled) start(name);
}

export function stopMusic() {
  wanted = null;
  stopNow();
}

export function playJingle(name) {
  const ctx = audioCtx();
  if (!enabled || !ctx || ctx.state !== 'running') return;
  // the farm never stops: the jingle plays over the music, which dips for a moment
  if (cur) {
    const t = ctx.currentTime;
    cur.gain.gain.cancelScheduledValues(t);
    cur.gain.gain.setValueAtTime(cur.gain.gain.value, t);
    cur.gain.gain.linearRampToValueAtTime(0.06, t + 0.1);
    cur.gain.gain.linearRampToValueAtTime(0.2, t + 2.2);
  }
  const j = JINGLES[name];
  const g = ctx.createGain();
  g.gain.value = 0.2;
  g.connect(ctx.destination);
  const spb = 60 / j.bpm / 2;
  const t0 = ctx.currentTime + 0.05;
  for (const v of j.voices) {
    for (const e of v.events) {
      const t = t0 + e.step * spb;
      if (v.inst === 'drum') drum(ctx, g, e.d, t, v.vol);
      else note(ctx, g, v.inst, e.m, t + (e.k || 0) * STRUM_SEC, e.len * spb, v.vol);
    }
  }
}

// Called when the audio context becomes available (first touch) or the app comes back.
export function resumeMusic() {
  if (enabled && wanted && (!cur || cur.name !== wanted)) start(wanted);
}
onAudioReady(resumeMusic);

function stopNow() {
  if (!cur) return;
  const ctx = audioCtx();
  const old = cur;
  cur = null;
  try {
    old.gain.gain.cancelScheduledValues(ctx.currentTime);
    old.gain.gain.setValueAtTime(old.gain.gain.value, ctx.currentTime);
    old.gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.4);
    setTimeout(() => old.gain.disconnect(), 600);
  } catch { /* context gone */ }
}

function start(name) {
  const ctx = audioCtx();
  if (!ctx || ctx.state !== 'running') return; // resumeMusic() retries after the first touch
  stopNow();
  const track = TRACKS[name];
  if (!track) return;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, ctx.currentTime);
  g.gain.linearRampToValueAtTime(0.2, ctx.currentTime + 0.8);
  g.connect(ctx.destination);
  const len = Math.max(...track.voices.map(v => v.len));
  cur = { name, gain: g, t0: ctx.currentTime + 0.1, step: 0, spb: 60 / track.bpm / 2, track, len };
  if (!timer) timer = setInterval(tick, 60);
  tick();
}

function tick() {
  const ctx = audioCtx();
  if (!cur || !ctx) return;
  if (document.hidden) return;
  // fell far behind (tab was asleep): jump ahead instead of playing a burst of notes
  const now = ctx.currentTime;
  if (cur.t0 + cur.step * cur.spb < now - 0.5) cur.step = Math.ceil((now - cur.t0) / cur.spb);
  while (cur.t0 + cur.step * cur.spb < now + LOOKAHEAD) {
    // swing: every second eighth comes a little late, for a bouncy country feel
    const t = cur.t0 + cur.step * cur.spb + (cur.step % 2 ? (cur.track.swing || 0) * cur.spb : 0);
    for (const v of cur.track.voices) {
      const s = cur.step % v.len;
      for (const e of v.events) {
        if (e.step !== s) continue;
        if (v.inst === 'drum') drum(ctx, cur.gain, e.d, t, v.vol);
        else note(ctx, cur.gain, v.inst, e.m, t + (e.k || 0) * STRUM_SEC, e.len * cur.spb, v.vol);
      }
    }
    cur.step++;
  }
}

// The instruments.
function note(ctx, out, inst, m, t, dur, vol) {
  const f = freq(m);
  const g = ctx.createGain();
  g.connect(out);
  const osc = (type, fr) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = fr; return o; };
  if (inst === 'uke') {
    // ukulele: a bright nylon pluck that closes quickly
    const o1 = osc('sawtooth', f), o2 = osc('triangle', f * 2);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(f * 7, t);
    lp.frequency.exponentialRampToValueAtTime(f * 1.4, t + 0.18);
    const g2 = ctx.createGain(); g2.gain.value = 0.3;
    o1.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g);
    const end = t + Math.min(0.6, Math.max(0.3, dur + 0.15));
    g.gain.setValueAtTime(vol * 0.6, t);
    g.gain.exponentialRampToValueAtTime(0.001, end);
    o1.start(t); o2.start(t); o1.stop(end); o2.stop(end);
  } else if (inst === 'marimba' || inst === 'bell') {
    // marimba: a soft wooden mallet; bell (glockenspiel): metal, higher and longer
    const bell = inst === 'bell';
    const base = bell ? f * 2 : f;
    const o1 = osc('sine', base), o2 = osc('sine', base * (bell ? 2.76 : 4));
    const g2 = ctx.createGain();
    o1.connect(g); o2.connect(g2); g2.connect(g);
    const end = t + (bell ? 1.1 : 0.55);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, end);
    g2.gain.setValueAtTime(bell ? 0.35 : 0.25, t);
    g2.gain.exponentialRampToValueAtTime(0.001, t + (bell ? 0.4 : 0.08));
    o1.start(t); o2.start(t); o1.stop(end); o2.stop(end);
  } else if (inst === 'whistle') {
    // a person whistling: a pure tone with a gentle vibrato, and a slide up into each note
    // made by a tiny second tone (automating the vibrato'd frequency stalls Chromium)
    const o = osc('sine', f);
    const lfo = osc('sine', 6), lg = ctx.createGain();
    lg.gain.value = f * 0.01;
    lfo.connect(lg); lg.connect(o.frequency);
    o.connect(g);
    const end = t + dur;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol * 0.5, t + 0.04);
    g.gain.setValueAtTime(vol * 0.5, Math.max(t + 0.04, end - 0.05));
    g.gain.exponentialRampToValueAtTime(0.001, end + 0.06);
    o.start(t); lfo.start(t); o.stop(end + 0.08); lfo.stop(end + 0.08);
    const sl = osc('sine', f * 0.94), sg = ctx.createGain();
    sl.frequency.setValueAtTime(f * 0.94, t);
    sl.frequency.linearRampToValueAtTime(f, t + 0.05);
    sl.connect(sg); sg.connect(out);
    sg.gain.setValueAtTime(vol * 0.25, t);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    sl.start(t); sl.stop(t + 0.07);
  } else {
    // tuba: a round, short brass "oom" and "pah"
    const o1 = osc('triangle', f), o2 = osc('square', f);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = f * 3.5;
    const g2 = ctx.createGain(); g2.gain.value = 0.25;
    o1.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g);
    const end = t + Math.min(dur, 0.3);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, end + 0.08);
    o1.start(t); o2.start(t); o1.stop(end + 0.1); o2.stop(end + 0.1);
  }
}

function drum(ctx, out, d, t, vol) {
  if (d === 'k') {
    // a soft kick, more thump than boom
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(50, t + 0.12);
    g.gain.setValueAtTime(vol * 0.9, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    o.connect(g); g.connect(out);
    o.start(t); o.stop(t + 0.2);
  } else if (d === 'c') {
    // hand clap: a few quick noise bursts
    for (let k = 0; k < 3; k++) hit(ctx, out, t + k * 0.012, 0.06, vol * 0.4, 'bandpass', 1400);
  } else if (d === 's') {
    hit(ctx, out, t, 0.05, vol * 0.22, 'highpass', 6000);
  } else if (d === 'b') {
    // woodblock: a hollow "tok"
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = 880;
    g.gain.setValueAtTime(vol * 0.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    o.connect(g); g.connect(out);
    o.start(t); o.stop(t + 0.08);
  }
}

function hit(ctx, out, t, dur, vol, type, f) {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const fl = ctx.createBiquadFilter();
  fl.type = type;
  fl.frequency.value = f;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(fl); fl.connect(g); g.connect(out);
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.02);
}

export const MUSIC_TRACKS = Object.keys(TRACKS);
export const JINGLE_NAMES = Object.keys(JINGLES);

// Name of the tune playing now, or null (for the automated test).
export const musicNow = () => (cur ? cur.name : null);
