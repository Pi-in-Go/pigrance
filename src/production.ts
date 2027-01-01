import type { PiGRoamShell } from "@pig-roam/app/v1/web";
import { assignment, breed, cast, harnessName, talksOnly, unfit } from "./casting";
import { director, reportFile } from "./people";
import { quote, readFile, run, store, uid } from "./store";

// What a specialist's work is closest to. It decides which advice they get.
export const crafts = ["art", "sound", "levels", "play", "words"] as const;
export type Craft = (typeof crafts)[number];
// A job on a game's team. The floor manager makes them up for each game.
export interface Role {
  role: string;
  does: string;
  craft: Craft;
  // The one file they own. Everybody can then work at the same time.
  file: string;
}
export interface Crew extends Role {
  id: string;
  name: string;
  // Every game has one lead engineer and one tester. The rest are makers.
  part: "lead" | "maker" | "qa";
  harness: string;
}
export const lead: Role = {
  role: "Lead engineer",
  does: "Builds the game and puts everybody's work together",
  craft: "play",
  file: "main.js",
};
export const tester: Role = {
  role: "QA tester",
  does: "Plays the game, hunts bugs and checks that it can be won",
  craft: "play",
  file: "QA.md",
};
type Work = "core" | "content" | "qa" | "fix" | "verify";
export interface Playtest {
  passed: boolean;
  failures: string[];
  screenshotPath?: string;
  recordingPath?: string;
  framesPerSecond?: number;
}
export interface Note {
  by: string;
  text: string;
  // The makers it is for.
  who: string[];
}
export interface Production {
  title: string;
  pitch: string;
  folder: string;
  // What the team thinks with. A worker can have another.
  model: string;
  crew: Crew[];
  // The director who greenlit it or asked for the latest change.
  by?: string;
  stage: Work;
  // Working, waiting for the director, or finished. A ready game can go back to work.
  status: "working" | "paused" | "ready";
  round: number;
  // Crew id to run id, "sending <time>" while the message is on its way, or "done".
  runs: Record<string, string>;
  // The port of the PiG Roam those runs are in. Another one with this project open does not know them.
  at?: string;
  note: string;
  // What the director wants different, and the makers it takes. Empty while the game is built for the first time.
  change: string;
  on: string[];
  // Said while the team works: for now, and for the round after this one.
  notes: Note[];
  next: Note[];
  resumed: boolean;
  // How often this stage went wrong without anybody having to know.
  tries: number;
  retryAt: number;
  test: string;
  tested: number;
  result?: Playtest;
}
const ROUNDS = 4,
  TRIES = 3;
const prefix = "production:";

export function production(roomId: string) {
  // Only this module writes these records.
  return store.get(prefix + roomId) as Production | undefined;
}
export function productions() {
  return store
    .entries()
    .filter(([key, value]) => key.startsWith(prefix) && value)
    .map(([key, value]) => ({ id: key.slice(prefix.length), game: value as Production }));
}

const makers = (p: Production) =>
  p.crew.filter((w) => w.part === "maker" && (!p.change || p.on.includes(w.id)));
// A new game starts with something playable that the makers fill in. A change starts with them, and the lead joins it up.
export function flow(p: Production): Work[] {
  const content: Work[] = makers(p).length ? ["content"] : [];
  return [
    ...(p.change ? [...content, "core" as const] : ["core" as const, ...content]),
    "qa",
    "fix",
    "verify",
  ];
}
function teamAt(p: Production, stage: Work) {
  if (stage === "content") return makers(p);
  const part = { core: "lead", qa: "qa", fix: "lead", verify: "" }[stage];
  return p.crew.filter((w) => w.part === part);
}
export function stageName(p: Production, stage: Work) {
  const names = {
    core: p.change ? "Putting it together" : "First playable version",
    content: p.change ? "Your change" : "The team adds its parts",
    qa: "Playing it to find bugs",
    fix: "Fixing what was found",
    verify: "Final playtest",
  };
  return stage === "core" && p.change && !makers(p).length ? "Your change" : names[stage];
}
export const working = (p: Production) => (p.status === "working" ? teamAt(p, p.stage) : []);

