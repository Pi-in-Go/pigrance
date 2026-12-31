# Pigrance

Severance, in PiG. A walkable 3D game studio for [PiG Roam](https://github.com/Pi-in-Go/PiG) where you, your friends and a floor of PiG agents make games together.

This repository is a PiG Roam plugin. There is nothing to launch: put it in Roam's `plugins` folder and it is there.

## Install

You need PiG Roam 0.3.0, Node 22 or newer, Google Chrome and FFmpeg.

```bash
git clone git@github.com:Pi-in-Go/pigrance.git ~/.pig-roam/default/plugins/pigrance
```

Then open PiG Roam and press **Pigrance** at the top right. If Roam was open already, let it take the plugin in: press **⌘K**, type `apply`, press Enter, then **Apply changes**.

The first time it asks where your games live, and fetches the game kit in the background. **Settings → Tools** shows what is ready. It uses the accounts, models and harnesses PiG already has on your computer.

- **Update:** `git -C ~/.pig-roam/default/plugins/pigrance pull`, then **Apply changes** in the same way. Nothing restarts, and workers go on working.
- **Remove:** delete that folder, the `pigrance-…` folders beside it and `~/.local/bin/pigrance-acp`, then **Apply changes**. Your games stay.

## Make a game

1. Press **N** and describe the game. Five workers with generated names get their own room.
2. The lead engineer builds a complete playable core. The artist, sound designer and level designer then work at the same time. The QA tester plays it and lists bugs, and the lead fixes them.
3. The studio plays the game itself: real key presses, judged by the game's own state, then 12 seconds of random keys. A failure goes back to the lead, up to four times. Then it asks you.
4. Press **O** for the stage, the team, the playtest recording, **Play**, **Stop everyone** and **Resume**. When a game is ready, **Request a change** and the team builds and tests that too.

A game takes at least six model runs, and they count against the model you picked. Work already started goes on without a window; the next step needs the owner's studio open.

Games are plain web folders in `games/<name>/` of the project folder.

## Work together

Open **Settings → Sharing**. First choose the models coworkers may use: until you do, they can use none. Then pick your network, press **Start sharing** and **Invite a coworker**. Each link lets one person in, once, within a week. They only need a browser. **Stop sharing** takes the studio off the network again.

Coworkers see each other walk around, and do what you do: greenlight, play and change games, hire, talk to workers and stop them. Some things stay with the owner: files and commits, terminals, models and settings.

- **Invite only people you trust.** The workers run on the owner's computer, with the owner's files and PiG accounts, whoever asks them.
- **Use a network you trust.** The connection is not encrypted. For friends elsewhere use a private network such as Tailscale and pick its address. Never open the port to the internet.
- The owner's studio must be open in the app or a browser. It does the work that coworkers ask for.
- To take somebody out, open the project's **Share…** menu in PiG Roam.

### Models and keys

Every provider PiG knows works here, and so does any server that speaks the OpenAI, Anthropic, Google or Mistral API. The owner adds them under **Settings → Models**: sign in with an account, type an API key, or add another server such as Ollama. An account you sign in to there is PiG's own, so `pig` in a terminal has it too.

- **Limit what coworkers use:** press your badge and pick a person, or **Everyone else**, under **Models and agents they may use**. Allow whole providers, single models or single agents.
- **Let somebody pay with their own key:** add their key under **Settings → Models** as another server with their name, then allow them only that one. The owner has to enter the key, and it is stored on the owner's computer.
- **One sign-in per provider:** two people cannot both sign in to Copilot or ChatGPT in one studio. Use API keys for that.
- **These limits are for people you trust.** The studio enforces them, but PiG Roam's own chat page does not: a coworker can still write there to a worker that runs on another key. Workers can also read the keys PiG holds. For a hard limit, set a spending cap at the provider, or have each person run their own studio.

## Who can work here

The studio looks for workers each time a floor opens, and when you press **Look again** under **Settings → Harnesses**. Nothing is chosen in the code. Three kinds can sit at a desk:

| Kind             | Where they come from                                                                                                                                                         | Whose model                                                                                    |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| **PiG**          | Every PiG harness installed on the computer, and the studio's own worker: PiG with the studio's instructions                                                                 | The one you pick in the studio                                                                 |
| **Other agents** | The vendors' own programs that are installed: Claude Code, Codex, Copilot, OpenCode, Oh My Pi, Pi, Hermes, Gemini, Goose, Cursor, Qwen, Kimi, Auggie, Cline and Mistral Vibe | Your account in that program. It uses the model you picked if it has it, and its own otherwise |
| **Piglets**      | Files in `.pig/piglets` of a project PiG trusts, `~/.pig/piglets`, `/etc/pig/piglets` and any folder you add                                                                 | The one you pick in the studio                                                                 |

Each is tried once. One that can't start or is not signed in stays out, and the settings say why. One without file tools can talk but not join a game team.

**Add your own** under **Settings → Harnesses**, while the studio runs:

- **A piglet:** give a file, `npm:name` or `git:address`, or add a whole folder of them.
- **An agent:** give a name and the command that starts its [Agent Client Protocol](https://agentclientprotocol.com) server, such as `goose acp`.

A piglet you add goes to `~/.pig/piglets`, as with `pig piglet add`. Folders and agents are kept in `~/.config/pigrance/harnesses.json`, which you can also edit:

```json
{
  "piglets": ["~/my-piglets"],
  "agents": [{ "id": "goose", "name": "Goose", "command": ["goose", "acp"], "env": {} }],
  "looks": {
    "pig-acp-goose": {
      "coat": "Cream",
      "style": "Antenna",
      "nature": "wild and helpful"
    }
  }
}
```

An entry with the id of one that comes with the studio replaces it. Those are in [`harnesses.json`](harnesses.json).

Good to know about other agents:

- **They act without asking**, as PiG does here. What their own settings forbid stays forbidden.
- **Coworkers can't use them until you allow it**, under **Models and agents they may use**.
- **Claude Code, Codex and Pi** need a small adapter, which the studio fetches from npm at a pinned version the first time.
- They keep one session per desk, so they remember the conversation. A stop ends the work at once.

People wear a bowler hat. Every worker is a pig in the color of its harness: other agents have an orange antenna, piglets a beanie, and PiG harnesses a hat of their own. Suit and glasses tell two workers on one harness apart.

## Keys

| Key                 | Does                                                                                                             |
| ------------------- | ---------------------------------------------------------------------------------------------------------------- |
| **WASD**, mouse     | Walk and look. **Q/F** turn, **Shift** runs, **Esc** frees the mouse                                             |
| **E**               | Open a desk: chat, tools, approvals, review                                                                      |
| **N**, **O**        | New game, this game's production                                                                                 |
| **H**, **M**        | Hire a worker, call a meeting                                                                                    |
| **R**, **P**        | Rooms, projects and playtests                                                                                    |
| **B**, **G**, **1** | Foam bat, dart gun, fists. Click to hit; fists need you close. A hit stops a worker's run and makes them explain |

## The game kit

The kit gives workers Phaser 4, three.js, Rapier physics and effects such as blood, goo and sparks, at pinned versions and without a network, with the Phaser team's own guides. The studio puts its commands in the project's `.lumon/bin/`. Run `.lumon/bin/studio-kit` for the guide.

`.lumon/bin/studio-test games/<name>` plays a game through its `playtest.json`:

```json
[
  { "always": "game.energy <= 100" },
  { "press": "Enter" },
  { "until": "game.state === 'playing'" },
  { "hold": ["ArrowRight"], "ms": 400 },
  { "expect": "game.score > 0" },
  {
    "pilot": "game.player.x < game.target.x ? ['ArrowRight'] : ['ArrowLeft']",
    "until": "game.state === 'won'",
    "ms": 30000
  }
]
```

An `always` rule must hold through the whole test and the random keys after it. A failure prints a `STUDIO_SEED` that repeats the same keys.

## Folders

| Path             | Holds                                                                          |
| ---------------- | ------------------------------------------------------------------------------ |
| `web.ts`, `src/` | The 3D studio                                                                  |
| `harness.json`   | The studio's own worker: PiG with the studio's instructions                    |
| `harnesses.json` | The agents the studio knows by name, and the looks                             |
| `commands/`      | Setup, playtests, sign-in, sharing, the ACP bridge and the game kit's packages |
| `kit/`           | The game kit's guide and effects                                               |
| `assets/`        | three.js and licenses                                                          |

In the project folder, `games/` holds the games and `.lumon/` the rooms, productions, reports and recordings, which Git ignores. What belongs to the computer is in `~/.local/state/pigrance/`. PiG Roam takes one harness from each plugin folder, so the studio makes a small `pigrance-…` folder beside its own for every piglet and other agent that works, and removes it again.

The plugin's folder is this repository, so work on it there and press **Apply changes** to see a change.

The pig heads come from PiG's Legacy game (MIT) and three.js is MIT; see `assets/`.
