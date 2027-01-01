#!/usr/bin/env node
// Desk reports. Reads one JSON object on stdin.
import { read } from "./lib/input.mjs";
import { publish } from "./lib/report.mjs";

try {
  await publish(await read());
  console.log("Report filed.");
  process.exit();
} catch (e) {
  console.error(`Not filed: ${e.message} Give one JSON object on stdin.`);
  process.exit(1);
}
