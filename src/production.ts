import type { PiGRoamShell } from "@pig-roam/app/v1/web";
import { assignment, breed, harnessName, talksOnly, unfit } from "./casting";
import { director } from "./people";
import { quote, readFile, run, store, uid } from "./store";

export type Job = "lead" | "art" | "sound" | "levels" | "qa";
export const jobs: Record<Job, string> = {
  lead: "Lead engineer",
  art: "Artist",
  sound: "Sound designer",
  levels: "Level designer",
  qa: "QA tester",
};
export interface Crew {
  id: string;
  name: string;
  job: Job;
  harness: string;
}
type Work = "core" | "content" | "qa" | "fix" | "verify";
export const stages: Record<Work, string> = {
  core: "Playable core",
  content: "Art, sound and levels",
  qa: "QA playthrough",
  fix: "Fixes",
  verify: "Studio playtest",
};
const crewFor: Record<Work, Job[]> = {
  core: ["lead"],
  content: ["art", "sound", "levels"],
  qa: ["qa"],
  fix: ["lead"],
  verify: [],
};
export interface Playtest {
  passed: boolean;
  failures: string[];
  screenshotPath?: string;
  recordingPath?: string;
  framesPerSecond?: number;
}
export interface Production {
  title: string;
  pitch: string;
  folder: string;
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
  change: string;
  resumed: boolean;
  test: string;
  tested: number;
  result?: Playtest;
}
const ROUNDS = 4;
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

