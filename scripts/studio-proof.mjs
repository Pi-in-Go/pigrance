#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { publish } from "./lib/report.mjs";

const { agentName, role, studio, url } = JSON.parse(process.argv[2]);
if (!agentName || !role || !url) throw new Error("Missing desk name, role or local URL.");
const media = JSON.parse(execFileSync("studio-capture", [url], { encoding: "utf8", timeout: 30000 }));
publish({
  agentName,
  role,
  studio,
  status: "review",
  summary: "Four-second browser capture. No controls were pressed.",
  ...media,
});
console.log(JSON.stringify(media));