export const harnessOf = (w: Crew) => assignment(w.id)?.harness ?? w.harness;
export const modelOf = (p: Production, w: Crew) => assignment(w.id)?.model ?? p.model;
export function temper(harness: string) {
  const { nature } = breed(harness);
  return nature && ` Your temperament: ${nature}. It colors how you talk, never how carefully you work.`;
}
function report(w: Crew, studio: string) {
  const example = { agentName: w.name, role: w.role, studio, status: "done", summary: "..." };
  return (
    "file your desk report with this shell command, replacing the summary with one or two honest sentences a player would understand " +
    '(no file names, no code), and adding "screenshotPath" and "recordingPath" if you have them:\n' +
    `.lumon/bin/studio-report <<'REPORT'\n${JSON.stringify(example)}\nREPORT\n`
  );
}
const advice: Record<Craft, string> = {
  art: "Make it look like a finished game with one clear style: readable characters and hazards, animated movement, backgrounds with depth, and particles and screen feedback for every important event. Draw everything in code. `.lumon/bin/studio-kit` has guides and effects for the engine this game uses; run `.lumon/bin/studio-kit add` only if DESIGN.md already allows that library. Look at real play in screenshots, and keep improving until you would be proud to show them.",
  sound:
    "Synthesize everything in code with the Web Audio API: music that suits the mood and a distinct effect for every event that is yours. Start audio only after the first key press, never throw when audio is unavailable, and let M mute it.",
  levels:
    "Write real content, as much as the pitch and DESIGN.md ask for, or at least five steps if they give no number. Each adds something new, with a fair start and a hard finish. Reason through every one to be sure it can be won, and keep a full playthrough between two and six minutes.",
  play: "Make it feel great to play: clear warning before every danger, quick response to every key, and fair but rising difficulty. Every number that matters must be tuned by thinking through a real fight or run, and nothing may trap the player.",
  words:
    "Write short, funny or moving lines that fit the mood and the players, who may be children. Show them at the right moment without stopping the game for long, and keep every text readable at a glance.",
};
// Tools the owner added, such as Blender. A game still has to run alone in a browser.
function outside(w: Crew) {
  const tools = store.get("tools");
  if (!Array.isArray(tools) || !tools.length) return "";
  const models =
    w.craft === "art" && tools.includes("blender")
      ? " With Blender, export models as .glb into the game folder and load them with the three.js GLTFLoader, if the game uses three.js. If Blender does not answer, draw in code instead."
      : "";
  return `You may have these tools through MCP: ${tools.join(", ")}. Use one only when it helps your part.${models} `;
}
function brief(p: Production, w: Crew) {
  const boss = p.by || director();
  const qa = p.crew.find((c) => c.part === "qa")?.name ?? "the tester";
  const head = p.crew.find((c) => c.part === "lead")?.name ?? "the lead engineer";
  const module = (m: Crew) => `${m.file} (${m.name}, ${m.role}: ${m.does})`;
  // What the makers need from the others stands in their reports.
  const asks = makers(p).length
    ? `Read what they ask of you in their desk reports, and do it: ${makers(p)
        .map((m) => reportFile(m.name))
        .join(", ")}. `
    : "";
  const notes = p.notes.map((n) => `- ${n.by}: ${n.text}`).join("\n");
  const intro =
    `You are ${w.name}, ${w.role} on "${p.title}". Your part: ${w.does}. ${boss} is the studio director. ` +
    `The game lives in ${p.folder}/. Work only inside that folder.${temper(harnessOf(w))}\n\nThe pitch: ${p.pitch}\n\n` +
    (notes ? `Said by the directors since. Follow all of it that touches your part:\n${notes}\n\n` : "");
  const close =
    `\n\nWhen you are done, ${report(w, p.title)} ` +
    `Attach the screenshotPath and recordingPath that .lumon/bin/studio-test printed, if you ran it. Do not leave a question open: make a sensible choice and say what you chose.`;
  const tool =
    `\`.lumon/bin/studio-test ${p.folder}\` plays the game with real keys through ${p.folder}/playtest.json and prints failures, a screenshot and a recording. ` +
    "Look at the screenshot with the read tool. ";
  const steps =
    `playtest.json is an array of steps: {"press":"Enter"}, {"hold":["ArrowRight","Space"],"ms":400}, {"click":[480,270]}, {"wait":300}, {"shot":true}, ` +
    `{"until":"game.state==='playing'","ms":3000}, {"expect":"game.score > 0"}, {"always":"game.score >= 0"}, and an autopilot {"pilot":"game.player.x < game.target.x ? ['ArrowRight'] : ['ArrowLeft']","until":"game.state==='won'","ms":30000} ` +
    "whose expression returns the keys to hold right now. An always step is a rule that must hold from then on. After the last step the tool presses random keys for 12 seconds and checks those rules, that every number is finite and that game.state is valid. A failure prints a STUDIO_SEED that repeats the same keys. Expressions read a copy of window.game and cannot change it. ";
  const wish = `${boss} played the current build and wants this changed:\n\n${p.change}\n\n`;
  if (p.stage === "core" && p.change)
    return (
      intro +
      wish +
      (makers(p).length
        ? `These people did their part of it just now: ${makers(p).map(module).join("; ")}. Read their files, connect them and do the rest. ${asks}`
        : "") +
      `Make the change complete, in whichever files it touches, and update DESIGN.md. Keep window.game accurate. ${tool}` +
      `If the change makes a step in playtest.json wrong, leave that to ${qa}, who tests after you.` +
      close
    );
  if (p.stage === "core") {
    const files = makers(p);
    return (
      intro +
      "Build the complete playable core of this game, not a demo:\n" +
      "- A static browser game: index.html plus ES modules. No build step, no network, no CDN. Load every file by a relative path. Run `.lumon/bin/studio-kit` first: it helps you choose between Canvas 2D, Phaser and three.js, adds physics and effects such as blood, and has current guides for each.\n" +
      "- A title screen that explains the controls, then real play with rising difficulty, a win, a loss, and a restart from both. It fills any window size and starts with Enter.\n" +
      '- Read-only state for tests: window.game must always hold plain JSON data, refreshed every frame, with state set to "title", "playing", "won" or "lost", plus score, level and the positions a player would see.\n' +
      (files.length
        ? `- One module for each specialist, who replaces it right after you while the others replace theirs: ${files.map(module).join("; ")}. Put everything that is their part there, in a simple working version, and reach it only through its exported functions.\n`
        : "") +
      "- DESIGN.md, one page: goal, controls, loop, how to win and lose, difficulty curve, look, sound list, and the exact exports each module must keep.\n\n" +
      `Then write a first playtest.json of at most 25 seconds that starts the game, proves the main mechanic works and reaches "lost", and run it. Do not write a pilot that wins: ${qa} does that later. ${steps}${tool}Fix what fails. Once it passes and the screenshot looks right, finish: the others are waiting for your files.` +
      close
    );
  }
  if (p.stage === "content")
    return (
      intro +
      (p.change ? wish : "") +
      `Read DESIGN.md and main.js first. You own ${p.folder}/${w.file} and nothing else: other people are editing the other files right now, so do not touch them. ` +
      (p.change ? "Do your part of this change there. " : "Keep every export DESIGN.md lists for it. ") +
      `If the file does not exist yet, make it, with a comment at its top that says what it exports and when to call it. ${head} connects it after you. If something has to change elsewhere, say exactly what in your report. ` +
      outside(w) +
      `${advice[w.craft]}\n\n${tool}Leave playtest.json alone.` +
      close
    );
  if (p.stage === "qa")
    return (
      intro +
      `Find out whether this is a good, finished game. You own playtest.json and QA.md; do not edit game code. Read DESIGN.md, then play.${p.change ? ` The latest build adds this change ${boss} asked for: ${p.change}` : ""}\n\n` +
      `${steps}Write a playtest.json that takes at most 80 seconds and covers: the title screen, starting, the main mechanic scoring, one failure ending in "lost", a restart, and play that really wins, using a pilot. Keep the pilot simple. If it still does not win reliably after three tries, or winning takes too long, let it play for a score instead and say so in QA.md. Put three to six always rules first, each something a player would call a bug if it broke: limits, counts that only grow, things that cannot both be true. Never weaken a step to hide a bug: a step that fails because the game is wrong must stay.\n\n` +
      `${tool}Also look at screenshots from several moments for anything ugly, unreadable or broken.\n\n` +
      "Replace QA.md with your own, even if nothing is wrong: a numbered list of bugs and weak spots, most serious first, each with how to reproduce it. If something is fine, do not invent a problem." +
      close
    );
  return (
    intro +
    (p.result && !p.result.passed
      ? `The studio's own playtest failed:\n\n${p.result.failures.join("\n").slice(0, 5000)}\n\n`
      : "") +
    `${qa} finished testing. First make sure that the work of everybody is really used by the game: ${makers(p).map(module).join("; ") || "your own"}. ${asks}Then read QA.md and playtest.json. Fix every real problem, in any file, starting with the most serious, and mark each one fixed in QA.md with one line on what you changed. ` +
    `Then run \`.lumon/bin/studio-test ${p.folder}\` and keep fixing until it passes. Fix the game, not the test. Change a playtest step only if it contradicts DESIGN.md, and say so in QA.md. ${steps}${tool}` +
    close
  );
}

