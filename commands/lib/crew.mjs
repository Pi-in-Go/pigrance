// Who can work here beside the PiG harnesses: agents that speak ACP, and piglets.
import { spawn } from "node:child_process";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { agentDir, state } from "./state.mjs";
import { which } from "./shell.mjs";

// What this person added. The file may be edited by hand; its entries win over the ones that come with the studio.
const file = join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "pigrance/harnesses.json");
export async function config() {
  const text = await readFile(file, "utf8").catch(() => "{}");
  try {
    const { agents = [], piglets = [], looks = {} } = JSON.parse(text);
    return { agents, piglets, looks };
  } catch (e) {
    throw new Error(`${file} is not valid JSON: ${e.message}`);
  }
}
export async function saveConfig(next) {
  await mkdir(join(file, ".."), { recursive: true });
  await writeFile(file + ".tmp", JSON.stringify(next, null, 2) + "\n");
  await rename(file + ".tmp", file);
}
export const shipped = async () =>
  JSON.parse(await readFile(join(import.meta.dirname, "../../harnesses.json"), "utf8"));

export const home = (path) => resolve(path.replace(/^~(?=\/|$)/, homedir()));
const expand = (command) => (command.startsWith("~") ? home(command) : command);

// The agents whose own program is on this computer.
export async function agents() {
  const mine = await config();
  const all = new Map();
  for (const a of (await shipped()).agents) all.set(a.id, a);
  for (const a of mine.agents) all.set(a.id, { ...a, added: true });
  const found = [];
  for (const a of all.values()) {
    const program = await which(expand(a.needs ?? a.command[0]));
    if (program || a.added) found.push({ ...a, program });
  }
  return found;
}

const adapterDir = (a) => join(state, "adapters", a.id);
export async function adapterReady(a) {
  return !a.adapter || (await readFile(join(adapterDir(a), "adapter"), "utf8").catch(() => "")) === a.adapter;
}
// Claude Code, Codex and Pi speak ACP through a small program of the protocol's makers. The program of the vendor that
// is installed here does the work, so the copy the package offers is left out.
export async function fetchAdapter(a) {
  await mkdir(join(state, "adapters"), { recursive: true, mode: 0o700 });
  const next = await mkdtemp(join(state, "adapters", ".new-"));
  try {
    await writeFile(join(next, "package.json"), '{"private":true}');
    const flags = ["--omit=optional", "--ignore-scripts", "--no-audit", "--no-fund"];
    const child = spawn("npm", ["install", ...flags, a.adapter], { cwd: next, stdio: "ignore" });
    const code = await new Promise((done) => child.on("close", done).on("error", () => done(1)));
    if (code !== 0) throw new Error(`${a.adapter} did not install. Check the network, then look again.`);
    await writeFile(join(next, "adapter"), a.adapter);
    await rm(adapterDir(a), { recursive: true, force: true });
    await rename(next, adapterDir(a));
  } finally {
    await rm(next, { recursive: true, force: true });
  }
}
// The command line and environment that start an agent.
export async function launch(a) {
  const env = { ...process.env, ...a.env };
  // PiG Roam gives workers the API keys PiG holds. These agents have an account of their own, which must pay instead.
  for (const name of Object.keys(env)) if (/_API_KEY$/.test(name) && !a.env?.[name]) delete env[name];
  for (const [name, program] of Object.entries(a.paths ?? {})) env[name] = await which(program);
  const [command, ...args] = a.command;
  return {
    env,
    command: [a.adapter ? join(adapterDir(a), "node_modules/.bin", command) : expand(command), ...args],
  };
}
export const signIn = (a, why = "Not signed in") =>
  `${why}.` + (a.signIn ? ` Run \`${a.signIn}\` in a terminal to sign in, then look again.` : "");

// PiG's rule for running what a project brings: the nearest folder above it that this person decided about counts.
async function trusted(dir) {
  const read = async (name) => {
    const text = await readFile(join(agentDir, name), "utf8").catch((e) =>
      e.code === "ENOENT" ? "{}" : "null",
    );
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  };
  const decided = await read("trust.json");
  if (!decided) return false;
  for (let at = await realpath(dir); ; at = dirname(at)) {
    if (typeof decided[at] === "boolean") return decided[at];
    if (dirname(at) === at) return (await read("settings.json"))?.defaultProjectTrust === "always";
  }
}
// The MCP servers PiG has here. What a project brings counts only when it is trusted.
export async function mcp() {
  const places = [join(agentDir, "mcp.json"), ...((await trusted(".")) ? [".pig/mcp.json"] : [])];
  const all = {};
  for (const path of places) {
    const { mcpServers = {} } = JSON.parse(await readFile(path, "utf8").catch(() => "{}"));
    for (const [name, entry] of Object.entries(mcpServers)) {
      const switches = !entry.command && !entry.url && !entry.type;
      all[name] = switches ? { ...all[name], ...entry } : entry;
    }
  }
  return Object.entries(all)
    .filter(([, s]) => (s.command || s.url) && s.enabled !== false)
    .map(([name, s]) => ({ name, ...s }));
}
// The same servers as an agent that speaks ACP takes them. One whose secret only PiG can work out is left out.
export async function mcpFor({ http } = {}) {
  const fill = (value) => {
    if (value.startsWith("!")) throw new Error("PiG runs a command for this");
    return value.replace(/\$\{(\w+)\}/g, (_, name) => {
      if (process.env[name] === undefined) throw new Error(`${name} is not set`);
      return process.env[name];
    });
  };
  const pairs = (values) =>
    Object.entries(values ?? {}).map(([name, v]) => ({ name, value: fill(String(v)) }));
  const out = [];
  for (const s of await mcp()) {
    try {
      if (s.command) {
        const command = await which(expand(s.command));
        if (command) out.push({ name: s.name, command, args: (s.args ?? []).map(expand), env: pairs(s.env) });
      } else if (http) out.push({ type: "http", name: s.name, url: fill(s.url), headers: pairs(s.headers) });
    } catch {
      // The agent works without it.
    }
  }
  return out;
}
// Piglets are PiG's own way to describe an agent, and can bring code. These are the folders PiG takes them from, then
// the added ones.
export async function pigletFolders() {
  const { piglets } = await config();
  const project = (await trusted(".")) ? [resolve(".pig/piglets")] : [];
  return [...project, join(agentDir, "../piglets"), "/etc/pig/piglets", ...piglets.map(home)];
}
export async function piglets() {
  const found = new Map();
  for (const dir of await pigletFolders())
    for (const name of (await readdir(dir).catch(() => [])).sort()) {
      const inside = ["piglet.yaml", "piglet.yml"].map((f) => join(dir, name, f));
      for (const path of /\.ya?ml$/.test(name) ? [join(dir, name)] : inside) {
        const info = await stat(path).catch(() => null);
        if (!info?.isFile()) continue;
        const text = await readFile(path, "utf8");
        const line = (key) => new RegExp(`^${key}:[ \\t]*["']?(.+?)["']?[ \\t]*$`, "m").exec(text)?.[1];
        const id = line("name");
        // The first folder that has a name wins, as in PiG.
        if (id && /^[\w][\w.-]{0,50}$/.test(id) && !found.has(id))
          found.set(id, {
            id,
            path,
            about: line("description") ?? "",
            stamp: `${info.size} ${info.mtimeMs}`,
          });
      }
    }
  return [...found.values()];
}
