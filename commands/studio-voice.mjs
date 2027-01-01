#!/usr/bin/env node
// Hear and speak, on this computer alone.
//   studio-voice status              {supported, ready, downloading, percent, error}
//   studio-voice setup               fetch the speech program and its models in the background
//   studio-voice warm                start it, so the first words are quick
//   studio-voice hear <file>         what is said in this upload of the page, which is deleted
//   studio-voice say <voice> <text>  make a sound file and print its path
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { basename, join } from "node:path";
import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import * as voice from "./lib/voice.mjs";

const [action, first = "", ...rest] = process.argv.slice(2);
if (action === "status") console.log(JSON.stringify(await voice.status()));
else if (action === "setup") {
  if (!(await voice.status()).downloading)
    spawn(process.execPath, [import.meta.filename, "download"], { detached: true, stdio: "ignore" }).unref();
} else if (action === "download") await voice.download();
else if (action === "serve") await voice.serve();
else if (action === "warm") await voice.engine();
else if (action === "hear") {
  if (!/^att-[0-9a-f]+-voice\.pcm$/.test(basename(first))) throw new Error("Not a recording of the studio.");
  const sound = await readFile(first);
  await rm(first);
  console.log(JSON.stringify({ text: await voice.hear(sound) }));
} else if (action === "say") {
  const dir = ".lumon/voice";
  await mkdir(dir, { recursive: true });
  const path = join(dir, `${randomUUID()}.wav`);
  await writeFile(path, await voice.say(rest.join(" "), first));
  for (const name of await readdir(dir)) {
    const old = join(dir, name);
    if (Date.now() - ((await stat(old).catch(() => null))?.mtimeMs ?? 0) > 120_000)
      await rm(old, { force: true });
  }
  console.log(path);
} else throw new Error("Usage: studio-voice status|setup|warm|hear|say");
