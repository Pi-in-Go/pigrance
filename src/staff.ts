import type { PiGRoamShell } from "@pig-roam/app/v1/web";
import { ownAccount } from "./casting";
import { reportFile } from "./people";
import type { Craft, Role } from "./production";
import { quote, readFile, run, store, uid } from "./store";

// What makes the studio better at its work over time: lessons that everybody in a field is told, a record of whose work
// needed fixing, and trials before somebody is hired. A name and a temperament change nothing about how well somebody
// works. What they run on and what they are told does.
export type Field = Craft | "lead" | "qa";
export interface Lesson {
  text: string;
  field: Field | "all";
  // Only for this game, or "".
  game: string;
  from: string;
  // A director's own words come first and are never pushed out.
  rule: boolean;
  // Unfinished work, until somebody in that field has done a job on that game after it.
  open?: boolean;
  at: number;
}
const LESSON = "lesson:",
  MARK = "mark:",
  TRIAL = "interview:",
  EXIT = "exit:";
const records = <T>(prefix: string) =>
  store
    .entries()
    .filter(([key, value]) => key.startsWith(prefix) && value)
    .map(([key, value]) => ({ id: key.slice(prefix.length), value: value as T }));
export const lessons = () =>
  records<Lesson>(LESSON).sort(
    (a, b) => Number(b.value.rule) - Number(a.value.rule) || b.value.at - a.value.at,
  );
const same = (a: string, b: string) => {
  const words = (s: string) => new Set(s.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu));
  const [x, y] = [words(a), words(b)];
  return x.size > 0 && [...x].filter((w) => y.has(w)).length / Math.min(x.size, y.size) > 0.75;
};
export function learn(lesson: Omit<Lesson, "at">) {
  const there = lessons().filter(({ value: l }) => l.field === lesson.field && l.game === lesson.game);
  // A rule said again in other words replaces the old one. A worker's lesson never replaces a rule.
  const again = there.find(({ value: l }) => same(l.text, lesson.text));
  if (again?.value.rule && !lesson.rule) return;
  if (again) store.set(LESSON + again.id, undefined);
  store.set(LESSON + uid(), { ...lesson, at: Date.now() });
  // A long list is a list nobody follows.
  for (const old of there.filter(({ value: l }) => !l.rule).slice(7)) store.set(LESSON + old.id, undefined);
}
export function settle(field: Field, game: string, since: number) {
  for (const { id, value: l } of lessons())
    if (l.open && l.field === field && l.game === game && l.at < since) forget(id);
}
export const forget = (id: string) => store.set(LESSON + id, undefined);
export function handbook(field: Field, game: string) {
  const mine = lessons().filter(
    ({ value: l }) => (l.field === field || l.field === "all") && (!l.game || l.game === game),
  );
  const rules = mine.filter(({ value: l }) => l.rule).slice(0, 12),
    learned = mine.filter(({ value: l }) => !l.rule).slice(0, 8);
  const list = (some: typeof mine) => some.map(({ value: l }) => `- ${l.text}`).join("\n");
  return (
    (rules.length ? `Rules of this studio, from its directors. They always count:\n${list(rules)}\n\n` : "") +
    (learned.length
      ? `What people here learned the hard way. Use what fits, and check it if it looks out of date:\n${list(learned)}\n\n`
      : "")
  );
}

// What became of somebody's work, by what they run on. Counted by the studio, never told by the workers.
export interface Mark {
  jobs: number;
  // The playtest failed after it, the tester found something in it, a director took it back, or it never got done.
  broke: number;
  bugs: number;
  undone: number;
  failed: number;
}
const key = (harness: string, model: string, field: Field) =>
  `${MARK}${field}|${harness}|${ownAccount(harness) ? "" : model}`;
const none: Mark = { jobs: 0, broke: 0, bugs: 0, undone: 0, failed: 0 };
const marked = (at: string) => ({ ...none, ...(store.get(at) as Mark | undefined) });
export function mark(harness: string, model: string, field: Field, what: keyof Mark) {
  const at = key(harness, model, field);
  const now = marked(at);
  store.set(at, { ...now, [what]: now[what] + 1 });
}
export const marks = () =>
  records<Mark>(MARK).map(({ id, value }) => {
    const [field, harness, model] = id.split("|");
    return { field: field as Field, harness, model, mark: { ...none, ...value } };
  });
