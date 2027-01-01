#!/usr/bin/env node
// Put the studio's commands in this project's .lumon/bin and fetch the game kit once, in the background.
//   studio-setup          print {node, kit, error, missing}, or {node, studio} with the folder to open instead
//   studio-setup retry    fetch the kit again after a failure
import { spawn } from "node:child_process";
import { chmod, mkdir, readdir, readFile, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { state } from "./lib/state.mjs";
import { quote, which } from "./lib/shell.mjs";

const here = import.meta.dirname;
const [action] = process.argv.slice(2);
const text = (path) => readFile(path, "utf8").catch(() => "");
const lock = createHash("sha256")
  .update(await readFile(join(here, "package-lock.json")))
  .digest("hex");
const ready = join(here, "node_modules/.pigrance"),
  running = join(state, "kit.pid"),
  failed = join(state, "kit.failed"),
  // Where the studio was last open: PiG Roam starts in no project when it is opened from the desktop.
  project = join(state, "project");

async function install() {
  await writeFile(running, String(process.pid));
  let said = "";
  const child = spawn("npm", ["ci", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund"], {
    cwd: here,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const hear = (d) => (said = (said + d).slice(-2000));
  child.stdout.on("data", hear);
  child.stderr.on("data", hear);
  const code = await new Promise((done) => child.on("close", done).on("error", (e) => done(hear(e.message))));
  if (code === 0) await writeFile(ready, lock);
  else await writeFile(failed, `${lock}\n${said.trim()}`);
  await rm(running, { force: true });
}
function alive(pid) {
  try {
    return pid > 0 && process.kill(pid, 0);
  } catch {
    return false;
  }
}
async function kit() {
  if ((await text(ready)) === lock) return { kit: "ready" };
  // A number left by a crash may belong to another program by now.
  const age = Date.now() - ((await stat(running).catch(() => null))?.mtimeMs ?? 0);
  if (age < 15 * 60_000 && alive(Number(await text(running)))) return { kit: "installing" };
  const [of, ...why] = (await text(failed)).split("\n");
  if (of === lock && action !== "retry") return { kit: "failed", error: why.join("\n") };
  await rm(failed, { force: true });
  const child = spawn(process.execPath, [import.meta.filename, "install"], {
    cwd: here,
    detached: true,
    stdio: "ignore",
  });
  // Until it has written its own, so a second window does not start another.
  await writeFile(running, String(child.pid));
  child.unref();
  return { kit: "installing" };
}
async function chrome() {
  const places = {
    darwin: ["", homedir()].map((at) => at + "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
    linux: ["/opt/google/chrome/chrome"],
  }[process.platform];
  for (const path of places ?? []) if (await stat(path).catch(() => null)) return true;
  return false;
}
// Short names a worker of any harness can run, wherever Node and FFmpeg are on this computer.
async function commands() {
  const bin = ".lumon/bin";
  await mkdir(bin, { recursive: true });
  if (!(await text(".lumon/.gitignore"))) await writeFile(".lumon/.gitignore", "*\n");
  for (const file of await readdir(here)) {
    if (!/^studio-.*\.mjs$/.test(file)) continue;
    const path = join(bin, file.slice(0, -4));
    const body =
      `#!/bin/sh\nPATH=${quote(process.env.PATH)}\nexport PATH\n` +
      `exec ${quote(process.execPath)} ${quote(join(here, file))} "$@"\n`;
    if ((await text(path)) === body) continue;
    const next = `${path}.${process.pid}`;
    await writeFile(next, body);
    await chmod(next, 0o755);
    await rename(next, path);
  }
}

await mkdir(state, { recursive: true, mode: 0o700 });
if (action === "install") await install();
else {
  const cwd = process.cwd();
  // The studio has a folder of its own and always opens there, whatever project PiG Roam shows.
  let home = cwd;
  if (!(await stat(".lumon/studio.json").catch(() => null))) {
    const last = await text(project);
    home = last && (await stat(last).catch(() => null))?.isDirectory() ? last : join(homedir(), "Pigrance");
    await mkdir(home, { recursive: true });
    home = await realpath(home);
  }
  if (home !== cwd) console.log(JSON.stringify({ node: true, studio: home }));
  else {
    await commands();
    await writeFile(project, cwd);
    const missing = [];
    if (!(await chrome())) missing.push("Google Chrome");
    if (!(await which("ffmpeg"))) missing.push("FFmpeg");
    console.log(JSON.stringify({ node: true, ...(await kit()), missing }));
  }
}
