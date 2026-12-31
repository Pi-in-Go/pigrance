---
name: game-kit
description: Engines, physics, effects and guides for building browser games in this studio. Use before starting a game, choosing between Canvas, Phaser and three.js, or adding physics, particles, blood, bloom, sound or game feel.
---

# Game kit

Games here are static folders: no build step, no network, no CDN. `.lumon/bin/studio-kit add` copies a pinned library into the game's `vendor/` folder.

## Choose an engine

| Game | Use | Command |
| --- | --- | --- |
| One screen, few objects, a drawn look | Canvas 2D | nothing to add |
| 2D with many sprites, tilemaps, cameras, tweens or arcade physics | Phaser 4 | `.lumon/bin/studio-kit add <game folder> phaser` |
| 3D | three.js | `.lumon/bin/studio-kit add <game folder> three` |
| 3D with real collisions, stacking, vehicles or ragdolls | three.js and Rapier | `.lumon/bin/studio-kit add <game folder> three rapier` |
| Blood, goo, sparks, dust, confetti | impacts, in 2D or 3D | `.lumon/bin/studio-kit add <game folder> impacts` |

three.js extras are added by name with everything they import, for example `three/addons/postprocessing/UnrealBloomPass.js`, `three/addons/postprocessing/EffectComposer.js`, `three/addons/loaders/GLTFLoader.js`, `three/addons/utils/BufferGeometryUtils.js`.

The command prints the exact `<script>` or import map to paste. Do not change files in `vendor/`.

## Read the guide before using an engine

Your memory of these libraries is probably of an older version.

- `.lumon/bin/studio-kit guides` lists the guides. The Phaser ones are its authors' own, for the version you get here. Read `phaser4-core` first, then the ones you need, such as `physics-arcade`, `particles`, `tilemaps` or `cameras`.
- `.lumon/bin/studio-kit guide <name>` prints one.

## Physics with Rapier

- `import RAPIER from "@dimforge/rapier3d-compat"; await RAPIER.init();` before anything else.
- Step at a fixed 1/60 s with an accumulator and draw between steps. Never step by the frame time.
- Use primitive colliders, and a kinematic character controller for the player.
- Do not move a dynamic body by setting its mesh position. Copy from the body to the mesh.

## Blood and impacts

`vendor/impacts.js` simulates the drops, leaves stains and stays within a fixed budget. Its first lines show how to use it.

- Use blood only when the pitch or a director asks for it. Otherwise use goo, sparks, dust or confetti for the same punch.
- Send the burst away from the hit, about 12 drops for a graze and 60 for a finisher.
- When a game has blood, add a setting on its title screen that switches it to goo.

## Make hits feel good

Every important event needs four answers in the same frame: something seen, something heard, something the camera does and something the score says.

- Hit stop: freeze the simulation, not the drawing, for 40 to 90 ms.
- Camera: shake by an amount that decays, up to about 1% of the screen. Never leave the camera moved.
- Flash the thing that was hit white for 60 ms, then knock it back.
- Sound: vary pitch by 5 to 10% each time, or repeats become noise.
- Input: accept a jump 100 ms early and 80 ms after leaving a ledge.

## Keep it fast

- Aim for 60 frames a second at 1280 × 720. In three.js use InstancedMesh for repeats, share materials, cap the pixel ratio at 2 and keep to one shadow light.
- Create nothing in the frame loop. Reuse vectors, particles and enemies.

## Make it testable

`window.game` is plain JSON, refreshed every frame, with `state` of "title", "playing", "won" or "lost". `.lumon/bin/studio-test` plays `playtest.json` and then presses random keys. State what must always be true with an `always` step near the start, such as `{"always":"game.score >= 0"}` or `{"always":"game.energy <= 100"}`.