export const harnessOf = (w: Crew) => assignment(w.id)?.harness ?? w.harness;
export function temper(harness: string) {
  const { nature } = breed(harness);
  return nature && ` Your temperament: ${nature}. It colors how you talk, never how carefully you work.`;
}
function report(w: Crew, studio: string) {
  const example = { agentName: w.name, role: jobs[w.job], studio, status: "done", summary: "..." };
  return (
    "file your desk report with this shell command, replacing the summary with a short honest one and " +
    'adding "screenshotPath" and "recordingPath" if you have them:\n' +
    `.lumon/bin/studio-report <<'REPORT'\n${JSON.stringify(example)}\nREPORT\n`
  );
}
function brief(p: Production, w: Crew) {
  const by = (job: Job) => p.crew.find((c) => c.job === job)?.name ?? "";
  const boss = p.by || director();
  const intro =
    `You are ${w.name}, ${jobs[w.job]} on "${p.title}". ${boss} is the studio director. ` +
    `The game lives in ${p.folder}/. Work only inside that folder.${temper(w.harness)}\n\nThe pitch: ${p.pitch}\n\n`;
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
  if (p.stage === "core" && p.change)
    return (
      intro +
      `${boss} played the current build and wants this changed:\n\n${p.change}\n\n` +
      `Make the change completely, in whichever files it touches, and update DESIGN.md. Keep window.game accurate. ${tool}` +
      `If the change makes a step in playtest.json wrong, leave that to ${by("qa")}, who tests after you.` +
      close
    );
  if (p.stage === "core")
    return (
      intro +
      "Build the complete playable core of this game, not a demo:\n" +
      "- A static browser game: index.html plus ES modules. No build step, no network, no CDN. Load every file by a relative path. Run `.lumon/bin/studio-kit` first: it helps you choose between Canvas 2D, Phaser and three.js, adds physics and effects such as blood, and has current guides for each.\n" +
      "- A title screen that explains the controls, then real play with rising difficulty, a win, a loss, and a restart from both. It fills any window size and starts with Enter.\n" +
      '- Read-only state for tests: window.game must always hold plain JSON data, refreshed every frame, with state set to "title", "playing", "won" or "lost", plus score, level and the positions a player would see.\n' +
      `- Three modules other people will replace in parallel right after you: art.js (all drawing or models; ${by("art")}), audio.js (all sound; ${by("sound")}) and levels.js (all levels, waves and tuning; ${by("levels")}). Give each a simple working version now. main.js must reach them only through their exported functions.\n` +
      "- DESIGN.md, one page: goal, controls, loop, how to win and lose, difficulty curve, look, sound list, and the exact exports each module must keep.\n\n" +
      `Then write a first playtest.json of at most 25 seconds that starts the game, proves the main mechanic works and reaches "lost", and run it. Do not write a pilot that wins: ${by("qa")} does that later. ${steps}${tool}Fix what fails. Once it passes and the screenshot looks right, finish: three people are waiting for your files.` +
      close
    );
  const module = { art: "art.js", sound: "audio.js", levels: "levels.js" };
  if (p.stage === "content" && w.job !== "lead" && w.job !== "qa") {
    const goal = {
      art: "Make it look like a finished game with one clear style: a designed title screen, readable characters and hazards, animated movement, backgrounds with depth, particles and screen feedback for every important event, and a clean HUD. Draw everything in code. `.lumon/bin/studio-kit` has guides and effects for the engine this game uses; run `.lumon/bin/studio-kit add` only if DESIGN.md already allows that library. Check the title screen and real play in screenshots, and keep improving until you would be proud to show them.",
      sound:
        "Give it full sound with the Web Audio API, all synthesized in code: a looping music track that suits the mood, and a distinct effect for every event in DESIGN.md. Start audio only after the first key press, never throw when audio is unavailable, and let M mute it.",
      levels:
        "Write the real content: the levels or waves the pitch and DESIGN.md ask for, or at least five if they give no number. Each adds something new, with a fair start and a hard finish. Reason through every one to be sure it can be won, and keep a full playthrough between two and six minutes.",
    }[w.job];
    return (
      intro +
      `Read DESIGN.md and main.js first. You own ${p.folder}/${module[w.job]} and nothing else: other people are editing the other files right now, so do not touch them. Keep every export DESIGN.md lists. ${goal}\n\n` +
      `${tool}Leave playtest.json alone.` +
      close
    );
  }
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
    `${by("qa")} finished testing. Read QA.md and playtest.json. Fix every real problem, in any file, starting with the most serious, and mark each one fixed in QA.md with one line on what you changed. ` +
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
    private notify: (message: string) => void,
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
    if (this.busy || !store.ready || store.cwd !== cwd) return;
    const active = productions().filter(({ game }) => game.status === "working");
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
  private async pause(id: string, p: Production, note: string, from: Production) {
    if (await this.save(id, { ...p, status: "paused", note }, from)) this.notify(`${p.title} · ${note}`);
  }
  private async work(cwd: string, id: string, p: Production, status: Map<string, string>) {
    const team = p.crew.filter((w) => crewFor[p.stage].includes(w.job));
    let waiting = false,
      saved = p;
    for (const w of team) {
      const sent = p.runs[w.id];
      if (sent === "done") continue;
      const abandoned = sent?.startsWith("sending ") && Date.now() - Number(sent.slice(8)) > 60_000;
      if (!sent || abandoned) {
        const harness = harnessOf(w);
        if (unfit(harness) || talksOnly(harness)) {
          const note = `${w.name} can't work on ${harnessName(harness)} here. Give them another harness under Character, then resume.`;
          await this.pause(id, p, note, saved);
          return;
        }
        const marked = { ...p, at: location.port, runs: { ...p.runs, [w.id]: `sending ${Date.now()}` } };
        if (!(await this.save(id, marked, saved))) return;
        p = { ...marked, runs: { ...marked.runs, [w.id]: await this.send(cwd, w, p) } };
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
        // Roam forgets a run that was stopped, so a missing one never finished.
        const why = state === "failed" ? "hit an error" : "was stopped";
        await this.pause(id, p, `${w.name} ${why}. Check their desk, then resume.`, saved);
        return;
      }
    }
    if (waiting) {
      if (p !== saved) await this.save(id, p, saved);
      return;
    }
    const idle = await this.undelivered(cwd, id, p);
    if (idle) {
      const { [idle.worker.id]: _, ...runs } = p.runs;
      const note = `${idle.worker.name} finished without ${idle.file}. Check their desk, then resume to try again.`;
      await this.pause(id, { ...p, runs }, note, saved);
      return;
    }
    const after: Record<Work, Work> = {
      core: p.change ? "qa" : "content",
      content: "qa",
      qa: "fix",
      fix: "verify",
      verify: "verify",
    };
    if (await this.save(id, { ...p, stage: after[p.stage], runs: {}, resumed: false, test: "" }, saved))
      await run(this.shell, cwd, `mkdir -p .lumon/stages && touch ${this.marker(id)}`);
  }
  // Touched when a stage starts, so a file older than it was not made in that stage.
  private marker(id: string) {
    return quote(`.lumon/stages/${id}`);
  }
  // A run can end well with nothing done, for example on a harness without file tools. Look at the files.
  private async undelivered(cwd: string, id: string, p: Production) {
    const due: Partial<Record<Work, [Job, string][]>> = {
      core: [
        ["lead", "index.html"],
        ["lead", "DESIGN.md"],
      ],
      content: [
        ["art", "art.js"],
        ["sound", "audio.js"],
        ["levels", "levels.js"],
      ],
      qa: [["qa", "QA.md"]],
    };
    const files = due[p.stage];
    if (!files) return;
    // The lead's change may leave these two files as they are.
    const fresh = p.stage === "core" ? "" : `|| { [ -e "$m" ] && [ -z "$(find "$f" -newer "$m")" ]; }`;
    const { output } = await run(
      this.shell,
      cwd,
      `m=${this.marker(id)}; for f in ${files.map(([, file]) => quote(`${p.folder}/${file}`)).join(" ")}; do ` +
        `if [ ! -e "$f" ] ${fresh}; then echo "$f"; fi; done`,
    );
    const missing = output.trim().split("\n")[0];
    const at = files.find(([, file]) => missing === `${p.folder}/${file}`);
    const worker = p.crew.find((w) => w.job === at?.[0]);
    return at && worker && { worker, file: at[1] };
  }
  private send(cwd: string, w: Crew, p: Production) {
    const resumed = p.resumed
      ? "You were interrupted earlier. Look at the files as they are now and finish the job.\n\n"
      : "";
    // Somebody may have given this worker another harness since.
    const harness = harnessOf(w);
    const prompt = resumed + brief(p, { ...w, harness });
    return assign(this.shell, w, { prompt, harness, model: p.model, cwd });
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
      if (Date.now() - p.tested > 180_000)
        await this.pause(
          id,
          { ...p, test: "" },
          "The studio playtest never finished. Resume to run it again.",
          p,
        );
      return;
    }
    const next = { ...p, result, runs: {}, test: "" };
    if (result.passed) {
      if (await this.save(id, { ...next, status: "ready", change: "", note: "" }, p))
        this.notify(`${p.title} is ready to play`);
    } else if (p.round >= ROUNDS)
      await this.pause(
        id,
        { ...next, stage: "fix", round: 0 },
        `Still failing after ${ROUNDS} rounds of fixes.`,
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
    }));
  }
  hold(id: string, by: string) {
    return this.edit(id, (p) =>
      p.status === "working" ? { ...p, status: "paused", note: `Paused by ${by}.` } : p,
    );
  }
  change(id: string, text: string, by: string) {
    return this.edit(id, (p) => ({
      ...p,
      by,
      status: "working",
      stage: "core",
      change: text,
      round: 0,
      runs: {},
      note: "",
      resumed: false,
    }));
  }
  start(id: string, plan: Pick<Production, "title" | "pitch" | "folder" | "model" | "crew" | "by">) {
    return this.save(id, {
      ...plan,
      stage: "core",
      status: "working",
      round: 0,
      runs: {},
      note: "",
      change: "",
      resumed: false,
      test: "",
      tested: 0,
    });
  }
}
