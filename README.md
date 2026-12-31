# Pigrance

Severance, in PiG. A walkable 3D game studio inside [PiG Roam](https://github.com/Pi-in-Go/PiG) where you, your friends and a floor of PiG agents make games together.

## Start

You need PiG, PiG Roam 0.3.0, Node 22 or newer, Google Chrome and FFmpeg.

```bash
./scripts/launch-roam.sh
```

It keeps its chats, sign-ins and settings in `.roam-isolated/`, apart from any other PiG Roam you use. Press **Floor B2 3D**, then **Settings** at the top to connect a model.

## Make a game

1. Press **N** and describe the game. Five workers with generated names get their own room.
2. The lead engineer builds a complete playable core. The artist, sound designer and level designer then work at the same time. The QA tester plays it and lists bugs, and the lead fixes them.
3. The studio plays the game itself: real key presses, judged by the game's own state, then 12 seconds of random keys. A failure goes back to the lead, up to four times. Then it asks you.
4. Press **O** for the stage, the team, the playtest recording, **Play**, **Stop everyone** and **Resume**. When a game is ready, **Request a change** and the team builds and tests that too.

A game takes at least six model runs, and they count against the model you picked. Work already started goes on without a window; the next step needs the owner's studio open.

Games are plain web folders in `games/<name>/`.

## Work together

Open **Settings → Sharing**, pick your network and press **Start sharing**, then **Invite a coworker**. Each link lets one person in, once, within a week. They only need a browser. **Stop sharing** takes the studio off the network again.

To share without the PiG Roam app, run `./scripts/launch-roam.sh --share`. It opens your own window in the browser, and Ctrl-C in that terminal ends the studio for everyone.

Coworkers see each other walk around, and do what you do: greenlight, play and change games, hire, talk to workers and stop them. Some things stay with the owner: files and commits, terminals, models and settings.

- **Invite only people you trust.** The workers run on the owner's computer, with the owner's files and model account, whoever asks them.
- **Use a network you trust.** The connection is not encrypted. For friends elsewhere use a private network such as Tailscale and pick its address. Never open the port to the internet.
- The owner's studio must be open in the app or a browser. It does the work that coworkers ask for.
- To take somebody out, open the project's **Share…** menu in PiG Roam.

### Models and keys

Every provider PiG knows works here, and so does any server that speaks the OpenAI, Anthropic, Google or Mistral API. The owner adds them under **Settings → Models**: sign in with an account, type an API key, add another server such as Ollama, or use the accounts PiG already has on this computer.

- **Limit what coworkers use:** press your badge and pick a person, or **Everyone else**, under **Models they may use**. Allow whole providers or single models. With no limit they can use all of them.
- **Let somebody pay with their own key:** add their key under **Settings → Models** as another server with their name, then allow them only that one. The owner has to enter the key, and it is stored on the owner's computer.
- **One sign-in per provider:** two people cannot both sign in to Copilot or ChatGPT in one studio. Use API keys for that.
- **These limits are for people you trust.** The studio enforces them, but PiG Roam's own chat page does not: a coworker can still write there to a worker that runs on another key. Workers can also read the keys the studio holds. For a hard limit, set a spending cap at the provider, or have each person run their own studio.

## Who is who

People wear a bowler hat. Every worker is the pig of the harness it runs on, so a glance tells you what is at a desk:

| Harness | Pig | Temperament |
| --- | --- | --- |
| Pigrance (`pig-lumon`) | green | courteous, loyal, dry |
| PiG Core | pink with patches | warm and practical |
| Codex | graphite, green visor | terse and exact |
| Atelier | magenta, beret | strong taste, high standards |
| Hermes | lilac, winged helmet | quick and talkative |
| OpenCode | honey, blue cap | relaxed, loves to tinker |
| DSH | blue, headset | calm, works through checklists |
| Oh My PiG | copper, blue cap | confident, a trick for everything |

The studio finds every PiG harness installed on the computer, and **Settings → Harnesses** looks again. It asks each one which tools it has: those without file tools, such as DSH, can talk but not join a game team. These are the PiG versions of those tools, not the vendors' own programs. A harness the studio has no look for gets a beanie. Pick harnesses in **New game**, **Hire worker** or a desk's **Character**. Suit and glasses tell two workers on one harness apart. All of them use the studio's sign-in unless they have their own.

## Keys

| Key | Does |
| --- | --- |
| **WASD**, mouse | Walk and look. **Q/F** turn, **Shift** runs, **Esc** frees the mouse |
| **E** | Open a desk: chat, tools, approvals, review |
| **N**, **O** | New game, this game's production |
| **H**, **M** | Hire a worker, call a meeting |
| **R**, **P** | Rooms, projects and playtests |
| **B**, **G**, **1** | Foam bat, dart gun, fists. Click to hit; fists need you close. A hit stops a worker's run and makes them explain |

## The game kit

`studio-kit` gives workers Phaser 4, three.js, Rapier physics and effects such as blood, goo and sparks, at pinned versions and without a network, with the Phaser team's own guides. Try `node scripts/studio-kit.mjs`.

Workers test with `studio-test games/<name>`, which reads `playtest.json`:

```json
[
  { "always": "game.energy <= 100" },
  { "press": "Enter" },
  { "until": "game.state === 'playing'" },
  { "hold": ["ArrowRight"], "ms": 400 },
  { "expect": "game.score > 0" },
  { "pilot": "game.player.x < game.target.x ? ['ArrowRight'] : ['ArrowLeft']", "until": "game.state === 'won'", "ms": 30000 }
]
```

An `always` rule must hold through the whole test and the random keys after it. A failure prints a `STUDIO_SEED` that repeats the same keys.

## Folders

| Path | Holds |
| --- | --- |
| `roam-plugin/` | The 3D studio, a PiG Roam plugin |
| `kit/` | The game kit and its guide |
| `scripts/` | Launcher, setup and the `studio-*` commands |
| `extensions/`, `prompts/`, `lumon-worker.yaml` | The studio's own worker: desk reports, optional Stencil models |
| `games/` | Games |
| `.lumon/` | Rooms, productions, reports and recordings. Not in git |

After changing the plugin, run `./scripts/setup-isolated.sh` and `pig-roam apply --dir .roam-isolated/data/studio`.

The pig heads come from PiG's Legacy game (MIT) and three.js is MIT; see `roam-plugin/assets/`.
