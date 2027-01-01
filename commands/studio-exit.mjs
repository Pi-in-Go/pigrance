#!/usr/bin/env node
// What somebody who leaves wants the next one to know.
//   studio-exit <worker id>    reads {lessons: [{for: "game"|"craft"|"all", text}], handover} on stdin
import { mkdir, rename, writeFile } from "node:fs/promises";
import { read } from "./lib/input.mjs";

const [id = ""] = process.argv.slice(2);
try {
  if (!/^[\w-]{1,40}$/.test(id)) throw new Error("Use the id from your task.");
  const said = await read();
  const words = (value, max) =>
    typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const lessons = (Array.isArray(said.lessons) ? said.lessons : []).slice(0, 3).flatMap((l) => {
    const text = words(l?.text, 320);
    return text ? [{ for: ["game", "all"].includes(l.for) ? l.for : "craft", text }] : [];
  });
  await mkdir(".lumon/exits", { recursive: true });
  await writeFile(`.lumon/exits/.${id}`, JSON.stringify({ lessons, handover: words(said.handover, 400) }));
  await rename(`.lumon/exits/.${id}`, `.lumon/exits/${id}.json`);
  console.log("Thank you, and goodbye.");
  process.exit();
} catch (e) {
  console.error(`Error: ${e.message}`);
  process.exit(1);
}
