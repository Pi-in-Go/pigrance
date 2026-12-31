// audio.js: all sound, synthesized in code with the Web Audio API. Owner: Elio.
// Exports: unlock(), play(name), SOUND_NAMES (the six DESIGN.md names), plus toggleMute() and isMuted().
// Synth only: no files, no network. Each play jitters pitch +-7%. M toggles mute.
// Never throws: without Web Audio, or before the first key press, every call is a no-op.

export const SOUND_NAMES = ["start", "catch", "hit", "wave", "win", "lose"];

const MUSIC_LEVEL = 0.22;
const MASTER_LEVEL = 0.8;
const EIGHTH = 60 / 118 / 2; // 118 BPM, eighth-note steps; a 4-bar loop is 32 steps

// Bouncy office-lounge loop: C, Am, F, G. Bass root and chord tones in MIDI numbers.
const BARS = [
  { bass: 48, chord: [60, 64, 67, 72] },
  { bass: 45, chord: [57, 60, 64, 69] },
  { bass: 41, chord: [53, 57, 60, 65] },
  { bass: 43, chord: [55, 59, 62, 67] },
];

const state = {
  ctx: null,
  master: null,
  music: null,
  noiseBuf: null,
  muted: false,
  musicOn: false,
  timer: null,
  nextT: 0,
  step: 0,
  pending: [],
};

const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
const jitter = () => 1 + (Math.random() * 2 - 1) * 0.07;

// One oscillator with an amplitude envelope, optional pitch glide and lowpass sweep.
function tone(bus, type, f0, t, dur, peak, o = {}) {
  const c = state.ctx;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f0, t);
  if (o.f1) osc.frequency.exponentialRampToValueAtTime(o.f1, t + dur);
  let node = osc;
  if (o.lp) {
    const f = c.createBiquadFilter();
    f.type = "lowpass";
    f.Q.value = o.q || 1;
    f.frequency.setValueAtTime(o.lp, t);
    if (o.lpTo) f.frequency.exponentialRampToValueAtTime(o.lpTo, t + dur);
    osc.connect(f);
    node = f;
  }
  node.connect(g);
  g.connect(bus);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + (o.attack || 0.006));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

// Decaying noise burst, optionally high- or low-passed.
function noise(bus, t, dur, peak, o = {}) {
  const c = state.ctx;
  const src = c.createBufferSource();
  src.buffer = state.noiseBuf;
  const g = c.createGain();
  let node = src;
  if (o.hp) {
    const f = c.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = o.hp;
    node.connect(f);
    node = f;
  }
  if (o.lp) {
    const f = c.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = o.lp;
    node.connect(f);
    node = f;
  }
  node.connect(g);
  g.connect(bus);
  g.gain.setValueAtTime(peak, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.05);
}

// A glassy bell: sine fundamental plus two inharmonic partials.
function bell(bus, f, t, dur, peak) {
  tone(bus, "sine", f, t, dur, peak);
  tone(bus, "sine", f * 2.76, t, dur * 0.5, peak * 0.25);
  tone(bus, "sine", f * 5.4, t, dur * 0.25, peak * 0.1);
}

// One voice per event. p is the per-play pitch jitter; t is the start time; b is the sfx bus.
const VOICES = {
  // Rising square sweep with a whoosh, then a bright major chord.
  start(p, t, b) {
    noise(b, t, 0.12, 0.12, { hp: 2500 });
    tone(b, "square", 300 * p, t, 0.2, 0.1, { f1: 900 * p, lp: 2400, lpTo: 6000 });
    [72, 76, 79, 84].forEach((m, i) => tone(b, "triangle", midi(m) * p, t + 0.18 + i * 0.03, 0.4, 0.09));
  },
  // Short high ping with a soft octave shimmer. Quick and bright.
  catch(p, t, b) {
    tone(b, "triangle", midi(84) * p, t, 0.14, 0.22);
    tone(b, "sine", midi(96) * p, t + 0.005, 0.09, 0.06);
  },
  // Noise crack, a falling square, and a sub thump. Heavy and short.
  hit(p, t, b) {
    noise(b, t, 0.2, 0.6, { lp: 1400 });
    tone(b, "sawtooth", 190 * p, t, 0.28, 0.2, { f1: 60 * p, lp: 1100, lpTo: 200 });
    tone(b, "sine", 95 * p, t, 0.22, 0.35, { f1: 40 * p });
  },
  // Two soft bells, ascending: a new wave is starting.
  wave(p, t, b) {
    bell(b, midi(76) * p, t, 0.55, 0.2);
    bell(b, midi(83) * p, t + 0.16, 0.7, 0.18);
  },
  // Triangle arpeggio up to a sustained square chord with a bell on top.
  win(p, t, b) {
    [72, 76, 79, 84].forEach((m, i) => tone(b, "triangle", midi(m) * p, t + i * 0.11, 0.2, 0.22));
    [84, 88, 91].forEach((m) => tone(b, "square", midi(m) * p, t + 0.46, 0.9, 0.05, { attack: 0.02, lp: 3000 }));
    bell(b, midi(96) * p, t + 0.46, 1.0, 0.1);
  },
  // Sawtooth slide down through a closing filter, then a falling minor phrase.
  lose(p, t, b) {
    tone(b, "sawtooth", 380 * p, t, 1.0, 0.16, { f1: 70 * p, lp: 1500, lpTo: 150 });
    [62, 58, 55].forEach((m, i) => tone(b, "triangle", midi(m) * p, t + i * 0.28, 0.4, 0.18));
  },
};

