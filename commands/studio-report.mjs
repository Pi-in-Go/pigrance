#!/usr/bin/env node
// Desk reports. Reads one JSON object on stdin.
import { publish } from "./lib/report.mjs";

// Not every agent's shell closes the input after a heredoc: stop when the object is complete or nothing more comes.
async function read() {
  let text = "";
  const quiet = setTimeout(() => process.stdin.destroy(), 5000);
  try {
    for await (const part of process.stdin.setEncoding("utf8")) {
      text += part;
      quiet.refresh();
      try {
        return JSON.parse(text);
      } catch {
        // There is more to come.
      }
    }
  } catch {
    // Closed by the timer.
  }
  return JSON.parse(text);
}
try {
  await publish(await read());
  console.log("Report filed.");
  process.exit();
} catch (e) {
  console.error(`Not filed: ${e.message} Give one JSON object on stdin.`);
  process.exit(1);
}