// How much of their work was right the first time. Somebody new counts as fairly good, so that everybody gets a chance
// and a handful of jobs does not decide anything.
function score(at: string) {
  const { jobs, broke, bugs, undone, failed } = marked(at);
  const good = Math.max(0, jobs - broke - bugs * 0.5 - undone);
  return (0.75 * 5 + good) / (5 + jobs + failed);
}
// The best for this field. Those about as good take turns.
export function pick(field: Field, harnesses: string[], model: string, turn: number) {
  const all = harnesses.map((h) => ({ h, score: score(key(h, model, field)) }));
  const best = Math.max(...all.map((a) => a.score));
  const near = all.filter((a) => a.score > best - 0.08);
  return near[turn % near.length]?.h;
}

export interface Candidate {
  id: string;
  name: string;
  harness: string;
  model: string;
  run: string;
  state: "working" | "done" | "failed";
  summary: string;
  shot: string;
  folder: string;
}
export interface Interview {
  job: Role;
  game: string;
  by: string;
  at: number;
  people: Candidate[];
}
export const interviews = () => records<Interview>(TRIAL).sort((a, b) => b.value.at - a.value.at);
interface Exit {
  name: string;
  role: string;
  field: Field;
  game: string;
  run: string;
}
export const leaving = () => records<Exit>(EXIT);

export class Staff {
  constructor(
    private shell: PiGRoamShell,
    private notify: (message: string, aloud?: boolean, who?: string) => void,
    private send: (
      worker: { id: string; name: string },
      prompt: string,
      harness: string,
      model: string,
    ) => Promise<string>,
    // Takes somebody off the floor for good.
    private gone: (id: string) => Promise<void>,
  ) {}
  get busy() {
    return (
      leaving().length > 0 ||
      interviews().some(({ value }) => value.people.some((c) => c.state === "working"))
    );
  }
  async tick(cwd: string, status: Map<string, string>) {
    const over = (who: string, run: string) => status.get(`${who} ${run}`) !== "running";
    for (const { id, value } of leaving()) if (over(id, value.run)) await this.left(cwd, id, value);
    for (const { id, value } of interviews()) {
      if (!value.people.some((c) => c.state === "working" && over(c.id, c.run))) continue;
      const people = await Promise.all(
        value.people.map((c) => (c.state === "working" && over(c.id, c.run) ? this.showed(cwd, c) : c)),
      );
      store.set(TRIAL + id, { ...value, people });
      if (people.some((c) => c.state === "working")) continue;
      const good = people.filter((c) => c.state === "done").length;
      this.notify(
        good
          ? `${good} ${good === 1 ? "person has" : "people have"} shown what they can do as ${value.job.role.toLowerCase()}. Have a look and pick one.`
          : `Nobody who came for ${value.job.role.toLowerCase()} had anything to show.`,
        true,
      );
    }
  }

