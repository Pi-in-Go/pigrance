#!/usr/bin/env node
// Everyone who can work here, as JSON: the PiG harnesses on this computer, piglets, and other agents that speak ACP.
// Each is tried once, and again when it changed. PiG Roam finds harnesses by itself; the others that work get a small
// plugin folder beside this one, which Roam reads while it runs.
//   studio-harnesses [again]                      [{id, name, kind, runs, builds, why, model, look}]; again: retry failures
//   studio-harnesses folders                      the folders piglets come from
//   studio-harnesses add-agent <name> <command>   an agent of your own, such as "goose acp"
//   studio-harnesses remove-agent <id>
//   studio-harnesses add-folder|remove-folder <path>
//   studio-harnesses add-piglet <path|npm:name|git:url>
import http from "node:http";
import { spawn } from "node:child_process";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { AUTH_REQUIRED, connect, modelName, models } from "./lib/acp.mjs";
import * as crew from "./lib/crew.mjs";
import { quote, which } from "./lib/shell.mjs";
import { agentDir, state } from "./lib/state.mjs";

const record = join(state, "harnesses.json");
const builds = /^(bash|shell|shell_command|exec_command|terminal|write|write_file|edit|patch|apply_patch)$/;

// The names and folders PiG Roam takes harnesses from.
function isHarness(name) {
  if (/\.(bak|prev|tmp|orig|old|disabled)$|~$|^pig-\d+\.\d+|^pig-roam(-cli)?$/.test(name)) return false;
  return name === "pig" || name.startsWith("pig-") || (name.startsWith("oh-my-") && name.endsWith("-pig"));
}
async function installed() {
  const found = new Map();
  for (const dir of [join(homedir(), ".local/bin"), "/opt/homebrew/bin", "/usr/local/bin"])
    for (const name of await readdir(dir).catch(() => [])) {
      if (!isHarness(name) || found.has(name)) continue;
      const path = join(dir, name);
      const info = await stat(path).catch(() => undefined);
      if (info?.isFile() && info.mode & 0o111)
        found.set(name, { path, stamp: `${path} ${info.size} ${info.mtimeMs}` });
    }
  return found;
}

// An extension can keep a harness from starting, so a changed one is a reason to ask again.
async function extensions() {
  const dir = join(agentDir, "extensions");
  const names = await readdir(dir).catch(() => []);
  const times = await Promise.all(
    names.map(async (n) => (await stat(join(dir, n)).catch(() => null))?.mtimeMs),
  );
  const { extensions, packages } = JSON.parse(
    await readFile(join(agentDir, "settings.json"), "utf8").catch(() => "{}"),
  );
  return JSON.stringify([names, times, extensions, packages]);
}
// This person's PiG without its accounts, models and chats.
async function copyAgent(to) {
  await mkdir(to);
  for (const name of await readdir(agentDir).catch(() => []))
    if (!/^(auth|models|settings)[.]json|^sessions$|[.](log|bak)/.test(name))
      await symlink(join(agentDir, name), join(to, name));
  await writeFile(
    join(to, "settings.json"),
    await readFile(join(agentDir, "settings.json")).catch(() => "{}"),
  );
}
function reason(said) {
  const blocked = [...said.matchAll(/^Error: Failed to load extension ".*?([^/"]+)"/gm)].map((m) => m[1]);
  if (blocked.length) return `It can't start with your PiG extension ${[...new Set(blocked)].join(", ")}`;
  const piglet = /^warning: piglet .*?: Piglet .*?: ([^]{1,240}?)\npig:/m.exec(said)?.[1];
  if (piglet) return `Its file has a mistake: ${piglet.replace(/\s+/g, " ")}`;
  return /^error: (.{1,200})/im.exec(said)?.[1] ?? "It does not take messages from PiG Roam";
}

