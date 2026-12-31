#!/usr/bin/env node
// Give the studio every PiG harness installed on this computer, and print them as [{id, builds}].
// Each is asked once, against a model server made here, which tools it has. One without file or shell tools can only
// talk. Its launcher names its tools: a chat otherwise keeps the tools of the harness that ran it before.
import http from "node:http";
import { spawn } from "node:child_process";
import { tmpdir, userInfo } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import {
  chmod,
  lstat,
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

const repo = dirname(import.meta.dirname);
const agentDir = process.env.PIG_CODING_AGENT_DIR;
if (!agentDir || basename(resolve(agentDir, "../../..")) === "") throw new Error("Run this from the studio.");
const home = resolve(agentDir, "../..");
const bin = join(home, ".local/bin"),
  own = join(home, ".pig/harnesses"),
  record = join(own, "known.json");
const builds = /^(bash|shell|shell_command|exec_command|terminal|write|write_file|edit|patch|apply_patch)$/;
const quote = (text) => "'" + text.replaceAll("'", "'\\''") + "'";
const json = async (path) => JSON.parse(await readFile(path, "utf8").catch(() => "{}"));

// The names PiG Roam takes for harnesses. The studio's own is made by setup-isolated.sh.
function isHarness(name) {
  if (/\.(bak|prev|tmp|orig|old|disabled)$|~$|^pig-\d+\.\d+|^pig-roam|^pig-lumon$/.test(name)) return false;
  return name === "pig" || name.startsWith("pig-") || (name.startsWith("oh-my-") && name.endsWith("-pig"));
}

// Inside the studio HOME is its own folder, so ask the system for the real one.
async function installed() {
  const found = new Map();
  const dirs = [join(userInfo().homedir, ".local/bin"), "/opt/homebrew/bin", "/usr/local/bin"];
  for (const dir of dirs.filter((d) => d !== bin))
    for (const name of await readdir(dir).catch(() => [])) {
      if (!isHarness(name) || found.has(name)) continue;
      const path = join(dir, name);
      const info = await stat(path).catch(() => undefined);
      if (info?.isFile() && info.mode & 0o111)
        found.set(name, { path, stamp: `${path} ${info.size} ${info.mtimeMs}` });
    }
  return found;
}

// The tools a harness offers a model, or null when it does not speak the protocol PiG Roam runs it with.
async function probe(paths) {
  const offered = new Map();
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
        await mkdir(agent);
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
          stdio: "ignore",
          timeout: 20_000,
        });
        await new Promise((done) => child.on("close", done).on("error", done));
      }),
    );
  } finally {
    server.close();
    await rm(dir, { recursive: true, force: true });
  }
  return (id) => offered.get(id) ?? null;
}

async function launcher(id, text) {
  const path = join(bin, id);
  await writeFile(path + ".tmp", text);
  await chmod(path + ".tmp", 0o755);
  await rename(path + ".tmp", path);
}
async function link(to, path) {
  await rm(path, { force: true });
  await symlink(to, path);
}

await mkdir(bin, { recursive: true });
await mkdir(own, { recursive: true });
const known = await json(record);
const found = await installed();
const news = [...found].filter(([id, { stamp }]) => known[id]?.stamp !== stamp);
if (news.length) {
  const tools = await probe(news.map(([id, { path }]) => [id, path]));
  for (const [id, { stamp }] of news) known[id] = { stamp, tools: tools(id) };
}
for (const id of Object.keys(known))
  if (!found.has(id)) {
    delete known[id];
    await rm(join(bin, id), { force: true });
  }
const list = [{ id: "pig-lumon", builds: true }];
for (const [id, { tools }] of Object.entries(known)) {
  if (!tools) {
    await rm(join(bin, id), { force: true });
    continue;
  }
  list.push({ id, builds: tools.some((name) => builds.test(name)) });
  // Plain pig shares the studio's own folder, whose settings add the desk report tools.
  const agent = id === "pig" ? agentDir : join(own, id);
  const all = id === "pig" ? [...tools, "studio_report", "studio_roster"] : tools;
  await launcher(
    id,
    `#!/bin/bash\nexport PIG_CODING_AGENT_DIR=${quote(agent)}\n` +
      (all.length
        ? `if [[ " $* " == *" -p "* ]]; then set -- --tools ${quote(all.join(","))} "$@"; fi\n`
        : "") +
      `exec ${quote(found.get(id).path)} "$@"\n`,
  );
  if (id === "pig") continue;
  await mkdir(join(agent, "skills"), { recursive: true });
  // One set of models, sign-ins and the game kit for the whole studio. A harness that has its own keeps it.
  await link(join(repo, "kit"), join(agent, "skills/game-kit"));
  if (!(await lstat(join(agent, "models.json")).catch(() => undefined)))
    await link(join(agentDir, "models.json"), join(agent, "models.json"));
  const auth = join(agent, "auth.json");
  if ((await readFile(auth, "utf8").catch(() => "{}")).replace(/\s/g, "") === "{}")
    await link(join(agentDir, "auth.json"), auth);
}
await writeFile(record + ".tmp", JSON.stringify(known, null, 1));
await rename(record + ".tmp", record);
console.log(JSON.stringify(list));
