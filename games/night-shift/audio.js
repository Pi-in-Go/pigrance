// audio.js — all sound for Night Shift. Owner: Yara. Synth only (Web Audio API): no files, no network.
// Exports (keep these names):
//   initAudio()            create the AudioContext. Call from a key press (browsers need a gesture).
//                          Returns true when audio is running, false when it is unavailable. Never throws.
//   playSfx(name)          one of: start, clean, bump, coffee, floor, warn, win, lose
//   setHum(on, level)      office hum plus run music under the play. level 0..1 (busier, darker floors are louder)
//   isMuted()              true while muted with the M key
// M toggles mute at any time. Pressing M before the first key press only sets the flag.

let ctx = null;
let master = null; // mute happens here
let sfxBus = null;
let musicBus = null;
let humBus = null;
let noiseBuf = null;
let muted = false;

let hum = null; // { o, g }
let music = null; // { step, next, timer }
let runLevel = 0; // 0..1, set by setHum; busier floors add layers to the music

const MASTER_VOL = 0.9;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

function now() {
  return ctx.currentTime;
}

function resumeCtx() {
  if (ctx && ctx.state === 'suspended') {
    try {
      const p = ctx.resume();
      if (p && p.catch) p.catch(() => {});
    } catch {
      // ignore: audio stays silent
    }
  }
}

export function initAudio() {
  if (ctx) {
    resumeCtx();
    return true;
  }
  try {
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return false;
    const c = new AC();

    master = c.createGain();
    master.gain.value = muted ? 0 : MASTER_VOL;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 4;
    master.connect(comp).connect(c.destination);

    sfxBus = c.createGain();
    sfxBus.gain.value = 0.55;
    sfxBus.connect(master);
    musicBus = c.createGain();
    musicBus.gain.value = 0.4;
    musicBus.connect(master);
    humBus = c.createGain();
    humBus.gain.value = 1;
    humBus.connect(master);

    // One shared 2 s white-noise buffer for every noise hit.
    const len = Math.floor(c.sampleRate * 2);
    noiseBuf = c.createBuffer(1, len, c.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    ctx = c;
  } catch {
    ctx = null;
    return false;
  }
  resumeCtx();
  return true;
}

// Mute with M. Works any time; the flag is kept even before audio exists.
function toggleMute() {
  muted = !muted;
  if (!ctx || !master) return;
  try {
    master.gain.setTargetAtTime(muted ? 0 : MASTER_VOL, now(), 0.03);
  } catch {
    // ignore
  }
}

if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('keydown', (e) => {
    if ((e.key === 'm' || e.key === 'M') && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) toggleMute();
  });
}

// One oscillator note with an optional pitch glide and filter.
function tone({ type = 'square', f0, f1 = f0, dur = 0.2, vol = 0.2, at, bus = sfxBus, filter = null, attack = 0.004 }) {
  const t = at === undefined ? now() : at;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node = o;
  if (filter) {
    const f = ctx.createBiquadFilter();
    f.type = filter.type;
    f.frequency.value = filter.f;
    if (filter.q) f.Q.value = filter.q;
    node.connect(f);
    node = f;
  }
  node.connect(g).connect(bus);
  o.start(t);
  o.stop(t + dur + 0.05);
  o.onended = () => {
    try {
      o.disconnect();
      g.disconnect();
    } catch {
      // ignore
    }
  };
}

// Short filtered noise burst (clicks, swooshes, thuds).
function noise({ dur = 0.15, vol = 0.2, f = 1000, type = 'bandpass', q = 1, at, bus = sfxBus }) {
  const t = at === undefined ? now() : at;
  const src = ctx.createBufferSource();
  const filt = ctx.createBiquadFilter();
  const g = ctx.createGain();
  src.buffer = noiseBuf;
  filt.type = type;
  filt.frequency.value = f;
  filt.Q.value = q;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(filt).connect(g).connect(bus);
  src.start(t, Math.random() * (noiseBuf.duration - dur - 0.05));
  src.stop(t + dur + 0.02);
}

// Bell: a sine with two inharmonic partials that ring out.
function bell(f, delay, vol, dur = 0.9) {
  const t = now() + delay;
  tone({ type: 'sine', f0: f, dur, vol, at: t });
  tone({ type: 'sine', f0: f * 2.76, dur: dur * 0.5, vol: vol * 0.3, at: t });
  tone({ type: 'sine', f0: f * 5.4, dur: dur * 0.25, vol: vol * 0.12, at: t });
}

let warnCount = 0;