// The tools a harness offers a model, or null when it does not speak the protocol PiG Roam runs it with.
async function probe(starts) {
  const offered = new Map(),
    said = new Map();
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      const key = req.headers.authorization?.replace("Bearer ", "");
      try {
        const names = (JSON.parse(body).tools ?? []).map((t) => t.function.name);
        if (!offered.has(key)) offered.set(key, names);
      } catch {
        // Not a request for a completion.
      }
      const say = (delta, reason = null) =>
        res.write(
          `data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", created: 1, model: "m", choices: [{ index: 0, delta, finish_reason: reason }] })}\n\n`,
        );
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      say({ role: "assistant", content: "ok" });
      say({}, "stop");
      res.end("data: [DONE]\n\n");
    });
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const dir = await mkdtemp(join(tmpdir(), "studio-harness-"));
  try {
    await Promise.all(
      starts.map(async ([id, [path, ...own]]) => {
        const agent = join(dir, id);
        await copyAgent(agent);
        await writeFile(join(agent, "auth.json"), "{}");
        const provider = {
          baseUrl: `http://127.0.0.1:${server.address().port}/v1`,
          apiKey: id,
          api: "openai-completions",
          authHeader: true,
          models: [{ id: "m", name: "m", input: ["text"], contextWindow: 200000, maxTokens: 8000 }],
        };
        await writeFile(join(agent, "models.json"), JSON.stringify({ providers: { probe: provider } }));
        const args = [
          ...own,
          "-p",
          "--mode",
          "json",
          "--no-stdin",
          "--session",
          join(agent, "s.jsonl"),
          "--model",
          "probe/m",
        ];
        const child = spawn(path, [...args, "--", "hi"], {
          cwd: agent,
          env: { ...process.env, PIG_CODING_AGENT_DIR: agent },
          stdio: ["ignore", "pipe", "pipe"],
          // A piglet with extensions is built the first time.
          timeout: own.length ? 120_000 : 20_000,
        });
        const hear = (d) => said.set(id, ((said.get(id) ?? "") + d).slice(-8000));
        child.stdout.on("data", hear);
        child.stderr.on("data", hear);
        await new Promise((done) => child.on("close", done).on("error", done));
      }),
    );
  } finally {
    server.close();
    await rm(dir, { recursive: true, force: true });
  }
  return (id) => {
    const tools = offered.get(id);
    if (!tools) return { runs: false, builds: false, why: reason(said.get(id) ?? "") };
    return { runs: true, builds: tools.some((name) => builds.test(name)) };
  };
}

