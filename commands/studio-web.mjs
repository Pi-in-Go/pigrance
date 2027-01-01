#!/usr/bin/env node
// The web for every worker, whatever it runs on. No account is needed.
//   studio-web search <question>                      pages with what they say about it
//   studio-web read <address> [what to look for]      one page as text
//   studio-web look <address>                         a picture of a page, to see how something looks
//   studio-web assets <sound|picture|model|texture> <words>   free files for games, all CC0 or public domain
//   studio-web get <id> <game folder>                 put one of those in the game and note where it is from
//   studio-web found <research id>                    hand in research, as JSON on stdin: {short, ideas: [{title, why, link, do, craft}]}
import { mkdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { dirname, extname, isAbsolute, join, relative, resolve } from "node:path";
import { read } from "./lib/input.mjs";

const LARGEST = 25_000_000;
const [action, first = "", ...rest] = process.argv.slice(2);
const more = rest.join(" ");
const agent = { "User-Agent": "Pigrance/1.0 (github.com/Pi-in-Go/pigrance)" };
async function load(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: { ...agent, ...options.headers },
    signal: AbortSignal.timeout(25_000),
  }).catch(() => null);
  if (!res?.ok)
    throw new Error(
      `${new URL(url).host} did not answer${res ? ` (${res.status})` : ""}. Try again, or go on without it.`,
    );
  return res;
}
const json = async (url) => (await load(url)).json();
// Exa's public MCP server searches and reads pages without a key.
async function exa(name, args) {
  const res = await load("https://mcp.exa.ai/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  const body = await res.text();
  const { result, error } = JSON.parse(/^data: (.*)$/m.exec(body)?.[1] ?? body);
  const said = result?.content?.map((c) => c.text ?? "").join("\n") ?? "";
  if (error || result?.isError || !said) throw new Error(error?.message ?? (said || "Nothing came back."));
  return said;
}
const page = (raw) => {
  const url = new URL(/^https?:/.test(raw) ? raw : `https://${raw}`);
  if (!/^https?:$/.test(url.protocol)) throw new Error("Give a web address.");
  return url.href;
};

// Each finds [{id, title, by, about, from}] and can list the files behind an id as [{url, path}].
const openverse = (kind, about) => ({
  async find(words) {
    const q = new URLSearchParams({ q: words, license: "cc0,pdm", page_size: "12" });
    const { results } = await json(`https://api.openverse.org/v1/${kind}/?${q}`);
    return results.map((r) => ({
      id: r.id,
      title: r.title,
      by: r.creator ?? "",
      about: about(r),
      from: r.foreign_landing_url,
    }));
  },
  async files(id) {
    const r = await json(`https://api.openverse.org/v1/${kind}/${id}/`);
    if (!["cc0", "pdm"].includes(r.license)) throw new Error("That one is not free to use.");
    const end =
      { jpeg: "jpg" }[r.filetype] ?? r.filetype ?? (extname(new URL(r.url).pathname).slice(1) || "jpg");
    return {
      title: r.title,
      by: r.creator ?? "",
      from: r.foreign_landing_url,
      license: r.license === "cc0" ? "CC0" : "Public domain",
      files: [{ url: r.url, path: `${slug(r.title)}.${end}` }],
    };
  },
});
const haven = (type, pick) => ({
  async find(words) {
    const all = Object.entries(await json(`https://api.polyhaven.com/assets?t=${type}`));
    const wanted = words.toLowerCase().match(/[a-z0-9]+/g) ?? [];
    const score = (a) =>
      wanted.filter((w) => `${a.name} ${a.categories} ${a.tags}`.toLowerCase().includes(w.replace(/s$/, "")))
        .length;
    return all
      .map(([id, a]) => ({
        id,
        title: a.name,
        by: Object.keys(a.authors ?? {}).join(", "),
        about: a.categories.join(", "),
        from: `https://polyhaven.com/a/${id}`,
        score: score(a),
      }))
      .filter((a) => a.score)
      .sort((a, b) => b.score - a.score)
      .slice(0, 12);
  },
  async files(id) {
    const [about, all] = await Promise.all([
      json(`https://api.polyhaven.com/info/${id}`),
      json(`https://api.polyhaven.com/files/${id}`),
    ]);
    return {
      title: about.name,
      by: Object.keys(about.authors ?? {}).join(", "),
      from: `https://polyhaven.com/a/${id}`,
      license: "CC0",
      files: pick(all, id),
    };
  },
});
const kinds = {
  sound: openverse("audio", (r) => `${((r.duration ?? 0) / 1000).toFixed(1)} seconds, ${r.filetype}`),
  picture: openverse("images", (r) => `${r.width} x ${r.height}`),
  model: haven("models", (all) => {
    const { url, include } = all.gltf["1k"].gltf;
    return [
      { url, path: url.split("/").at(-1) },
      ...Object.entries(include ?? {}).map(([path, f]) => ({ url: f.url, path })),
    ];
  }),
  texture: haven("textures", (all, id) =>
    ["Diffuse", "nor_gl", "Rough"].flatMap((map) =>
      all[map]?.["1k"]?.jpg ? [{ url: all[map]["1k"].jpg.url, path: `${id}_${map}.jpg` }] : [],
    ),
  ),
};
const slug = (name) =>
  name
    .toLowerCase()
    .replace(/\.\w{2,4}$/, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "file";

async function get(asked, folder) {
  const [kind, id] = asked.split(":");
  if (!Object.hasOwn(kinds, kind) || !/^[\w-]+$/.test(id ?? "") || !folder)
    throw new Error("Usage: studio-web get <id from assets> <game folder>");
  const inside = relative(await realpath("."), await realpath(folder));
  if (!inside || inside.startsWith("..") || isAbsolute(inside))
    throw new Error("Choose a game folder in this project.");
  const { title, by, from, license, files } = await kinds[kind].files(id);
  const home = kind === "model" ? join(folder, "assets", slug(title)) : join(folder, "assets");
  let size = 0;
  const made = [];
  for (const { url, path } of files) {
    const to = resolve(home, path);
    if (relative(resolve(home), to).startsWith(".."))
      throw new Error("That file wants to go somewhere else.");
    const data = Buffer.from(await (await load(url)).arrayBuffer());
    if ((size += data.length) > LARGEST)
      throw new Error("That is too big for a game in a browser. Take another.");
    await mkdir(dirname(to), { recursive: true });
    await writeFile(to, data);
    made.push(join(home, path));
  }
  const credits = join(folder, "CREDITS.md");
  const before = await readFile(credits, "utf8").catch(() => "# Made by others\n\n");
  const line = `- ${title}${by ? ` by ${by}` : ""}, ${license}, ${from}\n`;
  if (!before.includes(line)) await writeFile(credits, before + line);
  console.log(
    `${made.join("\n")}\n${Math.ceil(size / 1024)} KB. Noted in ${credits}. Load files by a path relative to index.html.`,
  );
}
async function look(address) {
  const { launch } = await import("./lib/browser.mjs");
  const browser = await launch();
  try {
    const tab = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await tab.goto(page(address), { waitUntil: "load", timeout: 20_000 }).catch((e) => {
      if (!/Timeout/.test(e.message)) throw new Error("The page did not open.");
    });
    await tab.waitForTimeout(1200);
    await mkdir(".lumon/captures", { recursive: true, mode: 0o700 });
    const path = `.lumon/captures/${randomUUID()}.png`;
    await tab.screenshot({ path });
    console.log(path);
  } finally {
    await browser.close();
  }
}
async function found(id) {
  if (!/^[0-9a-f]{32}$/.test(id)) throw new Error("Use the research id from your task.");
  const said = await read();
  const words = (value, max) => (typeof value === "string" ? value.trim().slice(0, max) : "");
  const short = words(said.short, 600);
  if (!short) throw new Error("`short` is missing: what you found, in two or three sentences.");
  const ideas = (Array.isArray(said.ideas) ? said.ideas : []).slice(0, 6).flatMap((i) => {
    const title = words(i?.title, 80);
    const link = /^https?:\/\/\S+$/.test(i?.link ?? "") ? i.link.slice(0, 500) : "";
    const craft = ["art", "sound", "levels", "play", "words"].includes(i.craft) ? i.craft : "";
    return title ? [{ title, why: words(i.why, 400), link, do: words(i.do, 800), craft }] : [];
  });
  await mkdir(".lumon/research", { recursive: true });
  await writeFile(`.lumon/research/.${id}`, JSON.stringify({ short, ideas }));
  await rename(`.lumon/research/.${id}`, `.lumon/research/${id}.json`);
  console.log("Handed in.");
}

const needs = (value) => {
  if (!value.trim()) throw new Error("Usage: studio-web search|read|look|assets|get|found …");
  return value.trim();
};
try {
  if (action === "search")
    console.log(await exa("web_search_exa", { query: needs(`${first} ${more}`), numResults: 6 }));
  else if (action === "read")
    console.log(
      await exa("web_fetch_exa", {
        urls: [page(needs(first))],
        maxCharacters: 14_000,
        ...(more && { query: more }),
      }),
    );
  else if (action === "look") await look(needs(first));
  else if (action === "assets") {
    if (!Object.hasOwn(kinds, first))
      throw new Error("Usage: studio-web assets <sound|picture|model|texture> <words>");
    const all = await kinds[first].find(needs(more));
    console.log(
      all.length
        ? all
            .map((a) => `${first}:${a.id}\n  ${a.title}${a.by ? ` by ${a.by}` : ""}. ${a.about}. ${a.from}`)
            .join("\n")
        : "Nothing like that. Try other words.",
    );
    if (all.length)
      console.log("\nAll free to use. Take one with: .lumon/bin/studio-web get <id> <game folder>");
  } else if (action === "get") await get(first, more);
  else if (action === "found") {
    await found(first);
    // The input may still be open.
    process.exit();
  } else needs("");
} catch (e) {
  console.error(`Error: ${e.message}`);
  process.exit(1);
}
