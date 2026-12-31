#!/usr/bin/env node
// Engines and guides for games.
//   studio-kit                          the overview
//   studio-kit guides | guide <name>    read a guide
//   studio-kit add <game folder> <three|rapier|phaser|impacts|three/addons/...js>...
import { copyFile, mkdir, readdir, readFile, realpath, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const modules = join(import.meta.dirname, "node_modules");
const guides = join(modules, "phaser/skills");
const [command, ...rest] = process.argv.slice(2);

if (!command) console.log(await readFile(join(root, "kit/SKILL.md"), "utf8"));
else if (command === "guides") {
  for (const entry of await readdir(guides, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const text = await readFile(join(guides, entry.name, "SKILL.md"), "utf8");
    const about = /^description: "?(.*?)"?$/m.exec(text)?.[1] ?? "";
    console.log(`${entry.name}: ${about.slice(0, 150)}`);
  }
} else if (command === "guide") {
  if (!/^[\w-]+$/.test(rest[0] ?? "")) throw new Error("Usage: studio-kit guide <name>");
  console.log(await readFile(join(guides, rest[0], "SKILL.md"), "utf8"));
} else if (command === "add") await add(rest);
else throw new Error("Usage: studio-kit [guides | guide <name> | add <game folder> <library>...]");

async function add([folder, ...wanted]) {
  if (!folder || !wanted.length) throw new Error("Usage: studio-kit add <game folder> <library>...");
  await mkdir(folder, { recursive: true });
  const inside = relative(await realpath("."), await realpath(folder));
  if (!inside || inside.startsWith("..") || isAbsolute(inside))
    throw new Error("Choose a game folder in this project.");
  const vendor = join(folder, "vendor");
  const put = async (from, to) => {
    const target = join(vendor, to);
    await mkdir(dirname(target), { recursive: true });
    await copyFile(from, target);
  };
  const map = {},
    notes = [];
  const three = join(modules, "three");
  // An addon comes with every file it imports.
  const addon = async (path, seen = new Set()) => {
    if (seen.has(path)) return;
    seen.add(path);
    const from = join(three, "examples/jsm", path);
    await put(from, join("three/addons", path));
    for (const [, next] of (await readFile(from, "utf8")).matchAll(/from\s+['"](\.{1,2}\/[^'"]+)['"]/g))
      await addon(join(dirname(path), next), seen);
  };
  const engine = async () => {
    for (const file of ["three.module.js", "three.core.js"])
      await put(join(three, "build", file), join("three", file));
    await put(join(three, "LICENSE"), "three/LICENSE");
    map.three = "./vendor/three/three.module.js";
    map["three/addons/"] = "./vendor/three/addons/";
  };
  for (const name of wanted) {
    if (name === "three") await engine();
    else if (/^three\/addons\/[\w/.-]+\.js$/.test(name) && !name.includes("..")) {
      await engine();
      await addon(name.slice("three/addons/".length));
    } else if (name === "rapier") {
      const from = join(modules, "@dimforge/rapier3d-compat");
      await put(join(from, "dist/rapier.mjs"), "rapier/rapier.mjs");
      await put(join(from, "LICENSE"), "rapier/LICENSE");
      map["@dimforge/rapier3d-compat"] = "./vendor/rapier/rapier.mjs";
    } else if (name === "phaser") {
      await put(join(modules, "phaser/dist/phaser.min.js"), "phaser/phaser.min.js");
      await put(join(modules, "phaser/LICENSE.md"), "phaser/LICENSE.md");
      notes.push(
        'Phaser is a global. Before your own script:\n<script src="./vendor/phaser/phaser.min.js"></script>',
      );
    } else if (name === "impacts") {
      await put(join(root, "kit/impacts.js"), "impacts.js");
      notes.push('import { createImpacts, draw2d, meshes } from "./vendor/impacts.js";');
    } else throw new Error(`Unknown library ${name}. Run studio-kit for the list.`);
  }
  // Keep what earlier calls added, so the printed map is always the whole one.
  const file = join(vendor, "importmap.json");
  const imports = { ...(JSON.parse(await readFile(file, "utf8").catch(() => "{}")).imports ?? {}), ...map };
  if (Object.keys(imports).length) {
    await writeFile(file, JSON.stringify({ imports }, null, 2) + "\n");
    notes.unshift(
      `In index.html, before any module script:\n<script type="importmap">\n${JSON.stringify({ imports }, null, 2)}\n</script>`,
    );
  }
  console.log(notes.join("\n\n"));
}
