# Pigrance

Severance, in PiG. A walkable 3D game studio for [PiG Roam](https://github.com/Pi-in-Go/PiG). You and your friends are the directors: you say what you want, and a floor of pigs makes the game.

This repository is a PiG Roam plugin. There is nothing to launch: put it in Roam's `plugins` folder and it is there.

## Install

You need PiG Roam 0.3.0, Node 22 or newer, Google Chrome and FFmpeg.

```bash
git clone git@github.com:Pi-in-Go/pigrance.git ~/.pig-roam/default/plugins/pigrance
```

Then open PiG Roam and press **Pigrance** at the top right. If Roam was open already, let it take the plugin in: press **⌘K**, type `apply`, press Enter, then **Apply changes**.

The studio keeps everything in `~/Pigrance` and fetches its game kit in the background. **Settings → Setup** shows what is ready. It uses the accounts, models and harnesses PiG already has on your computer.

- **Update:** `git -C ~/.pig-roam/default/plugins/pigrance pull`, then **Apply changes** in the same way. Nothing restarts, and workers go on working.
- **Remove:** delete that folder, the `pigrance-…` folders beside it and `~/.local/bin/pigrance-acp`, then **Apply changes**. Your games stay.

## Make a game

Hold **V** and talk, or press **Enter** and type. There is one box for everything, and no commands to learn:

| Say something like                                           | What happens                                               |
| ------------------------------------------------------------ | ---------------------------------------------------------- |
| "A pig on a skateboard runs from a giant donut"              | The game gets a name, a room and a team made up for it     |
| "Give the donut a creepy face", "it's too easy"              | The right people do it, now or as soon as it is their turn |
| "Pearl, how high are your ramps?"                            | You walk to Pearl, and she answers aloud                   |
| "Hire somebody for weather", "fire the sound guy"            | Somebody comes or goes                                     |
| "Put Pearl on Codex", "everyone use Sonnet"                  | They work on another agent or model from then on           |
| "Give them Blender"                                          | The tools page opens, and the owner decides                |
| "Play it", "show me the last playtest", "stop", "keep going" | That                                                       |

A floor manager listens: one short call to a small model of the same account. It picks from a fixed list of orders, and the studio checks each one before it does it.

Every team has a lead engineer and a QA tester. The floor manager invents two to five more for each game, such as a ramp designer or a storyteller.

1. The lead builds a first playable version.
2. The others add their parts at the same time.
3. QA plays it and lists bugs. The lead puts everything together and fixes them.
4. The studio plays it itself: real key presses, judged by the game's own state, then 12 seconds of random keys. A failure goes back to the lead, up to four times. Then it asks you.

Games run in a web browser and lie in `~/Pigrance/games/<name>/`. Older games in that folder are on the shelf under **Games**, and get a team when you want something changed.

A new game takes at least five model runs, and every sentence you say takes a small one. They count against the account you picked. Work already started goes on without a window; the next step needs the owner's studio open.

## Voice

Voice runs on the owner's computer, with `pi-speech` from Mario Zechner's [pi-roam-voice](https://github.com/badlogic/pi-roam-voice) (MIT). It hears with Parakeet and speaks with Supertonic. The recording never leaves that computer; the words go to the model like typed ones. **Settings → Voice** downloads it once, 1.2 GB. The voices come with [terms of use](assets/voice-LICENSES.txt).

- Hold **V** while you talk, or tap it and stop talking. It never listens by itself.
- The PiG Roam app can't use the microphone yet. Press **V** there, and it offers to open the studio in Chrome.
- The speaker button beside the box turns the voices off.

## Tools

**Settings → Tools** has one search. First come a few tools for making games, each checked by hand: Blender, Godot, Unity, Unreal Engine and Roblox Studio. It says when the program itself is missing. Aseprite is not on it, because its best known server can't be installed safely by name. three.js, Phaser and Rapier need nothing: they come with the game kit.

Then come results from the official MCP registry. Anybody can publish there and nobody checks it for you, and a server can do what you can do on your computer. The best known servers are often not on it, which is why the checked list exists. You can also connect any MCP server by its command or address.

The studio builds and tests browser games. Workers can use the Godot, Unity, Unreal and Roblox tools when you talk to them at their desk, but the team, the playtest and **Play** do not work for such projects.

Tools are PiG's own, in `~/.pig/agent/mcp.json`, so `pig` in a terminal has them too. Everybody in the studio gets them, other agents included.

## Work together

Open **Settings → Friends**. First choose the models your friends may use: until you do, they can use none. Then pick your network, press **Start sharing** and **Invite a friend**. Each link lets one person in, once, within a week. They only need a browser.

The first time, their browser says that the connection is not private. It is encrypted, but with a certificate your computer made itself. They press **Advanced**, then **Proceed**. Browsers allow a microphone only on such a connection.

Friends see each other walk around, and do what you do: talk to the studio, make, play and change games, hire, fire and stop people. Accounts, tools and settings stay with the owner.

- **Invite only people you trust.** The workers run on the owner's computer, with the owner's files and accounts, whoever asks them.
- **Use a network you trust.** For friends elsewhere use a private network such as Tailscale and pick its address. Never open the port to the internet.
- The owner's studio must be open in the app or a browser. It does the work that friends ask for.
- To take somebody out, open the project's **Share…** menu in PiG Roam.

### Models and keys

Every provider PiG knows works here, and so does any server that speaks the OpenAI, Anthropic, Google or Mistral API. The owner adds them under **Settings → AI accounts**: sign in with an account, type an API key, or add another server such as Ollama. An account you sign in to there is PiG's own, so `pig` in a terminal has it too.

- **Limit what friends use:** press your badge and pick a person, or **Everyone else**, under **AI models and agents they may use**. Allow whole providers, single models or single agents.
- **Let somebody pay with their own key:** add their key under **Settings → AI accounts** as another server with their name, then allow them only that one. The owner has to enter the key, and it is stored on the owner's computer.
- **One sign-in per provider:** two people cannot both sign in to Copilot or ChatGPT in one studio. Use API keys for that.
- **These limits are for people you trust.** The studio enforces them, but PiG Roam's own chat page does not: a friend can still write there to a worker that runs on another key. Workers can also read the keys PiG holds. For a hard limit, set a spending cap at the provider, or have each person run their own studio.

## Who can work here

The studio looks for workers each time a floor opens, and when you press **Look again** under **Settings → Workers**. Nothing is chosen in the code. Three kinds can sit at a desk:

| Kind             | Where they come from                                                                                                                                                         | Whose model                                                                                    |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| **PiG**          | Every PiG harness installed on the computer, and the studio's own worker: PiG with the studio's instructions                                                                 | The one you pick in the studio                                                                 |
| **Other agents** | The vendors' own programs that are installed: Claude Code, Codex, Copilot, OpenCode, Oh My Pi, Pi, Hermes, Gemini, Goose, Cursor, Qwen, Kimi, Auggie, Cline and Mistral Vibe | Your account in that program. It uses the model you picked if it has it, and its own otherwise |
| **Piglets**      | Files in `.pig/piglets` of a project PiG trusts, `~/.pig/piglets`, `/etc/pig/piglets` and any folder you add                                                                 | The one you pick in the studio                                                                 |

Each is tried once. One that can't start or is not signed in stays out, and the settings say why. One without file tools can talk but not join a game team.

**Add your own** under **Settings → Workers**, while the studio runs:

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
- **Friends can't use them until you allow it**, under **AI models and agents they may use**.
- **Claude Code, Codex and Pi** need a small adapter, which the studio fetches from npm at a pinned version the first time.
- They keep one session per desk, so they remember the conversation. A stop ends the work at once.

People wear a bowler hat. Every worker is a pig in the color of its harness: other agents have an orange antenna, piglets a beanie, and PiG harnesses a hat of their own. Suit and glasses tell two workers on one harness apart.

## Keys

| Key                 | Does                                                                                                             |
| ------------------- | ---------------------------------------------------------------------------------------------------------------- |
| **V**, **Enter**    | Talk, type                                                                                                       |
| **WASD**, mouse     | Walk and look. **Q/F** turn, **Shift** runs, **Esc** frees the mouse                                             |
| **E**               | Look at a desk: who they are, what they made, and what was said                                                  |
| **N**, **P**, **O** | New game, all games, this game's team                                                                            |
| **H**               | Hire somebody                                                                                                    |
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
| `tools.json`     | The checked tools for making games                                             |
| `commands/`      | Setup, playtests, voice, tools, sharing, the ACP bridge and the kit's packages |
| `kit/`           | The game kit's guide and effects, and the floor manager's instructions         |
| `assets/`        | three.js and licenses                                                          |

In the studio folder, `games/` holds the games and `.lumon/` the rooms, productions, reports and recordings, which Git ignores. What belongs to the computer is in `~/.local/state/pigrance/`. PiG Roam takes one harness from each plugin folder, so the studio makes a small `pigrance-…` folder beside its own for every piglet and other agent that works, and removes it again.

The plugin's folder is this repository, so work on it there and press **Apply changes** to see a change.

## License

MIT, see [`LICENSE`](LICENSE). The pig heads come from PiG's Legacy game (MIT) and three.js is MIT. The voice models are downloaded separately and have terms of their own. Those licenses and terms are in `assets/`.
