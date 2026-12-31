# Donut Duty: design

**Goal.** A pig in a green office holds a tray and catches falling donuts. Catch 15 to win. Dodge falling staplers: three hits and you lose.

**Controls.** Left/Right arrow or A/D moves the tray. Enter starts, and restarts from win or loss. B on the title screen toggles blood (on) or goo (off). Click or tap also starts. M mutes or unmutes sound.

**Loop.** Donuts and staplers spawn at the top at random x. Each frame: move the tray, fall, check catches (donut meets tray: +1 score, sparkle), check hits (stapler meets pig: -1 life, blood burst, 70 ms hit-stop, camera shake, red flash). Donuts that miss just fall away, no penalty.

**Win and lose.** Win at 15 donuts caught. Lose at 0 lives (3 stapler hits). Both end screens show Enter to play again.

**Difficulty curve (levels.js).** Three waves, shown as a banner on entry:
1. Morning Post (0-4 caught): donut every 0.9 s, slow; staplers every 3.4 s.
2. Coffee Run (5-9): donut every 0.7 s, faster; staplers every 2.7 s.
3. Deadline (10-14): donut every 0.55 s, fastest; staplers every 2.4 s, fastest.

**Look (art.js).** Flat cartoon. Mint walls, a window, two desks with monitors, a plant, green carpet. Pink pig with ears and tray arms. Frosted donuts with sprinkles. Grey staplers with a red top. Blood is dark red drops and stains on the floor; goo is green.

**Sound (audio.js, synth only).** Sounds: start, catch, hit, wave, win, lose, each with a pitch jitter of +-7% per play. A synth bouncy loop starts on the first key press and ducks on win or lose. M toggles mute.

**Exports each module must keep.**
- `art.js`: `drawFrame(ctx, view, fx)`. Draws everything in 960 x 540 world units; `view` is the `window.game` snapshot.
- `audio.js`: `unlock()`, `play(name)` with names in `SOUND_NAMES`, `toggleMute()`, `isMuted()`.
- `levels.js`: `WIN_SCORE`, `LIVES`, `TUNING`, `WAVES`, `waveFor(score)`, `waveConfig(wave)`.

**Test state.** `window.game` is plain JSON, rebuilt every frame: `state` (title, playing, won, lost), `score`, `level` (wave), `lives`, `player` and `tray` (centres), `target` (lowest donut still above the tray, or the pig's own position when none), `donuts`, `staplers`.

