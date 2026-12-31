// levels.js: all levels, waves and tuning. Owner: Nadia.
// Exports (keep these names and shapes): WIN_SCORE, LIVES, TUNING, WAVES, waveFor(score), waveConfig(wave).

export const WIN_SCORE = 15; // donuts to catch to win
export const LIVES = 3; // stapler hits before you lose

export const TUNING = {
  pigSpeed: 520, // tray speed, px per second
  hitStopMs: 70, // simulation freeze on a stapler hit
  shake: 9, // camera shake on a hit, px, decays
  bannerSeconds: 1.6, // wave banner on screen
};

// Three short waves, as the brief asks. goal = total donuts caught when the wave ends (cumulative).
// donutEvery / staplerEvery are seconds between spawns (randomised +-20%).
// donutSpeed / staplerSpeed are [min, max] fall speed in px per second.
//
// Fairness: a stapler spans about 425 px from spawn to the tray zone, and the pig needs
// about 0.3 s to step clear of one at 520 px/s. The tightest stapler gap at the tray is kept
// above 1.5 s in every wave. Donuts never cost anything and keep spawning until you have 15.
//
// Pacing: a clean run takes about 15 to 20 seconds, so the playtest's 30 s autopilot budget fits.
export const WAVES = [
  // 1. Morning Post: learn the tray. Slow donuts, slow staplers.
  { name: "Morning Post", goal: 5, donutEvery: 0.9, donutSpeed: [170, 210], staplerEvery: 3.4, staplerSpeed: [200, 225] },
  // 2. Coffee Run: faster donuts, staplers arrive more often.
  { name: "Coffee Run", goal: 10, donutEvery: 0.7, donutSpeed: [210, 260], staplerEvery: 2.7, staplerSpeed: [230, 255] },
  // 3. Deadline: everything fast at once. Hardest finish.
  { name: "Deadline", goal: WIN_SCORE, donutEvery: 0.55, donutSpeed: [240, 300], staplerEvery: 2.4, staplerSpeed: [240, 265] },
];

// 1-based wave number for a score.
export function waveFor(score) {
  const i = WAVES.findIndex((w) => score < w.goal);
  return (i < 0 ? WAVES.length - 1 : i) + 1;
}

// Wave config for a 1-based wave number (clamped).
export function waveConfig(wave) {
  const i = Math.min(WAVES.length, Math.max(1, Math.floor(wave))) - 1;
  return WAVES[i];
}
