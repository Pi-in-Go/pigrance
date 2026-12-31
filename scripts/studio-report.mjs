#!/usr/bin/env node
// Desk reports for harnesses without the studio_report tool. Reads one JSON object on stdin.
import { text } from "node:stream/consumers";
import { publish } from "./lib/report.mjs";

const report = JSON.parse(await text(process.stdin));
for (const key of ["agentName", "role", "status", "summary"])
  if (typeof report[key] !== "string" || !report[key].trim()) throw new Error(`Missing ${key}.`);
publish(report);
console.log("Report filed.");