  // A small piece of the real work, done by several at the same time on different agents or models.
  async invite(
    job: Role,
    game: string,
    pitch: string,
    by: string,
    people: Omit<Candidate, "run" | "state" | "summary" | "shot" | "folder">[],
  ) {
    const id = uid();
    const all = await Promise.all(
      people.map(async (c): Promise<Candidate> => {
        const folder = `interviews/${id.slice(0, 8)}/${c.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
        const now = { ...c, folder, summary: "", shot: "" };
        const example = {
          agentName: c.name,
          role: job.role,
          studio: "Interview",
          status: "done",
          summary: "...",
        };
        try {
          const run = await this.send(
            c,
            `You are ${c.name} and want to work as ${job.role} at the game studio Pigrance: ${job.does}. This is your trial, and others do the same one right now. ${by}, the director, plays what each of you made and hires one.\n\n` +
              (pitch ? `The job is on this game: ${pitch}\n\n` : "") +
              `Make one small thing a player can try that shows how well you do exactly this job. Take about five minutes, and make something small that is excellent rather than something big. Put it in ${folder}/, with an index.html that runs by itself in a browser: no build step, no network, relative paths. It starts at once or with Enter and says on screen how to try it. Keep window.game as plain JSON with state "title", "playing", "won" or "lost". Change nothing outside that folder.\n\n` +
              handbook(job.craft, game) +
              `\`.lumon/bin/studio-kit\` has engines and effects, \`.lumon/bin/studio-web\` has the web and free files, and \`.lumon/bin/studio-test --quick ${folder}\` checks it in seconds and prints a screenshot to look at.\n\n` +
              `When it is done, file this report, with two short, honest sentences for a director who does not read code: what you can do in it and why it is good, without file names. Add the screenshotPath:\n.lumon/bin/studio-report <<'REPORT'\n${JSON.stringify(example)}\nREPORT`,
            c.harness,
            c.model,
          );
          return { ...now, run, state: "working" };
        } catch {
          return { ...now, run: "", state: "failed" };
        }
      }),
    );
    store.set(TRIAL + id, { job, game, by, at: Date.now(), people: all });
  }
  private async showed(cwd: string, c: Candidate): Promise<Candidate> {
    const made = (await run(this.shell, cwd, `test -e ${quote(c.folder + "/index.html")}`)).exitCode === 0;
    const { summary = "", screenshotPath = "" } = await readFile(this.shell, cwd, reportFile(c.name))
      .then((text) => JSON.parse(text))
      .catch(() => ({}));
    let shot = String(screenshotPath);
    if (made && !shot)
      shot = await run(this.shell, cwd, `.lumon/bin/studio-test --quick ${quote(c.folder)}`)
        .then(({ output }) => String(JSON.parse(output).screenshotPath ?? ""))
        .catch(() => "");
    return { ...c, state: made ? "done" : "failed", summary: String(summary), shot };
  }
  // One gets the job, or nobody. The others go home.
  async decide(cwd: string, id: string, chosen = "") {
    const at = interviews().find((i) => i.id === id)?.value;
    if (!at) throw new Error("That interview is over.");
    store.set(TRIAL + id, undefined);
    for (const c of at.people)
      if (c.id !== chosen) {
        if (c.run) await this.shell.stopRun(c.run).catch(() => {});
        await this.gone(c.id);
      }
    await run(this.shell, cwd, `rm -rf ${quote(`interviews/${id.slice(0, 8)}`)}`);
    return at.people.find((c) => c.id === chosen);
  }

  // Whoever leaves writes down what the next one should know. The facts come from the studio, so that this is about what
  // happened and not about how it felt.
  async exit(
    w: { id: string; name: string; role: string; field: Field },
    game: { id: string; title: string } | undefined,
    by: string,
    why: string,
    harness: string,
    model: string,
  ) {
    const { jobs, broke, bugs, undone } = marked(key(harness, model, w.field));
    const run = await this.send(
      w,
      `${by} lets you go today${why ? `, and says why: “${why}”` : ""}. This is your exit interview. Your work here is over: change no files and start nothing.\n\n` +
        `What the studio counted for people like you (${harness}) in this kind of work: ${jobs} jobs done, ${broke} of them broke the playtest, the tester found ${bugs} bugs in them, and a director took ${undone} back.\n\n` +
        "Look back at what you really did in this conversation, what went wrong and what cost you time. Then write down what whoever does this work next should do differently, at most three lessons. Each is one clear instruction with its reason, that would have prevented something that really happened here. " +
        `${why ? "Start with what the director said. " : ""}Leave out anything that is always true, such as testing more or planning better. No lesson is a good answer if there is none. ` +
        `\`for\` is "game" if it only matters for ${game ? `"${game.title}"` : "this game"}, "craft" if it matters for everybody who does this kind of work, and "all" if it matters for everyone in the studio. ` +
        "`handover`: what is unfinished or fragile in your part right now, in one or two sentences, or empty.\n\n" +
        `.lumon/bin/studio-exit ${w.id} <<'EXIT'\n{"lessons":[{"for":"craft","text":"..."}],"handover":"..."}\nEXIT`,
      harness,
      model,
    );
    store.set(EXIT + w.id, { name: w.name, role: w.role, field: w.field, game: game?.id ?? "", run });
  }
  private async left(cwd: string, id: string, e: Exit) {
    store.set(EXIT + id, undefined);
    const said = await readFile(this.shell, cwd, `.lumon/exits/${id}.json`)
      .then((text) => JSON.parse(text) as { lessons: { for: string; text: string }[]; handover: string })
      .catch(() => ({ lessons: [], handover: "" }));
    const from = `${e.name}, ${e.role.toLowerCase()}`;
    for (const l of said.lessons)
      learn({
        text: l.text,
        field: l.for === "all" ? "all" : e.field,
        game: l.for === "game" ? e.game : "",
        from,
        rule: false,
      });
    if (said.handover && e.game)
      learn({
        text: `${e.name} left this open: ${said.handover}`,
        field: e.field,
        game: e.game,
        from,
        rule: false,
        open: true,
      });
    await this.gone(id);
    const first = said.lessons[0]?.text;
    this.notify(
      first
        ? `${e.name} has left. The next ones will know: ${first}`
        : `${e.name} has left. There was nothing new to learn.`,
      true,
    );
  }
}
