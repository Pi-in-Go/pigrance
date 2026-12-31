#!/usr/bin/env node
// Sign the studio's workers in to a model provider, for a page that cannot hold a terminal open. PiG Roam keeps its own
// sign-ins in a vault that the workers never read, so this runs `pig login`, which writes where they do.
//   studio-login list               providers, who is signed in, and what this computer's own PiG has
//   studio-login start <provider>   begin in the background
//   studio-login read               {running, ok, text}: what it says so far
//   studio-login answer <text>      answer its question
//   studio-login cancel | logout <provider> | borrow | return
import { execFile, spawn } from "node:child_process";
import {
  appendFile,
  lstat,
  mkdir,
  readFile,
  readlink,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { userInfo } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";

const agentDir = process.env.PIG_CODING_AGENT_DIR;
if (!agentDir) throw new Error("Run this from the studio.");
const auth = join(agentDir, "auth.json"),
  mac = join(userInfo().homedir, ".pig/agent/auth.json"),
  dir = join(agentDir, "login"),
  file = (name) => join(dir, name);
const [action, value = ""] = process.argv.slice(2);
const text = (path) => readFile(path, "utf8").catch(() => "");
const accounts = async (path) => Object.keys(JSON.parse((await text(path)) || "{}"));
const borrowed = async () =>
  (await lstat(auth).catch(() => undefined))?.isSymbolicLink() === true && (await readlink(auth)) === mac;

async function finish(ok) {
  await writeFile(file("done.tmp"), JSON.stringify({ ok }), { mode: 0o600 });
  await rename(file("done.tmp"), file("done"));
}

if (action === "list") {
  const { stdout } = await promisify(execFile)("pig", ["login", "--list", "--json"]);
  console.log(
    JSON.stringify({
      providers: JSON.parse(stdout).targets.map(({ id, name }) => ({ id, name })),
      signedIn: await accounts(auth),
      borrowed: await borrowed(),
      mac: await accounts(mac),
    }),
  );
} else if (action === "start") {
  if (!/^[\w.-]+$/.test(value)) throw new Error("Name a provider.");
  if (await borrowed()) throw new Error("Stop using this computer's own PiG sign-ins first.");
  if ((await text(file("pid"))) && !(await text(file("done")))) {
    await writeFile(file("cancel"), "");
    for (let i = 0; i < 20 && !(await text(file("done"))); i++) await delay(150);
  }
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true, mode: 0o700 });
  spawn(process.execPath, [import.meta.filename, "run", value], { detached: true, stdio: "ignore" }).unref();
} else if (action === "run") {
  await writeFile(file("pid"), String(process.pid));
  const child = spawn("pig", ["login", value], { stdio: ["pipe", "pipe", "pipe"] });
  // One write at a time keeps the text in order.
  let writing = Promise.resolve();
  const say = (d) => (writing = writing.then(() => appendFile(file("out"), d, { mode: 0o600 })));
  child.stdout.on("data", say);
  child.stderr.on("data", say);
  let code;
  child.on("error", (e) => (say(e.message), (code = 1)));
  child.on("close", (c) => (code ??= c ?? 1));
  const end = Date.now() + 15 * 60_000;
  while (code === undefined) {
    await delay(200);
    if (Date.now() > end || (await lstat(file("cancel")).catch(() => undefined))) child.kill("SIGINT");
    const answer = await readFile(file("answer"), "utf8").catch(() => undefined);
    if (answer === undefined) continue;
    await rm(file("answer"));
    child.stdin.write(answer + "\n");
  }
  await writing;
  await finish(code === 0);
} else if (action === "read") {
  const done = await text(file("done"));
  console.log(
    JSON.stringify({
      running: !done,
      ok: done ? JSON.parse(done).ok : false,
      text: (await text(file("out"))).slice(-6000),
    }),
  );
} else if (action === "answer") {
  // Written whole, then named, so the other side never reads half of it.
  await writeFile(file("answer.tmp"), value.replace(/[\r\n]/g, ""), { mode: 0o600 });
  await rename(file("answer.tmp"), file("answer"));
} else if (action === "cancel") {
  if (await text(file("pid"))) await writeFile(file("cancel"), "");
} else if (action === "logout") {
  if (await borrowed()) throw new Error("That would sign this computer's own PiG out too.");
  await promisify(execFile)("pig", ["logout", value, "--no-input"]);
} else if (action === "borrow") {
  if ((await accounts(auth)).length) throw new Error("Sign the studio out of its own accounts first.");
  if (!(await accounts(mac)).length) throw new Error("PiG has no sign-ins on this computer.");
  await rm(auth, { force: true });
  await symlink(mac, auth);
} else if (action === "return") {
  if (await borrowed()) {
    await rm(auth);
    await writeFile(auth, "{}", { mode: 0o600 });
  }
} else throw new Error("Usage: studio-login list|start|read|answer|cancel|logout|borrow|return");
