// Everything the office plays, made in code. Safari and the PiG Roam app start sound only inside a click or key press,
// so one context is woken there and kept: a dart lands long after its click.
let ctx: AudioContext | undefined;
let noise: AudioBuffer | undefined;

export function wakeSound() {
  if (!window.AudioContext) return;
  ctx ??= new AudioContext();
  if (ctx.state !== "running") void ctx.resume().catch(() => {});
}

function envelope(at: number, peak: number, length: number) {
  const gain = ctx!.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  gain.connect(ctx!.destination);
  return gain;
}
function tone(type: OscillatorType, from: number, to: number, length: number, peak: number, delay = 0) {
  const at = ctx!.currentTime + delay;
  const osc = ctx!.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + length);
  osc.connect(envelope(at, peak, length));
  osc.start(at);
  osc.stop(at + length + 0.02);
}
function hiss(type: BiquadFilterType, from: number, to: number, length: number, peak: number, delay = 0) {
  const at = ctx!.currentTime + delay;
  if (!noise) {
    noise = ctx!.createBuffer(1, ctx!.sampleRate / 2, ctx!.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const source = ctx!.createBufferSource(),
    filter = ctx!.createBiquadFilter();
  source.buffer = noise;
  filter.type = type;
  filter.frequency.setValueAtTime(from, at);
  filter.frequency.exponentialRampToValueAtTime(to, at + length);
  source.connect(filter).connect(envelope(at, peak, length));
  source.start(at);
  source.stop(at + length + 0.02);
}

// The one context of the page, for speech too.
export function audio() {
  wakeSound();
  return ctx!;
}

const sounds = {
  listen: () => tone("sine", 520, 780, 0.09, 0.12),
  sent: () => tone("sine", 780, 520, 0.09, 0.1),
  swing: () => hiss("bandpass", 500, 1900, 0.17, 0.5),
  shot() {
    hiss("highpass", 1200, 500, 0.07, 0.45);
    tone("triangle", 620, 140, 0.09, 0.35);
  },
  bat() {
    tone("sine", 190, 55, 0.2, 0.75);
    hiss("lowpass", 2600, 300, 0.1, 0.65);
  },
  gun() {
    tone("square", 320, 170, 0.05, 0.2);
    tone("sine", 820, 300, 0.12, 0.3, 0.02);
  },
  hands() {
    tone("sine", 150, 48, 0.16, 0.8);
    hiss("lowpass", 1500, 200, 0.07, 0.6);
  },
  // A startled pig: two short squeals.
  squeal() {
    const pitch = 0.88 + Math.random() * 0.3;
    tone("sawtooth", 560 * pitch, 1150 * pitch, 0.11, 0.13, 0.05);
    tone("sawtooth", 1080 * pitch, 520 * pitch, 0.2, 0.15, 0.17);
  },
};
export function play(name: keyof typeof sounds) {
  if (ctx?.state === "running") sounds[name]();
  // Woken by this very click: it runs in a moment.
  else void ctx?.resume().then(() => sounds[name]());
}
