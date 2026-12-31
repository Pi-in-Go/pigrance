# Night Shift — QA notes (Theo)

Build reviewed: `games/night-shift/` as it stands (no game files edited).
Official run: `studio-test games/night-shift` → **PASS**, 49.8 s (limit 80 s).
Recording: `.lumon/captures/cc02b5a8-f176-47aa-a3a1-1e8e4434b88d.mp4` (49 s, 960×540).
Final screenshot: `.lumon/captures/5f51ccae-94c7-4b51-891d-a5448f7b3250.png`.

## Bugs and weak spots, most serious first

1. **[FIXED]** **Pushing is optional, and the sunrise clock is nearly free to beat (balance / design mismatch).**
   Seven of the ten coffee cups can be reached from the centre lane (178 m at x -0.30, 282 m at 0.00, 306 m at -0.10, 328 m at 0.10, 442 m, 497 m and 562 m at 0.00). The other three (72 m, 384 m, 414 m) sit off-centre. Each coffee gives a 4 s boost at 1.45× speed.
   - Repro: `studio-test`-style or manual: press Enter, then press **no keys** for about 55 s. Result I got twice: `state=won, reason=roof` at 54.3 s and 54.7 s, with 0.27 s of sun left, 7 coffees taken, 9 bumps, energy 41.7.
   - DESIGN.md says cruise-only loses at 550 m and you must push about 8 s to win. That is only true if you avoid the centre coffees. A player who never presses Up can still win.
   - Side effect: the energy-loss ending is hard to reach. A sprint all the way is 37.5 s and costs about 90 energy, and the coffees refill it, so energy only runs out after several collisions (my deliberate-collision lost run needed 7).
   - Suggested fix (levels owner): move most cups off the centre line (to ±0.4–0.5, where the 0.36 reach does not touch them), or make coffee boost cheaper to skip, so holding centre is no longer a free win.

2. **[FIXED]** **Narrow/portrait screens break the HUD (layout bug).**
   - Repro: open the game at 390×844 and press Enter.
   - The bottom-left ENERGY panel is 17 × fs wide (fs = 24 at that height, so about 408 px), which is wider than the 390 px screen. It collides with the ROOF panel, and the ROOF panel runs off the right edge.
   - The floor banner ("FLOOR 1 · SALES") and its sub-line are clipped on both sides.
   - The top-left floor panel overlaps the SUNRISE panel.
   - 800×450 and 960×540 are clean. Also, the game has no touch input, so phones cannot play at all. Decide whether phones are in scope; if yes, this is blocking.

3. **[FIXED]** **Wrong fiction in the sunrise ending.** The sunrise loss screen says "YOU WERE STILL ON THE STAIRS." There are no stairs in the game.
   - Repro: cruise without coffee and let the sun come up (about 55 s, ends near 543 m). The panel reads "THE SUN CAME UP FIRST" / "YOU WERE STILL ON THE STAIRS."
   - Suggested fix: a line about the corridor or the roof door.

4. **[FIXED]** **"Each floor is busier" is not true in the layout, and DESIGN disagrees with levels.js.**
   - Counted from `spawnWave(0, 600)`: sleepwalkers per floor are 3, 11, 10, 15, so floor 3 has fewer than floor 2. Spills per floor are 14, 11, 8, 19.
   - DESIGN says spills per 100 m fall on later floors. The FLOORS table in levels.js rises (9 → 10 → 11 → 12). The realised counts also rise on floor 4.
   - Repro: count entities by floor with `spawnWave(0, trackLength())`.
   - Fix: either adjust the waves (the GAUNTLET and COFFEE RUN waves remove random walkers on floor 3) or correct DESIGN.md to match the data.

5. **[FIXED]** **Overlapping score popups.** Mopping two spills in quick succession stacks two "CLEAN x2" popups on the same spot, and they become unreadable.
   - Repro: floor 1, mop two spills within about 0.3 s (seen around 120 m in the recording).
   - Also, the "COFFEE! BOOST" popup is drawn over a sleepwalker's body when the walker is directly ahead of the cart (about 20 s into the recording).
   - Suggested fix: offset popups by index, or stack them vertically.

6. **[FIXED]** **Win screen says "TRY AGAIN".** The win panel shows "PRESS ENTER TO TRY AGAIN" after a roof win. "PLAY AGAIN" or "NEW SHIFT" reads better.

7. **[FIXED]** **Mopping shows no points.** Popups say "CLEAN" or "CLEAN xN" but not the points gained. Spill value rises from 50 to 125 per floor, and the player cannot see it.

