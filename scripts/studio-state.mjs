#!/usr/bin/env node
// Merge {"set": {...}} into the workspace's .lumon/studio.json. With {"if": {key: value}}, change nothing and
// exit 3 unless every named key still holds that value, so two open windows can't both take one step.
import { mkdir, open, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

const { set = {}, if: expected = {} } = JSON.parse(process.argv[2]);
const file = ".lumon/studio.json",
  lock = ".lumon/studio.lock";
await mkdir(".lumon", { recursive: true });
for (let i = 0; ; i++) {
  try {
    await (await open(lock, "wx")).close();
    break;
  } catch (e) {
    if (e.code !== "EEXIST" || i > 100) throw e;
    const age = Date.now() - (await stat(lock).catch(() => ({ mtimeMs: Date.now() }))).mtimeMs;
    if (age > 10_000) await rm(lock, { force: true });
    await delay(30);
  }
}
try {
  const data = JSON.parse(await readFile(file, "utf8").catch(() => "{}"));
  for (const [key, value] of Object.entries(expected))
    if (JSON.stringify(data[key] ?? null) !== JSON.stringify(value)) {
      process.exitCode = 3;
      break;
    }
  if (!process.exitCode) {
    Object.assign(data, set);
    for (const key of Object.keys(data)) if (data[key] === null) delete data[key];
    await writeFile(file + ".tmp", JSON.stringify(data, null, 1));
    await rename(file + ".tmp", file);
  }
} finally {
  await rm(lock, { force: true });
}