const SFX = {
  // Rising two-tone, square.
  start() {
    tone({ f0: 330, f1: 660, dur: 0.18, vol: 0.15 });
    tone({ f0: 660, f1: 990, dur: 0.2, vol: 0.12, at: now() + 0.15 });
  },
  // Short high blip with a little swish: one per spill mopped.
  clean() {
    const t = now();
    tone({ type: 'triangle', f0: 1200, f1: 1900, dur: 0.07, vol: 0.16, at: t });
    noise({ type: 'highpass', f: 4000, q: 0.7, dur: 0.05, vol: 0.06, at: t });
  },
  // Low thud and a crunch of noise: a sleepwalker collision.
  bump() {
    const t = now();
    tone({ type: 'sine', f0: 120, f1: 38, dur: 0.32, vol: 0.5, at: t });
    noise({ type: 'lowpass', f: 520, q: 0.8, dur: 0.22, vol: 0.3, at: t });
  },
  // Two rising sine bloops.
  coffee() {
    tone({ type: 'sine', f0: 300, f1: 600, dur: 0.12, vol: 0.2 });
    tone({ type: 'sine', f0: 600, f1: 900, dur: 0.12, vol: 0.15, at: now() + 0.1 });
  },
  // Two-note bell chime on each new floor.
  floor() {
    bell(659.25, 0, 0.2);
    bell(987.77, 0.16, 0.2);
  },
  // Tick every second in the last 10 s. Pitch climbs as the sun gets closer.
  warn() {
    const t = now();
    const step = warnCount % 10;
    warnCount += 1;
    tone({ type: 'square', f0: 1800 + step * 70, f1: 1600 + step * 70, dur: 0.035, vol: 0.08, at: t });
    noise({ type: 'bandpass', f: 3500, q: 3, dur: 0.02, vol: 0.15, at: t });
  },
  // Rising major arpeggio that rings out.
  win() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.35, vol: 0.2, at: now() + i * 0.13 }));
    bell(1046.5, 0.7, 0.18, 1.4);
    bell(783.99, 0.7, 0.12, 1.4);
  },
  // Falling sawtooth: the run is over.
  lose() {
    tone({ type: 'sawtooth', f0: 440, f1: 110, dur: 1.0, vol: 0.25 });
    tone({ type: 'sawtooth', f0: 220, f1: 55, dur: 1.0, vol: 0.1 });
  },
};

export function playSfx(name) {
  if (!ctx || !SFX[name]) return;
  try {
    SFX[name]();
  } catch {
    // Sound must never stop the game.
  }
}

// Run music: a 4-bar minor loop (Am F C G) at 100 BPM. Synth kick, bass, arpeggio, hats.
const MUSIC = {
  bpm: 100,
  bars: [
    { bass: 45, arp: [57, 60, 64, 69] }, // Am
    { bass: 41, arp: [53, 57, 60, 65] }, // F
    { bass: 48, arp: [48, 52, 55, 60] }, // C
    { bass: 43, arp: [55, 59, 62, 67] }, // G
  ],
};

function scheduleStep(step, t, level) {
  const bar = MUSIC.bars[Math.floor(step / 16) % 4];
  const s = step % 16;
  const sd = 60 / MUSIC.bpm / 4;

  // Kick on every beat.
  if (s % 4 === 0) tone({ type: 'sine', f0: 110, f1: 45, dur: 0.16, vol: 0.5, at: t, bus: musicBus });
  // Bass on eighths, opening up with the floor.
  if (s % 2 === 0) {
    tone({
      type: 'sawtooth',
      f0: midi(bar.bass),
      dur: sd * 1.8,
      vol: 0.09,
      at: t,
      bus: musicBus,
      filter: { type: 'lowpass', f: 240 + 600 * level, q: 2 },
    });
  }
  // Arpeggio on every sixteenth, an octave higher in the second half of each bar.
  const note = bar.arp[s % 4] + (Math.floor(s / 8) % 2 ? 12 : 0);
  tone({ type: 'triangle', f0: midi(note), dur: sd * 0.9, vol: 0.03 + 0.025 * level, at: t, bus: musicBus });
  // Hi-hat on the off-beats, only on the busier floors.
  if (s % 4 === 2 && level > 0.25) {
    noise({ type: 'highpass', f: 7000, q: 0.5, dur: 0.03, vol: 0.03 + 0.04 * level, at: t, bus: musicBus });
  }
}

function pumpMusic() {
  if (!music || !ctx) return;
  const sd = 60 / MUSIC.bpm / 4;
  // If the tab was in the background and timers stalled, restart the schedule rather than bursting.
  if (music.next < now() - 0.2) music.next = now() + 0.05;
  while (music.next < now() + 0.12) {
    scheduleStep(music.step, music.next, runLevel);
    music.next += sd;
    music.step += 1;
  }
}

function startMusic() {
  if (!ctx || music) return;
  music = { step: 0, next: now() + 0.15, timer: null };
  music.timer = setInterval(pumpMusic, 25);
  pumpMusic();
}

function stopMusic() {
  if (!music) return;
  clearInterval(music.timer);
  music = null; // notes already scheduled (under 0.12 s) finish naturally
}

// True while sound is muted (M key). main.js shows it on the HUD.
export function isMuted() {
  return muted;
}

export function setHum(on, level = 0) {
  if (!ctx) return;
  const amount = clamp01(Number(level) || 0);
  runLevel = amount;
  try {
    if (on && !hum) {
      const o = ctx.createOscillator();
      const f = ctx.createBiquadFilter();
      const g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.value = 55;
      f.type = 'lowpass';
      f.frequency.value = 180;
      g.gain.value = 0;
      o.connect(f).connect(g).connect(humBus);
      o.start();
      hum = { o, g };
    }
    if (hum) {
      hum.g.gain.setTargetAtTime(on ? 0.02 + 0.03 * amount : 0, now(), 0.2);
      hum.o.frequency.setTargetAtTime(55 + 8 * amount, now(), 0.5);
    }
    if (on) startMusic();
    else stopMusic();
  } catch {
    // Sound must never stop the game.
  }
}