// Open a session with an agent and close it again. That costs nothing, and tells whether it is signed in.
async function meet(a) {
  if (!a.program) return { runs: false, builds: false, why: `${a.needs ?? a.command[0]} is not installed` };
  const dir = await mkdtemp(join(tmpdir(), "studio-agent-"));
  let agent, timer;
  try {
    if (!(await crew.adapterReady(a))) await crew.fetchAdapter(a);
    const { command, env } = await crew.launch(a);
    let signedOut = false;
    agent = connect(command, {
      cwd: dir,
      env,
      detached: true,
      update(method, { state }) {
        if (method === "auth/status_update") signedOut = state === "unauthenticated";
      },
    });
    const late = new Promise((_, fail) => {
      timer = setTimeout(() => fail(new Error(agent.reason() || "It did not answer in 40 seconds")), 40_000);
    });
    const session = await Promise.race([
      late,
      agent.initialize().then(async ({ agentCapabilities: can }) => {
        const made = await agent.request("session/new", { cwd: dir, mcpServers: [] });
        const end = ["delete", "close"].find((way) => can?.sessionCapabilities?.[way]);
        // Leave nothing of this in the person's list of chats.
        if (end) await agent.request(`session/${end}`, { sessionId: made.sessionId }).catch(() => {});
        return made;
      }),
    ]);
    if (signedOut) return { runs: false, builds: false, why: crew.signIn(a) };
    return { runs: true, builds: true, model: modelName(models(agent, session.sessionId, session)) };
  } catch (e) {
    return {
      runs: false,
      builds: false,
      why: e.code === AUTH_REQUIRED ? crew.signIn(a) : e.message.slice(0, 300),
    };
  } finally {
    clearTimeout(timer);
    agent?.kill();
    setTimeout(() => agent?.kill("SIGKILL"), 1500).unref();
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

const bridge = "pigrance-acp";
const own = dirname(import.meta.dirname);
const slug = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
async function put(path, text, mode) {
  if ((await readFile(path, "utf8").catch(() => "")) === text) return;
  const next = `${path}.${process.pid}`;
  await writeFile(next, text);
  if (mode) await chmod(next, mode);
  await rename(next, path);
}
// Roam starts only commands from the folders it knows, so the bridge gets one short name there.
async function register(all) {
  const plugins = dirname(own);
  if (basename(plugins) !== "plugins") return;
  const wanted = new Map(all.filter((h) => h.manifest && h.runs).map((h) => [`${basename(own)}-${h.id}`, h]));
  // Who listens to the directors and hands out the work. It only talks: no tools, no skills, one short answer.
  const quiet = ["tools", "extensions", "mcp", "skills", "prompt-templates", "context-files"].map(
    (w) => `--no-${w}`,
  );
  const told = await readFile(join(own, "kit/manager.md"), "utf8");
  if (all.some((h) => h.start && h.runs))
    wanted.set(`${basename(own)}-manager`, {
      id: "pigrance-manager",
      name: "Floor manager",
      manifest: {
        binary: "pig",
        args: [...quiet, "--thinking", "off", "--system-prompt", told],
        description: "Turns what a director of Pigrance says into work",
      },
    });
  for (const name of await readdir(plugins)) {
    const made = JSON.parse(
      await readFile(join(plugins, name, "package.json"), "utf8").catch(() => "{}"),
    ).pigrance;
    if (made && !wanted.has(name)) await rm(join(plugins, name), { recursive: true });
  }
  if (all.some((h) => h.kind === "agent" && h.runs)) {
    const bin = join(homedir(), ".local/bin");
    await mkdir(bin, { recursive: true });
    const run = `exec ${quote(process.execPath)} ${quote(join(own, "commands/acp.mjs"))} "$@"`;
    await put(join(bin, bridge), `#!/bin/sh\nPATH=${quote(process.env.PATH)}\nexport PATH\n${run}\n`, 0o755);
  }
  for (const [name, { id, name: label, manifest }] of wanted) {
    await mkdir(join(plugins, name), { recursive: true });
    const about = { name: `@pigrance/${id}`, private: true, pigrance: true };
    await put(join(plugins, name, "package.json"), JSON.stringify(about) + "\n");
    await put(join(plugins, name, "harness.json"), JSON.stringify({ id, label, ...manifest }) + "\n");
  }
}

async function list(again) {
  await mkdir(state, { recursive: true, mode: 0o700 });
  const known = JSON.parse(await readFile(record, "utf8").catch(() => "{}"));
  const [{ looks }, mine, added, found] = await Promise.all([
    crew.shipped(),
    crew.config(),
    extensions(),
    installed(),
  ]);
  const all = [...found].map(([id, { path, stamp }]) => ({
    id,
    kind: "pig",
    start: [path],
    stamp: stamp + added,
  }));
  const pig = found.get("pig");
  const { id: self, label } = JSON.parse(await readFile(join(own, "harness.json"), "utf8"));
  // The studio's own worker is PiG with the studio's instructions, so what holds for one holds for the other.
  if (pig) all.unshift({ id: self, name: label, kind: "pig", start: [pig.path], stamp: pig.stamp + added });
  if (pig)
    for (const { id, path, about, stamp } of await crew.piglets())
      all.push({
        id: `piglet-${id}`,
        name: id,
        kind: "piglet",
        start: [pig.path, "--piglet", path],
        stamp: `${path} ${stamp} ${pig.stamp}${added}`,
        manifest: { binary: "pig", args: ["--no-stdin", "--piglet", path], description: about },
      });
  for (const a of await crew.agents()) {
    const info = a.program && (await stat(a.program));
    all.push({
      id: `pig-acp-${a.id}`,
      name: a.name,
      kind: "agent",
      added: a.added,
      agent: a,
      look: a.look,
      stamp: JSON.stringify([a, info && [info.size, info.mtimeMs]]),
      manifest: { binary: bridge, args: [a.id], description: `${a.name}, through the Agent Client Protocol` },
    });
  }
  const news = all.filter((h) => {
    const was = known[h.id];
    return was?.runs === undefined || was.stamp !== h.stamp || (again && !was.runs);
  });
  const pigs = news.filter((h) => h.start);
  const [answer] = await Promise.all([
    pigs.length ? probe(pigs.map((h) => [h.id, h.start])) : undefined,
    ...news
      .filter((h) => h.agent)
      .map(async (h) => (known[h.id] = { stamp: h.stamp, ...(await meet(h.agent)) })),
  ]);
  for (const h of pigs) known[h.id] = { stamp: h.stamp, ...answer(h.id) };
  // A piglet of another project is out of sight here, not gone.
  await put(record, JSON.stringify(known, null, 1));
  for (const h of all) Object.assign(h, known[h.id]);
  await register(all);
  return all.map(({ id, name, kind, added, runs, builds, why, model, look }) => ({
    id,
    name,
    kind,
    added,
    runs,
    builds,
    why,
    model,
    look: mine.looks[id] ?? look ?? looks[id],
  }));
}

const [action, first = "", second = ""] = process.argv.slice(2);
const edit = async (change) => {
  const now = await crew.config();
  change(now);
  await crew.saveConfig(now);
};
if (action === "folders")
  console.log(JSON.stringify({ all: await crew.pigletFolders(), added: (await crew.config()).piglets }));
else if (action === "add-agent") {
  const command = [...second.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]);
  const id = slug(first);
  if (!id || !command.length)
    throw new Error("Give the agent a name and the command that starts its ACP server.");
  if (!(await which(command[0].startsWith("~") ? crew.home(command[0]) : command[0])))
    throw new Error(`${command[0]} is not installed.`);
  await edit(
    (c) => (c.agents = [...c.agents.filter((a) => a.id !== id), { id, name: first.trim(), command }]),
  );
} else if (action === "remove-agent") await edit((c) => (c.agents = c.agents.filter((a) => a.id !== first)));
else if (action === "add-folder") {
  const path = crew.home(first);
  if (!first || !(await stat(path).catch(() => null))?.isDirectory())
    throw new Error(`There is no folder ${path}.`);
  await edit((c) => (c.piglets = [...new Set([...c.piglets, path])]));
} else if (action === "remove-folder")
  await edit((c) => (c.piglets = c.piglets.filter((p) => crew.home(p) !== crew.home(first))));
else if (action === "add-piglet") {
  if (!first || first.startsWith("-")) throw new Error("Give a path, npm:name or git:url.");
  const ref = /^(npm|git):/.test(first) ? first : crew.home(first);
  const child = spawn("pig", ["piglet", "add", "--no-input", ref], { stdio: ["ignore", "pipe", "pipe"] });
  let said = "";
  for (const out of [child.stdout, child.stderr]) out.on("data", (d) => (said = (said + d).slice(0, 4000)));
  const code = await new Promise((done) => child.on("close", done).on("error", () => done(1)));
  if (code !== 0) throw new Error(/error: (.{1,240})/i.exec(said)?.[1] ?? "PiG could not add it.");
} else if (action && action !== "again") throw new Error(`Unknown: ${action}`);
else console.log(JSON.stringify(await list(action === "again")));