8. **[FIXED]** **Missing basics.** There is no pause, and no way to restart mid-run other than losing. Mute (M) is not in the controls panel and has no on-screen indicator. Low priority, but the player can't tell whether sound is off.

9. **[DECISION: NOT CHANGED]** **Replay value.** The layout is seeded and identical every run, so the route is memorised after one run. Floor 1 has only 3 sleepwalkers in 150 m, so there is almost nothing to dodge on the first floor. This may be intended; flag it for the director.

## Checked and fine

- Title screen renders cleanly at 960×540 (the 800×450 check was gameplay, which is also clean).
- Start, steering with arrows and A/D, sprint, mopping, coffee pickup and boost, and the floor-change banners all work.
- Energy-loss ending ("ENERGY SPENT") triggers after collisions drain energy to 0.
- Sunrise loss triggers at 542.9 m when the cart cruises and avoids coffee. The clock reached 0 and the "THE SUN CAME UP FIRST" screen appeared.
- Roof win works: "SUNRISE HOLDS", dawn bonus +240 at about 24 s left in the pilot run, floor 4 of 4.
- Restart with Enter after the end screen resets score, floor, cleaned count and energy. The playtest presses Enter 1 s after the end screen, so the 0.8 s lockout in the code is not tested separately.
- No page errors or console errors in the playtest or in my browser checks. The 404 seen on page load is the favicon request, not a game problem.
- Frame rate about 57–59 fps in headless Chromium.
- Offline check (read-only, against `levels.js`): a bump-free path exists through the whole 600 m layout at 16 m/s, 12 m/s and 10 m/s. The layout is fair; the bumps in my runs came from the pilot's steering.

## What the playtest covers, and what it does not

- Covers: title, start, steering, mopping (score and cleaned counts after 120 m), a pilot run to the roof (game time 35.5 s, floor 4, coffee taken), restart, and an energy-loss run (7 deliberate collisions, ending at 230 m). Also four extra screenshots: floors 1, 3 and 4, and the win screen.
- Not in the playtest (budget): the sunrise loss, which takes 55 s. I checked it by hand (item 1 and the sunrise note above). Not checked: phone layout, sound (not audible here), and mute.
- No steps were weakened. A failing step would stay in the file.

## Fix log (Astrid, lead engineer)

Final check: `studio-test games/night-shift` → PASS (playtest.json unchanged). Playtest reaches `won` and `lost`/`energy`.

1. Balance: cups moved off the centre line to |x| 0.4–0.5 (seven cups, none in reach of the middle lane), coffee boost 1.3× for 3 s, sunrise 55 → 50 s, cruise drain 1.4/s, push drain 2.8/s, coffee refill 26 → 18, spill refill 2 → 0.5 (`levels.js`, `DESIGN.md`).
2. HUD layout: `drawHud` rewritten so side panels take at most half the width and the status row sits below the panels; text is fitted (checked at 390×844, 800×450, 960×540). Touch zones added in `main.js` (phones are in scope: sides steer, middle pushes, bottom-middle eases off, tap to start).
3. Fiction: sunrise-loss line now reads "YOU NEVER REACHED THE ROOF DOOR." (`art.js`).
4. Floors: layout counts now rise floor by floor (sleepwalkers 6, 12, 15, 17; all spawned things 24, 26, 38, 44) by retuning the waves in `levels.js`. `DESIGN.md` now matches the data.
5. Popup overlap: each popup now stacks above the floating texts still on screen (`textSlot` in `art.js`).
6. Win screen: prompt reads "PRESS ENTER FOR A NEW SHIFT" (loss keeps "TRY AGAIN") (`art.js`).
7. Points: mop popups show the points won, e.g. "+150  CHAIN x2" (`art.js`, `senseEvents` passes spill value).
8. Missing basics: P pauses (overlay), R restarts the shift mid-run, M mutes (existing in `audio.js`, now shown as "SOUND OFF (M)" on the HUD via new `isMuted()` export). Leaving the window pauses. All listed on the title screen.
9. Replay value: kept the fixed, authored layout on purpose. The seven waves teach one thing each, and a random layout would break the coffee and gap placements. Director's call: a seeded variant can be added later without changing `spawnWave`.

Other: favicon 404 fixed with an inline icon in `index.html`. The 0.8 s Enter lockout was checked by hand (early Enter ignored, then accepted).

Not verified or open:
- A bump-free path through the new layout was not searched again after the retune.
- A no-input run now ends by energy at about 295 m (six or more bumps), not by the sun. That is still a loss; the sun-only case is arithmetic (500 m cruise plus 7 cups = 563 m).
- Sound still not heard here.