// Starts a worker without following the run here. The run belongs to the saved chat and goes on by itself.
export async function assign(
  shell: PiGRoamShell,
  worker: { id: string; name: string },
  message: { prompt: string; harness?: string; model?: string; cwd?: string },
) {
  const res = await shell.fetchResponse("/api/chat/stream", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...message, durableConversationId: worker.id }),
  });
  if (!res.ok) throw new Error(`${worker.name} could not start: ${(await res.text()).slice(0, 200)}`);
  void res.body?.cancel();
  const run = res.headers.get("X-Pig-Roam-Run-ID");
  if (!run) throw new Error(`${worker.name} did not start.`);
  return run;
}

// Moves each game through its stages. State is saved before every step and each step is claimed,
// so a closed window resumes later and two open windows never send the same message twice.
export class Producer {
  private busy = false;
  constructor(
    private shell: PiGRoamShell,
    private changed: () => void,
    // `aloud` is true for news a director wants to hear.
    private notify: (message: string, aloud?: boolean) => void,
    // False while the game kit is still on its way.
    private ready: () => boolean,
  ) {}
  // False when someone else, such as the director, changed the game since `from`.
  private async save(id: string, next: Production, from?: Production) {
    const saved = await store.claim(prefix + id, next, from);
    this.changed();
    return saved;
  }
  private async edit(id: string, next: (p: Production) => Production) {
    for (let i = 0; i < 5; i++) {
      const p = production(id);
      if (!p || (await this.save(id, next(p), p))) return;
    }
    throw new Error("The production changed at the same moment. Try again.");
  }
  async tick(cwd: string) {
    if (this.busy || !store.ready || store.cwd !== cwd || !this.ready()) return;
    const active = productions().filter(({ game }) => game.status === "working" && Date.now() > game.retryAt);
    if (!active.length) return;
    this.busy = true;
    try {
      const status = await this.runs();
      for (const { id, game } of active) {
        if (store.cwd !== cwd) return;
        if (await this.elsewhere(cwd, game)) continue;
        if (game.stage === "verify") await this.verify(cwd, id, game);
        else await this.work(cwd, id, game, status);
      }
    } finally {
      this.busy = false;
    }
  }
  // Another PiG Roam looks after this game for as long as it is open.
  private async elsewhere(cwd: string, { at }: Production) {
    if (!at || at === location.port) return false;
    const health = `http://127.0.0.1:${Number(at)}/api/health`;
    return (await run(this.shell, cwd, `curl -sf -m 2 ${health}`)).exitCode === 0;
  }
  // Run ids start over when Roam restarts, so a run only counts for the worker it belongs to.
  private async runs() {
    const { runs } = await this.shell.apiFetch<{
      runs: { id: string; conversationId?: string; status: string }[] | null;
    }>("/api/runs");
    return new Map((runs ?? []).map((r) => [`${r.conversationId} ${r.id}`, r.status]));
  }
  // Try again alone a few times before a director has to hear of it.
  private async trouble(id: string, p: Production, worker: Crew, what: string, from: Production) {
    const { [worker.id]: _, ...runs } = p.runs;
    const tries = p.tries + 1;
    if (tries < TRIES)
      await this.save(id, { ...p, runs, tries, retryAt: Date.now() + tries * 8000, resumed: true }, from);
    else
      await this.pause(
        id,
        { ...p, runs },
        `${worker.name} ${what}. Say “keep going” to try again, or look at their desk.`,
        from,
      );
  }
  private async pause(id: string, p: Production, note: string, from: Production) {
    if (await this.save(id, { ...p, status: "paused", note }, from)) this.notify(`${p.title}: ${note}`, true);
  }
  private async work(cwd: string, id: string, p: Production, status: Map<string, string>) {
    let waiting = false,
      saved = p;
    for (const w of teamAt(p, p.stage)) {
      const sent = p.runs[w.id];
      if (sent === "done") continue;
      const abandoned = sent?.startsWith("sending ") && Date.now() - Number(sent.slice(8)) > 60_000;
      if (!sent || abandoned) {
        const harness = harnessOf(w);
        if (unfit(harness) || talksOnly(harness)) {
          if (unfit("pig-lumon")) {
            await this.pause(
              id,
              p,
              "None of the workers can start. Open Settings, Workers, to see why.",
              saved,
            );
            return;
          }
          // The game matters more than who builds it.
          cast(w.id, { harness: "pig-lumon", model: undefined });
          this.notify(`${harnessName(harness)} can't work right now. ${w.name} goes on as Pigrance.`);
        }
        const marked = { ...p, at: location.port, runs: { ...p.runs, [w.id]: `sending ${Date.now()}` } };
        if (!(await this.save(id, marked, saved))) return;
        let sending: string;
        try {
          sending = await this.send(cwd, w, p);
        } catch (e) {
          await this.trouble(id, p, w, `can't start (${e instanceof Error ? e.message : e})`, marked);
          return;
        }
        p = { ...marked, runs: { ...marked.runs, [w.id]: sending } };
        if (!(await this.save(id, p, marked))) return;
        saved = p;
        waiting = true;
        continue;
      }
      if (sent.startsWith("sending ")) {
        waiting = true;
        continue;
      }
      const state = status.get(`${w.id} ${sent}`);
      if (state === "running") waiting = true;
      else if (state === "done") p = { ...p, runs: { ...p.runs, [w.id]: "done" } };
      else {
        // A director's stop pauses the game first, so a run that is missing here ended with Roam.
        await this.trouble(
          id,
          p,
          w,
          state === "failed" ? "keeps hitting an error" : "keeps getting cut off",
          saved,
        );
        return;
      }
    }
    if (waiting) {
      if (p !== saved) await this.save(id, p, saved);
      return;
    }
    const idle = await this.undelivered(cwd, id, p);
    if (idle) return this.trouble(id, p, idle, "finished without handing anything in", saved);
    const stages = flow(p);
    const stage = stages[stages.indexOf(p.stage) + 1];
    const next = { ...p, stage, runs: {}, resumed: false, tries: 0, test: "" };
    if (await this.save(id, next, saved)) await this.mark(cwd, id);
  }
  // Touched when a stage starts, so a file older than it was not made in that stage.
  private marker(id: string) {
    return quote(`.lumon/stages/${id}`);
  }
  private mark(cwd: string, id: string) {
    return run(this.shell, cwd, `mkdir -p .lumon/stages && touch ${this.marker(id)}`);
  }
  // A run can end well with nothing done, for example on a harness without file tools. Look at the files. Somebody
  // who found theirs good as it is has at least filed a report.
  private async undelivered(cwd: string, id: string, p: Production) {
    const team = teamAt(p, p.stage);
    const files =
      p.stage === "core" ? ["index.html", "DESIGN.md"] : p.stage === "fix" ? [] : team.map((w) => w.file);
    if (!files.length) return;
    const checks = files.map((file, i) => {
      const path = quote(`${p.folder}/${file}`);
      // The lead may have left these two files as they were.
      if (p.stage === "core") return `[ -e ${path} ] || echo ${path}`;
      const made = `{ [ ! -e "$m" ] || [ -n "$(find ${path} ${quote(reportFile(team[i].name))} -newer "$m" 2>/dev/null)" ]; }`;
      return `{ [ -e ${path} ] && ${made}; } || echo ${path}`;
    });
    const { output } = await run(this.shell, cwd, [`m=${this.marker(id)}`, ...checks].join("; "));
    const missing = files.find((file) => output.split("\n").includes(`${p.folder}/${file}`));
    return missing && (team.find((w) => w.file === missing) ?? team[0]);
  }
  private send(cwd: string, w: Crew, p: Production) {
    const resumed = p.resumed
      ? "You were interrupted earlier. Look at the files as they are now and finish the job.\n\n"
      : "";
    return assign(this.shell, w, {
      prompt: resumed + brief(p, w),
      harness: harnessOf(w),
      model: modelOf(p, w),
      cwd,
    });
  }
  private async verify(cwd: string, id: string, p: Production) {
    if (!p.test) {
      const test = uid();
      if (!(await this.save(id, { ...p, test, tested: Date.now() }, p))) return;
      const { exitCode, output } = await run(
        this.shell,
        cwd,
        `.lumon/bin/studio-test --background ${test} ${quote(p.folder)}`,
      );
      if (exitCode !== 0) throw new Error(output.slice(-300));
      return;
    }
    let result: Playtest;
    try {
      const { passed, failures, screenshotPath, recordingPath, framesPerSecond }: Playtest = JSON.parse(
        await readFile(this.shell, cwd, `.lumon/playtests/${p.test}.json`),
      );
      result = {
        passed,
        failures: failures.slice(0, 12).map((f) => f.slice(0, 900)),
        screenshotPath,
        recordingPath,
        framesPerSecond,
      };
    } catch {
      if (Date.now() - p.tested < 180_000) return;
      if (p.tries + 1 < TRIES) await this.save(id, { ...p, test: "", tries: p.tries + 1 }, p);
      else
        await this.pause(
          id,
          { ...p, test: "" },
          "The final playtest never finished. Say “keep going” to run it again.",
          p,
        );
      return;
    }
    const next = { ...p, result, runs: {}, test: "", tries: 0 };
    if (result.passed) {
      const done: Production = {
        ...next,
        status: "ready",
        change: "",
        on: [],
        notes: [],
        next: [],
        note: "",
      };
      if (!(await this.save(id, done, p))) return;
      if (!p.next.length) return this.notify(`${p.title} is ready to play!`, true);
      const text = p.next.map((n) => n.text).join("\n\n");
      await this.begin(cwd, id, text, [...new Set(p.next.flatMap((n) => n.who))], p.next.at(-1)!.by);
      this.notify(`${p.title} passed its playtest. Now the team does what you asked for meanwhile.`, true);
    } else if (p.round >= ROUNDS)
      await this.pause(
        id,
        { ...next, stage: "fix", round: 0 },
        `There is still a bug after ${ROUNDS} rounds of fixes. Say “keep going”, or tell them what to drop.`,
        p,
      );
    else await this.save(id, { ...next, stage: "fix", round: p.round + 1 }, p);
  }
  async resume(id: string) {
    const status = await this.runs();
    await this.edit(id, (p) => ({
      ...p,
      runs: Object.fromEntries(
        Object.entries(p.runs).filter(
          ([worker, run]) =>
            run === "done" || ["running", "done"].includes(status.get(`${worker} ${run}`) ?? ""),
        ),
      ),
      status: "working",
      at: location.port,
      note: "",
      resumed: true,
      tries: 0,
      retryAt: 0,
    }));
  }
  hold(id: string, note: string) {
    return this.edit(id, (p) => (p.status === "working" ? { ...p, status: "paused", note } : p));
  }
  private async begin(cwd: string, id: string, change: string, on: string[], by: string) {
    await this.mark(cwd, id);
    await this.edit(id, (p) => {
      const next: Production = {
        ...p,
        by,
        status: "working",
        change,
        on: p.crew.filter((w) => w.part === "maker" && on.includes(w.id)).map((w) => w.id),
        round: 0,
        runs: {},
        note: "",
        resumed: false,
        tries: 0,
        retryAt: 0,
      };
      return { ...next, stage: flow(next)[0] };
    });
  }
  // Whatever a director wants different, whenever they say it. Returns who hears it when, and whose run has to end for it.
  async tell(cwd: string, id: string, text: string, who: string[], by: string) {
    const before = production(id);
    if (!before) throw new Error("That game is gone.");
    const names = (ids: string[]) => before.crew.filter((w) => ids.includes(w.id)).map((w) => w.name);
    const first = before.crew.find((w) => w.part === "lead")!;
    if (before.status === "ready") {
      await this.begin(cwd, id, text, who, by);
      const makers = before.crew.filter((w) => w.part === "maker" && who.includes(w.id)).map((w) => w.id);
      return { when: "now" as const, names: names(makers.length ? makers : [first.id]), stop: [] };
    }
    const note: Note = { by, text, who };
    if (before.status === "paused") {
      await this.edit(id, (p) => ({ ...p, notes: [...p.notes, note] }));
      await this.resume(id);
      return { when: "now" as const, names: names(who.length ? who : [first.id]), stop: [] };
    }
    const aimed = before.crew.filter((w) => who.includes(w.id) || (!who.length && w === first));
    let now: Crew[] = [],
      late: Crew[] = [];
    let stop: string[] = [];
    await this.edit(id, (p) => {
      const ahead = flow(p).slice(flow(p).indexOf(p.stage) + 1);
      const here = teamAt(p, p.stage);
      now = aimed.filter((w) => here.some((h) => h.id === w.id) && p.runs[w.id] !== "done");
      late = aimed.filter(
        (w) => !now.includes(w) && !ahead.some((s) => teamAt(p, s).some((h) => h.id === w.id)),
      );
      stop = now.flatMap((w) => p.runs[w.id] ?? []).filter((r) => !r.startsWith("sending "));
      const runs = Object.fromEntries(Object.entries(p.runs).filter(([w]) => !now.some((n) => n.id === w)));
      return {
        ...p,
        runs,
        resumed: p.resumed || now.length > 0,
        notes: late.length === aimed.length ? p.notes : [...p.notes, note],
        next: late.length ? [...p.next, { ...note, who: late.map((w) => w.id) }] : p.next,
      };
    });
    const when = now.length ? "now" : late.length === aimed.length ? "next" : "later";
    return { when, names: names((now.length ? now : aimed).map((w) => w.id)), stop } as const;
  }
  join(id: string, worker: Crew) {
    return this.edit(id, (p) => ({ ...p, crew: [...p.crew, worker] }));
  }
  part(id: string, worker: string) {
    return this.edit(id, (p) => {
      const { [worker]: _, ...runs } = p.runs;
      return {
        ...p,
        runs,
        crew: p.crew.filter((w) => w.id !== worker),
        on: p.on.filter((w) => w !== worker),
      };
    });
  }
  rename(id: string, title: string) {
    return this.edit(id, (p) => ({ ...p, title }));
  }
  start(
    id: string,
    plan: Pick<Production, "title" | "pitch" | "folder" | "model" | "crew" | "by">,
    // A game that was made before waits for what should change.
    status: "working" | "ready" = "working",
  ) {
    return this.save(id, {
      ...plan,
      stage: status === "ready" ? "verify" : "core",
      status,
      round: 0,
      runs: {},
      note: "",
      change: "",
      on: [],
      notes: [],
      next: [],
      resumed: false,
      tries: 0,
      retryAt: 0,
      test: "",
      tested: 0,
    });
  }
}
