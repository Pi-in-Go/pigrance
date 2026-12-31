#!/usr/bin/env node
// Play a game through its playtest.json with real input and judge it by the game's own state. Then press
// random keys: the rules in its "always" steps must hold whatever a player does.
//   STUDIO_SEED=<number> repeats the random keys of an earlier run
//   studio-test <game folder>                     run and print the result, exit 1 on failure
//   studio-test --background <token> <folder>     return at once, write .lumon/playtests/<token>.json
import { spawn } from "node:child_process";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { serve } from "./lib/serve.mjs";
import { openGame, record } from "./lib/browser.mjs";

const LIMIT = 90_000,
  MASH = 12_000;
const args = process.argv.slice(2);
const token = args[0] === "--background" || args[0] === "--write" ? args[1] : "";
const folder = args[token ? 2 : 0];
if (!folder) throw new Error("Usage: studio-test <game folder>");
if (token && !/^[\w-]+$/.test(token)) throw new Error("Invalid token.");
if (args[0] === "--background") {
  spawn(process.execPath, [import.meta.filename, "--write", token, folder], {
    detached: true,
    stdio: "ignore",
  }).unref();
  process.exit(0);
}

const failures = [];
const seen = new Set();
const result = { passed: false, failures, folder };

// Tests read a copy of window.game, so a step can look at the game but never change it.
// Wait inside the page, frame by frame, until a pilot wants other keys or is done. Asking from out here
// would make it react several times slower than a person.
const decide = (page, { pilot, until }, held) =>
  page.evaluate(
    ([pilot, until, held]) =>
      new Promise((resolve, reject) => {
        const wanted = new Function("game", `return (${pilot})`),
          done = new Function("game", `return (${until ?? "false"})`);
        const end = performance.now() + 1000;
        const look = () => {
          try {
            const game = JSON.parse(JSON.stringify(window.game ?? null));
            if (done(game)) return resolve({ over: true });
            const keys = [wanted(game)].flat().filter(Boolean);
            if (keys.length !== held.length || keys.some((key) => !held.includes(key)))
              return resolve({ over: false, keys });
            if (performance.now() > end) return resolve({ over: false });
            requestAnimationFrame(look);
          } catch (e) {
            reject(e);
          }
        };
        look();
      }),
    [pilot, until, held],
  );
