#!/usr/bin/env node
// Print every PiG harness installed on this computer as [{id, runs, builds, why}]. Each is asked once, with this person's
// own extensions and a model server made here, which tools it has. One without file or shell tools can only talk; one that
// does not answer can't work here. `again` asks those another time.
import http from "node:http";
import { spawn } from "node:child_process";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { mkdir, mkdtemp, readFile, readdir, rename, rm, stat, symlink, writeFile } from "node:fs/promises";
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
  return /^Error: (.{1,200})/m.exec(said)?.[1] ?? "It does not take messages from PiG Roam";
}

// The tools a harness offers a model, or null when it does not speak the protocol PiG Roam runs it with.
async function probe(paths) {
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
      paths.map(async ([id, path]) => {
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
          timeout: 20_000,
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
    const tools = offered.get(id) ?? null;
    return { tools, ...(tools ? {} : { why: reason(said.get(id) ?? "") }) };
  };
}

await mkdir(state, { recursive: true, mode: 0o700 });
const known = JSON.parse(await readFile(record, "utf8").catch(() => "{}"));
const found = await installed(),
  added = await extensions();
for (const each of found.values()) each.stamp += added;
const again = process.argv[2] === "again";
const news = [...found].filter(
  ([id, { stamp }]) => known[id]?.stamp !== stamp || (again && !known[id].tools),
);
if (news.length) {
  const answer = await probe(news.map(([id, { path }]) => [id, path]));
  for (const [id, { stamp }] of news) known[id] = { stamp, ...answer(id) };
}
for (const id of Object.keys(known)) if (!found.has(id)) delete known[id];
await writeFile(record + ".tmp", JSON.stringify(known, null, 1));
await rename(record + ".tmp", record);
console.log(
  JSON.stringify(
    Object.entries(known).map(([id, { tools, why }]) => ({
      id,
      runs: Boolean(tools),
      builds: Boolean(tools?.some((name) => builds.test(name))),
      why,
    })),
  ),
);
