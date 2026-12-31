#!/usr/bin/env node
// Record four seconds of a running local game, pressing up to four keys a second apart.
import { setTimeout as delay } from "node:timers/promises";
import { openGame, record } from "./lib/browser.mjs";

const [target, ...keys] = process.argv.slice(2);
const url = new URL(target);
if (
  !["http:", "https:"].includes(url.protocol) ||
  !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
  url.username ||
  url.password
) {
  throw new Error("Provide a loopback game URL without credentials.");
}
const { browser, page } = await openGame(url.href);
try {
  const { recordingPath, still, stop } = await record(page);
  let screenshotPath;
  for (let i = 0; i < 4; i++) {
    if (keys[i]) await page.keyboard.press(keys[i]);
    await delay(700);
    if (i === 2) screenshotPath = await still();
    await delay(300);
  }
  await stop();
  console.log(JSON.stringify({ screenshotPath, recordingPath, playtestUrl: url.href }));
} finally {
  await browser.close();
}
