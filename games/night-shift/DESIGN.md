# Night Shift — design

**Goal.** You are the night janitor. Push a mop cart down an endless office corridor and reach the roof before sunrise. Each floor is darker and busier than the last.

**Controls.**
- LEFT / RIGHT (or A / D): steer the cart across the corridor.
- UP (or W): push hard. Faster, but costs energy.
- DOWN (or S): ease off. Slower, saves energy.
- P: pause or resume. R: restart the shift. M: mute or unmute sound (a "SOUND OFF" label shows on the HUD).
- ENTER: start from the title, and start a new shift after a win or loss (ignored for the first 0.8 s of the end screen).
- Touch: left third steers left, right third steers right, middle pushes, bottom of the middle eases off. Tap the title or an end screen to start. Leaving the window pauses the shift.

**Loop.** The corridor scrolls toward you at 10 m/s (16 m/s while pushing, 5 m/s while easing off). Drive over glowing spills to mop them: points (spill value × chain multiplier), a small energy refill (0.5), and a chain that multiplies the score for every three mops in a row. Sleepwalkers drift across the corridor; hitting one costs 16 energy and stuns the cart for 0.6 s. Coffee cups refill 18 energy and give a 3-second speed boost (×1.3). Cups sit off the centre line (|x| 0.4 to 0.5), so the middle lane cannot reach them. Score also rises by 1 point per metre. Floors are 150 m each, so the roof is at 600 m.

**Energy.** Start 100. Cruise costs 1.4/s, push 2.8/s, ease-off 0.6/s. Energy only runs out through a mix of push, bumps and too few refills.

**Win.** Reach the roof (600 m) while energy is above zero and before the sunrise clock runs out. The dawn bonus is 10 points per second left.

**Lose.** Energy reaches zero ("ENERGY SPENT"), or the sunrise clock reaches zero ("THE SUN CAME UP FIRST"). The sun clock is 50 s. Cruising alone covers 500 m in that time. Even with every one of the seven coffee cups, cruising reaches about 563 m, so a shift without any push is lost. Pushing adds 6 m per second over cruise, so the roof needs about 17 s of pushing with no cups, or about 6 s with all seven cups. Stuns cost time as well.

**Difficulty curve.** The layout is authored in `levels.js`: seven waves, each teaching one thing (see `waveInfo`). Floors set how dark and how fast things are: sleepwalker sway and walk speed rise, spill value goes 50 → 125, and dark and flickering lights rise from 0 to 0.6. The layout has more things on each floor than the one before: sleepwalkers 6, 12, 15, 17 per floor, and all spawned things 24, 26, 38, 44. The layout is fixed, so every run is the same. That choice is deliberate (see QA.md).

**Look.** Retro green vocational-office. Pseudo-3D corridor with a perspective floor and ceiling, wall seams, doors marked ROOM NNN, flickering ceiling panels, scanlines and a vignette. Monochrome green palette: ink `#010803`, mid `#2fbf5a`, bright `#6dff8e`, warning `#d6ff3a`. Sleepwalkers are green silhouettes with their arms out and a small "z". The mop cart sits at the bottom of the screen. Popups stack above the cart and show points ("+150  CHAIN x2"). The HUD is monospace text in panels. Side panels take at most half the width, so phones stay clear.

**Sound (synth only, `audio.js`).** start (rising two-tone), clean (short high blip per mop), bump (low thud and noise), coffee (two rising sine bloops), floor (two-note chime on each new floor), warn (tick every second in the last 10 s), win (rising arpeggio), lose (falling sawtooth). A low office hum and music play during the run and get louder with each floor.

**Exports each module must keep.** main.js uses nothing else.

- `art.js`: `drawTitle(ctx, W, H, clock)`, `drawGame(ctx, W, H, view)`, `drawEnd(ctx, W, H, view)`.
  - `drawGame` view: `clock, camDepth, corridorHalf, trackLength, distance, floor{index,name,dark}, dark, sunrise, sunriseTotal, sunProgress, energy, energyMax, score, combo, multiplier, boost, boostLeft, sprint, stunned, paused, muted, shake, flash, banner{text,t}|null, player{x,speed}, employees[{x,z,phase}], spills[{x,z,size,value}], cups[{x,z}]`. `z` is metres ahead of the cart.
  - `drawEnd` view: `state ('won'|'lost'), reason, score, level, cleaned, bonus, endT, clock`.
- `audio.js`: `initAudio()`, `playSfx(name)` where name is one of `start, clean, bump, coffee, floor, warn, win, lose`, `setHum(on, level)`, and `isMuted()` (true while muted with M).
- `levels.js`: `TUNING` (plain object of numbers), `floorCount()`, `floorInfo(index)`, `floorIndexAt(pos)`, `trackLength()`, `spawnWave(fromPos, toPos, rand)`. `spawnWave` returns `{kind:'employee'|'spill'|'cup', pos, x, ...}` entries. Extra for tests and the director: `waveInfo(pos)`.

**Read-only state.** `window.game` is plain JSON, rebuilt every frame: `state` ('title'|'playing'|'won'|'lost'), `reason`, `paused`, `muted`, `score`, `level` (1–4), `floorName`, `energy`, `sunrise`, `distance`, `trackLength`, `speed`, `combo`, `multiplier`, `cleaned`, `bumps`, `cupsTaken`, `boost`, `stunned`, `sprinting`, `player{x,z,pos,speed,...}`, `target{kind,x,z}`, `employees[{x,z}]`, `spills[{x,z,value}]`, `cups[{x,z}]`.

**Tests.** `playtest.json` plays title, steering, sprint, the autopilot run to the roof (`won`), a restart, and an energy-loss run (`lost`/`energy`). Run with `studio-test games/night-shift`. Also checked by hand: sunrise loss, touch steering, pause and restart, and the layout counts above.
