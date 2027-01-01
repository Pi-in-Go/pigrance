#!/usr/bin/env node
// Every version of a game that passed its playtest, so a change can be taken back. It is a git repository beside the
// studio's other files: git --git-dir=.lumon/versions/<name>.git --work-tree=games/<name> log
//   studio-save save <game folder> <what changed>   keep this version, if anything changed
//   studio-save back <game folder>                  go one version back, and print what that one was
//   studio-save list <game folder>                  [{id, at, what}], newest first
import { execFile } from "node:child_process";
import { mkdir, realpath, stat } from "node:fs/promises";
import { basename, isAbsolute, relative, resolve } from "node:path";
import { promisify } from "node:util";

const [action, folder = "", ...rest] = process.argv.slice(2);
if (!["save", "back", "list"].includes(action) || !folder)
  throw new Error("Usage: studio-save save|back|list <game folder>");
const tree = await realpath(folder);
const inside = relative(await realpath("."), tree);
if (!inside || inside.startsWith("..") || isAbsolute(inside))
  throw new Error("Choose a game folder in this project.");
const dir = resolve(".lumon/versions", `${basename(tree)}.git`);
const who = [
  "-c",
  "user.name=Pigrance",
  "-c",
  "user.email=studio@pigrance.local",
  "-c",
  "commit.gpgsign=false",
  "-c",
  "core.hooksPath=/dev/null",
  "-c",
  "core.autocrlf=false",
];
const git = async (...args) =>
  (
    await promisify(execFile)("git", [...who, `--git-dir=${dir}`, `--work-tree=${tree}`, ...args], {
      cwd: tree,
      maxBuffer: 1 << 26,
    })
  ).stdout.trim();

if (!(await stat(dir).catch(() => null))) {
  await mkdir(dir, { recursive: true });
  await git("init", "-q");
}
const head = () => git("rev-parse", "--verify", "-q", "HEAD").catch(() => "");
async function save(what) {
  // Whatever lies in the folder belongs to the game, also what a .gitignore there would leave out.
  await git("add", "-A", "-f", ".");
  const same = (await head()) && !(await git("status", "--porcelain"));
  if (!same)
    await git("commit", "-q", "--allow-empty-message", "-m", what.replace(/\s+/g, " ").slice(0, 200));
  return !same;
}
if (action === "save") console.log(JSON.stringify({ saved: await save(rest.join(" ") || "A new version") }));
else if (action === "list") {
  const log = (await head()) ? await git("log", "-50", "--format=%H%x09%cI%x09%s") : "";
  console.log(
    JSON.stringify(
      log
        .split("\n")
        .filter(Boolean)
        .map((l) => l.split("\t"))
        .map(([id, at, what]) => ({ id, at, what })),
    ),
  );
} else {
  if (!(await head())) throw new Error("There is no earlier version yet.");
  // Work that never passed goes first. It is kept as a version too, so nothing is ever lost.
  const loose = await save("Before going back");
  // Going back twice goes two versions back: a version made by going back says which one it shows.
  const shown = loose
    ? "HEAD"
    : (/^Back to ([0-9a-f]{40})/.exec(await git("log", "-1", "--format=%B"))?.[1] ?? "HEAD");
  const real = async (at) => {
    for (;;) {
      const next = /^Back to ([0-9a-f]{40})/.exec(await git("log", "-1", "--format=%B", at))?.[1];
      if (!next) return at;
      at = next;
    }
  };
  const before = await git("rev-parse", "--verify", "-q", `${shown}~1`).catch(() => "");
  if (!before) throw new Error("This is the first version. There is nothing before it.");
  const to = await real(before);
  await git("read-tree", "-u", "--reset", to);
  const what = await git("log", "-1", "--format=%s", to);
  await git("commit", "-q", "--allow-empty", "-m", `Back to ${to}: ${what}`);
  console.log(JSON.stringify({ what }));
}