const rules = [];
const states = ["title", "playing", "won", "lost"];
async function checkRules(page, when) {
  const broken = await page.evaluate(
    ([rules, states]) => {
      const live = window.game;
      const bad = [];
      const numbers = (value, path) => {
        if (typeof value === "number" && !Number.isFinite(value)) bad.push(`${path} is ${value}`);
        else if (value && typeof value === "object")
          for (const [key, next] of Object.entries(value)) numbers(next, `${path}.${key}`);
      };
      numbers(live, "game");
      if (bad.length) return bad.slice(0, 3);
      if (!states.includes(live?.state)) return [`game.state is ${JSON.stringify(live?.state)}`];
      const game = JSON.parse(JSON.stringify(live));
      return rules
        .filter((rule) => !new Function("game", `return (${rule})`)(game))
        .map((rule) => `not always true: ${rule}`);
    },
    [rules, states],
  );
  for (const text of broken) if (!failures.some((f) => f.startsWith(text))) failures.push(`${text}. ${when}`);
  return !broken.length;
}
// Tap and hold the keys the playtest uses, in an order nobody planned, through wins, losses and restarts.
async function mash(page, keys) {
  const seed = Number(process.env.STUDIO_SEED) || Math.floor(Math.random() * 1e9);
  result.seed = seed;
  let n = seed;
  const random = () => {
    n = (n + 0x6d2b79f5) | 0;
    let t = Math.imul(n ^ (n >>> 15), 1 | n);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const held = new Set(),
    recent = [];
  const end = performance.now() + MASH;
  while (performance.now() < end) {
    const key = keys[Math.floor(random() * keys.length)];
    const release = held.has(key);
    await page.keyboard[release ? "up" : "down"](key);
    held[release ? "delete" : "add"](key);
    recent.push((release ? "-" : "+") + key);
    await delay(20 + random() * 180);
    const { state } = await read(page);
    if (state) seen.add(state);
    const when = `Random keys, STUDIO_SEED=${seed}, last inputs ${recent.slice(-12).join(" ")}.`;
    if (!(await checkRules(page, when))) break;
  }
  for (const key of held) await page.keyboard.up(key);
}
const read = (page, expression) =>
  page.evaluate((source) => {
    const game = JSON.parse(JSON.stringify(window.game ?? null));
    return { state: game?.state, value: source ? new Function("game", `return (${source})`)(game) : game };
  }, expression);

async function play(page, still, steps) {
  const deadline = performance.now() + LIMIT;
  const held = new Set();
  let inputs = 0,
    checks = 0;
  const look = async (expression) => {
    if (performance.now() > deadline)
      throw new Error(`The playtest took longer than ${LIMIT / 1000} seconds.`);
    const { state, value } = await read(page, expression);
    if (state) seen.add(state);
    return value;
  };
  const hold = async (keys) => {
    for (const key of held)
      if (!keys.includes(key)) {
        await page.keyboard.up(key);
        held.delete(key);
      }
    for (const key of keys)
      if (!held.has(key)) {
        await page.keyboard.down(key);
        held.add(key);
      }
  };
  for (const [index, step] of steps.entries()) {
    const label = `Step ${index + 1} ${JSON.stringify(step).slice(0, 220)}`;
    const until = async (ms, act) => {
      const end = performance.now() + Math.min(ms ?? 5000, 60_000);
      while (!(await look(step.until))) {
        if (performance.now() > end) {
          failures.push(`${label}: never became true. game = ${JSON.stringify(await look()).slice(0, 700)}`);
          return;
        }
        await act?.();
        await delay(33);
      }
    };
    try {
      if (step.press) {
        inputs++;
        await page.keyboard.press(step.press, { delay: 60 });
      } else if (step.hold) {
        inputs++;
        await hold([step.hold].flat());
        await delay(step.ms ?? 300);
        await hold([]);
      } else if (step.click) {
        inputs++;
        await page.mouse.click(...step.click);
      } else if (step.pilot) {
        inputs++;
        const end = performance.now() + Math.min(step.ms ?? 20_000, 60_000);
        for (let over = false; !over; ) {
          if (performance.now() > end) {
            failures.push(
              `${label}: never became true. game = ${JSON.stringify(await look()).slice(0, 700)}`,
            );
            break;
          }
          await look();
          const next = await decide(page, step, [...held]);
          over = next.over;
          if (next.keys) await hold(next.keys);
        }
        await hold([]);
      } else if (step.always) rules.push(step.always);
      else if (step.until) await until(step.ms);
      else if (step.wait) await delay(step.wait);
      else if (step.shot) result.screenshotPath = await still();
      else if (step.expect) {
        checks++;
        if (!(await look(step.expect)))
          failures.push(`${label}: false. game = ${JSON.stringify(await look()).slice(0, 700)}`);
      } else failures.push(`${label}: unknown step.`);
      await look();
      await checkRules(page, `After ${label}.`);
    } catch (e) {
      failures.push(`${label}: ${e.message.split("\n")[0]}`);
      if (performance.now() > deadline) break;
    }
  }
  await hold([]);
  if (!inputs) failures.push("The playtest never presses anything.");
  if (checks < 3) failures.push("The playtest needs at least three expect steps.");
  if (!seen.has("playing")) failures.push('game.state was never "playing".');
  if (!seen.has("won") && !seen.has("lost")) failures.push('The game never reached "won" or "lost".');
}

let site, game;
try {
  site = await serve(folder);
  const steps = JSON.parse(await readFile(join(folder, "playtest.json"), "utf8"));
  if (!Array.isArray(steps)) throw new Error("playtest.json must be an array of steps.");
  game = await openGame(site.url);
  const { page, errors } = game;
  await page
    .waitForFunction(() => window.game?.state, null, { timeout: 8000 })
    .catch(() => {
      throw new Error("window.game.state is missing.");
    });
  const frames = page.evaluate(
    () =>
      new Promise((done) => {
        const start = performance.now();
        let count = 0;
        const next = () =>
          ++count && performance.now() - start < 4000 ? requestAnimationFrame(next) : done(count / 4);
        next();
      }),
  );
  const recording = await record(page);
  try {
    await play(page, recording.still, steps);
    result.screenshotPath ??= await recording.still();
    const keys = new Set(["Enter"]);
    for (const step of steps) for (const key of [step.press, step.hold].flat()) if (key) keys.add(key);
    // A pilot names its keys inside an expression.
    for (const { pilot } of steps)
      for (const [, key] of (pilot ?? "").matchAll(
        /["'](Arrow\w+|Key[A-Z]|Space|Enter|Shift\w*|[a-z0-9])["']/g,
      ))
        keys.add(key);
    if (!failures.length) await mash(page, [...keys]);
    result.framesPerSecond = Math.round(await frames);
    result.finalGame = (await read(page)).value;
  } finally {
    await recording.stop();
    result.recordingPath = recording.recordingPath;
  }
  failures.push(...errors);
} catch (e) {
  failures.push(e.message.split("\n")[0]);
} finally {
  await game?.browser.close();
  site?.close();
}
result.states = [...seen];
result.passed = failures.length === 0;
if (token) {
  const dir = ".lumon/playtests";
  await mkdir(dir, { recursive: true });
  await writeFile(`${dir}/.${token}`, JSON.stringify(result));
  await rename(`${dir}/.${token}`, `${dir}/${token}.json`);
} else console.log(JSON.stringify(result, null, 2));
process.exit(result.passed ? 0 : 1);
