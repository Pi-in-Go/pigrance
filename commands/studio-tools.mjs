#!/usr/bin/env node
// Outside tools for the workers, as MCP servers. They are PiG's own, so `pig` in a terminal has them too, and the bridge
// hands them to other agents.
//   studio-tools list                     [{name, what}]
//   studio-tools shelf                    tools.json with what is here: [{id, title, about, installed, added, then, get, from}]
//   studio-tools take <id>                add one from that shelf
//   studio-tools search <words>           what the official MCP registry has: [{id, title, about, from, runs, online, needs}]
//   studio-tools add <id> [{NAME:value}]  add one of those and try it: {name, works, why}
//   studio-tools own <name> <command or address>
//   studio-tools remove <name>
import { execFile } from "node:child_process";
import { join } from "node:path";
import { readFile, stat } from "node:fs/promises";
import { mcp } from "./lib/crew.mjs";
import { which } from "./lib/shell.mjs";

const registry = "https://registry.modelcontextprotocol.io/v0/servers";
const [action, first = "", second = ""] = process.argv.slice(2);
const pig = (...args) =>
  new Promise((done) =>
    execFile("pig", ["mcp", ...args], { timeout: 25_000 }, (error, out, err) =>
      done({ ok: !error, out, said: (err || out).trim().slice(-300) }),
    ),
  );
async function ask(query) {
  const res = await fetch(`${registry}?${query}`, { signal: AbortSignal.timeout(12_000) }).catch(() => null);
  if (!res?.ok) throw new Error("The MCP registry did not answer. Try again in a moment.");
  return (await res.json()).servers.map((s) => s.server ?? s);
}
// How to start one here, or nothing when it needs something the studio can't set up.
function plan(server) {
  const starters = { npm: ["npx", "-y"], pypi: ["uvx"] };
  const local = (server.packages ?? []).find(
    (p) =>
      Object.hasOwn(starters, p.registryType) &&
      p.transport?.type === "stdio" &&
      /^@?[\w./-]+$/.test(p.identifier) &&
      /^[\w.+-]*$/.test(p.version ?? "") &&
      !(p.packageArguments ?? []).some((a) => a.isRequired && !a.value && !a.default),
  );
  if (local) {
    const at = local.registryType === "npm" ? "@" : "==";
    const what = local.identifier + (local.version ? at + local.version : "");
    const needs = (local.environmentVariables ?? [])
      .filter((v) => v.isRequired && !v.default)
      .map((v) => ({ name: v.name, about: v.description ?? "", secret: Boolean(v.isSecret) }));
    return { command: [...starters[local.registryType], what], needs };
  }
  const remote = (server.remotes ?? []).find(
    (r) => r.type === "streamable-http" && /^https:\/\/[^{}]+$/.test(r.url),
  );
  if (!remote) return;
  const needs = (remote.headers ?? [])
    .filter((h) => h.isRequired)
    .map((h) => ({ name: h.name, about: h.description ?? "", secret: true }));
  return { url: remote.url, needs };
}
const slug = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "tool";
async function add(name, start) {
  const made = await pig("add", name, ...start);
  if (!made.ok) throw new Error(made.said || "PiG could not add it.");
  const { out } = await pig("list", "--json");
  const found = (() => {
    try {
      const all = JSON.parse(out);
      return (all.servers ?? all).find((s) => s.name === name);
    } catch {
      return undefined;
    }
  })();
  const works = found?.state === "connected" || found?.status === "connected";
  console.log(
    JSON.stringify({
      name,
      works,
      why: works ? "" : String(found?.error ?? found?.state ?? "It did not answer yet"),
    }),
  );
}

// Game tools somebody checked by hand, each with the server its makers or its users settled on.
const shelf = async () => JSON.parse(await readFile(join(import.meta.dirname, "../tools.json"), "utf8"));
async function installed({ app, needs }) {
  if (needs && !(await which(needs))) return false;
  const places = app[process.platform] ?? [];
  const found = await Promise.all(places.map((path) => stat(path).catch(() => null)));
  return Boolean(needs) || found.some(Boolean);
}

