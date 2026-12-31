#!/usr/bin/env node
// Desk reports. Reads one JSON object on stdin.
import { text } from "node:stream/consumers";
import { publish } from "./lib/report.mjs";

await publish(JSON.parse(await text(process.stdin)));
console.log("Report filed.");