// ---- music: a scheduled loop of kick, hat, bass and arpeggio on a separate bus ----

function musicStep(i, t) {
  const bar = BARS[(i >> 3) & 3];
  const k = i & 7;
  const b = state.music;
  if (k % 4 === 0) tone(b, "sine", 120, t, 0.14, 0.5, { f1: 45 });
  if (k % 2 === 1) noise(b, t, 0.03, 0.06, { hp: 7000 });
  if (k === 0 || k === 3 || k === 4 || k === 6) {
    tone(b, "triangle", midi(bar.bass + (k === 3 || k === 6 ? 12 : 0)), t, EIGHTH * 1.4, 0.3, { attack: 0.01 });
  }
  const n = bar.chord[k % 4] + (k >= 4 ? 12 : 0);
  tone(b, "square", midi(n), t, EIGHTH * 0.7, 0.035, { lp: 2500 });
}

function tick() {
  try {
    const c = state.ctx;
    if (!c || c.state !== "running" || !state.musicOn) return;
    if (state.nextT < c.currentTime) state.nextT = c.currentTime + 0.05;
    while (state.nextT < c.currentTime + 0.15) {
      musicStep(state.step, state.nextT);
      state.nextT += EIGHTH;
      state.step = (state.step + 1) % 32;
    }
  } catch (_) {
    // audio is optional; never let the scheduler throw into the game loop
  }
}

function startMusic() {
  if (!state.ctx || state.musicOn) return;
  state.musicOn = true;
  state.music.gain.setTargetAtTime(MUSIC_LEVEL, state.ctx.currentTime, 0.2);
  if (!state.timer) state.timer = setInterval(tick, 25);
  tick();
}

function stopMusic() {
  if (!state.ctx || !state.musicOn) return;
  state.musicOn = false;
  state.music.gain.setTargetAtTime(0, state.ctx.currentTime, 0.15);
}

function applyMute() {
  try {
    if (state.master) state.master.gain.setTargetAtTime(state.muted ? 0 : MASTER_LEVEL, state.ctx.currentTime, 0.02);
  } catch (_) {}
}

function flushPending() {
  const names = state.pending.splice(0);
  for (const n of names) play(n);
}

// Call from a user gesture (key or pointer). Creates the AudioContext on first use and starts the title loop.
export function unlock() {
  try {
    if (!state.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      state.ctx = ctx;
      state.master = ctx.createGain();
      state.master.gain.value = state.muted ? 0 : MASTER_LEVEL;
      state.master.connect(ctx.destination);
      state.music = ctx.createGain();
      state.music.gain.value = 0;
      state.music.connect(state.master);
      const len = Math.floor(ctx.sampleRate);
      state.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = state.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      startMusic();
    }
    if (state.ctx.state === "suspended") {
      const p = state.ctx.resume();
      if (p && p.then) p.then(flushPending, () => {});
    }
  } catch (_) {
    state.ctx = null;
  }
}

// Play a named sound from SOUND_NAMES. Unknown names and missing audio are silently ignored.
export function play(name) {
  try {
    if (!SOUND_NAMES.includes(name)) return;
    const c = state.ctx;
    if (!c) return;
    if (c.state !== "running") {
      // Just after the first gesture the context may still be resuming: queue briefly.
      if (c.state === "suspended" && state.pending.length < 3) state.pending.push(name);
      return;
    }
    if (name === "start") startMusic();
    if (name === "win" || name === "lose") stopMusic();
    if (state.muted) return;
    const t = c.currentTime + 0.01;
    VOICES[name](jitter(), t, state.master);
  } catch (_) {
    // audio is optional
  }
}

// Mute or unmute everything. Returns the new muted state.
export function toggleMute() {
  state.muted = !state.muted;
  applyMute();
  return state.muted;
}

export function isMuted() {
  return state.muted;
}

if (typeof window !== "undefined" && window.addEventListener) {
  window.addEventListener("keydown", (e) => {
    if (e.code === "KeyM" && !e.repeat) toggleMute();
  });
}