if (action === "shelf") {
  const have = new Set((await mcp()).map((s) => s.name));
  const all = (await shelf()).map(async ({ id, title, about, then, get, from, ...tool }) => ({
    id,
    title,
    about,
    then,
    get,
    from,
    installed: await installed(tool),
    added: have.has(id),
  }));
  console.log(JSON.stringify(await Promise.all(all)));
} else if (action === "take") {
  const tool = (await shelf()).find((t) => t.id === first);
  if (!tool) throw new Error("That is not on the shelf.");
  if (tool.first) {
    const [program, ...args] = tool.first;
    const ok = await new Promise((done) => execFile(program, args, { timeout: 25_000 }, (e) => done(!e)));
    if (!ok) throw new Error(`The add-on for ${tool.title} could not be put in. Is ${tool.title} installed?`);
  }
  await add(tool.id, tool.url ? ["--url", tool.url] : ["--", ...tool.command]);
} else if (action === "list")
  console.log(
    JSON.stringify((await mcp()).map(({ name, command, url }) => ({ name, what: url ?? command }))),
  );
else if (action === "search") {
  const words =
    first
      .toLowerCase()
      .match(/[a-z0-9]+/g)
      ?.slice(0, 4) ?? [];
  if (!words.length) throw new Error("Search for a name or a word.");
  const word = words.join("");
  const query = (search) => ask(new URLSearchParams({ search, version: "latest", limit: "100" }));
  // The registry looks at names only, for the exact letters. So ask for each word, and count here how many of them fit.
  // It checks who owns a name, such as com.notion or io.github.github. The maker of a thing comes first.
  const answers = await Promise.allSettled([`.${word}/`, ...words].map(query));
  // One of them may be slow. What the others found is still of use.
  if (answers.every((a) => a.status === "rejected")) throw answers[0].reason;
  const all = answers.flatMap((a) => a.value ?? []);
  // As a word of its own: "unity" is not in "community".
  const fits = (text) => words.filter((w) => new RegExp(`(?<![a-z])${w}`, "i").test(text)).length;
  const found = [...new Map(all.map((s) => [s.name, s])).values()].flatMap((s) => {
    const start = plan(s);
    if (!start) return [];
    const [maker, name] = s.name.split("/");
    const title = s.title || name;
    // Only these two: anybody can own github.locker.
    const official = maker === `com.${word}` || maker === `io.github.${word}`;
    // The address whose owner published it, which is all the registry vouches for.
    const from = maker.startsWith("io.github.")
      ? `github.com/${maker.slice(10)}`
      : maker.split(".").reverse().join(".");
    const about = fits(`${s.name} ${title} ${s.description ?? ""}`);
    if (about < Math.min(2, words.length) && !official) return [];
    const rank = (official ? 20 : 0) + about * 4 + fits(title) * 2 + (start.command ? 1 : 0);
    const runs = start.url
      ? `Online, at ${new URL(start.url).host}`
      : `On this computer: ${start.command.join(" ")}`;
    return [
      {
        id: s.name,
        title,
        about: s.description ?? "",
        from,
        runs,
        online: Boolean(start.url),
        needs: start.needs,
        rank,
      },
    ];
  });
  found.sort((a, b) => b.rank - a.rank);
  console.log(JSON.stringify(found.slice(0, 12)));
} else if (action === "add") {
  // Asked again here, so a page can name a server but not say what runs.
  const server = (await ask(new URLSearchParams({ search: first, version: "latest" }))).find(
    (s) => s.name === first,
  );
  const start = server && plan(server);
  if (!start) throw new Error("The registry no longer has this one.");
  const given = JSON.parse(second || "{}");
  const flag = start.url ? "--header" : "--env";
  const values = start.needs.flatMap(({ name }) => {
    if (typeof given[name] !== "string" || !given[name]) throw new Error(`It needs ${name}.`);
    return [flag, `${name}=${given[name]}`];
  });
  await add(slug(server.title || first.split("/").at(-1)), [
    ...values,
    ...(start.url ? ["--url", start.url] : ["--", ...start.command]),
  ]);
} else if (action === "own") {
  if (!first.trim() || !second.trim()) throw new Error("Give it a name, and a command or an address.");
  const words = [...second.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]);
  await add(slug(first), /^https?:\/\//.test(second) ? ["--url", second.trim()] : ["--", ...words]);
} else if (action === "remove") {
  const { ok, said } = await pig("remove", first);
  if (!ok) throw new Error(said);
} else throw new Error("Usage: studio-tools shelf|take|list|search|add|own|remove");
