import { chromium } from "playwright-core";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { once } from "node:events";
import { mkdir, readdir, readFile, rm, stat } from "node:fs/promises";
import { randomUUID } from "node:crypto";

const FPS = 15,
  KEEP = 60;

// Workers test many times an hour. Keep the newest captures and those a report or a game still shows.
async function tidy(dir) {
  const files = await Promise.all(
    (await readdir(dir)).map(async (name) => ({
      name,
      at: (await stat(`${dir}/${name}`).catch(() => null))?.mtimeMs,
    })),
  );
  const old = files
    .filter((f) => f.at)
    .sort((a, b) => b.at - a.at)
    .slice(KEEP);
  if (!old.length) return;
  const reports = (await readdir(".lumon/reports").catch(() => [])).map((name) => `.lumon/reports/${name}`);
  const shown = await Promise.all(
    [...reports, ".lumon/studio.json"].map((path) => readFile(path, "utf8").catch(() => "")),
  );
  for (const { name } of old)
    if (!shown.some((text) => text.includes(name))) await rm(`${dir}/${name}`, { force: true });
}

// A stopped worker is killed with everything it started, except for the browser, which would then run for ever. So each
// carries the process it belongs to, and whoever starts the next one ends those left alone.
const MINE = "--pigrance-process=";
export async function launch() {
  const { stdout } = await promisify(execFile)("ps", ["-axo", "pid=,args="], { maxBuffer: 1 << 26 }).catch(
    () => ({ stdout: "" }),
  );
  for (const line of stdout.split("\n")) {
    const [, pid, owner] = new RegExp(`^\\s*(\\d+) .*${MINE}(\\d+)`).exec(line) ?? [];
    if (!pid) continue;
    try {
      process.kill(Number(owner), 0);
    } catch (e) {
      if (e.code === "ESRCH")
        try {
          process.kill(Number(pid), "SIGKILL");
        } catch {
          // It went with the one before.
        }
    }
  }
  return chromium.launch({ channel: "chrome", headless: true, args: [MINE + process.pid] });
}

// Open a game in a fresh browser that can reach nothing but the game's own origin.
export async function openGame(url) {
  const { origin } = new URL(url);
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 960, height: 540 }, serviceWorkers: "block" });
    const errors = [];
    const problem = (text) => {
      if (errors.length < 12 && !errors.includes(text)) errors.push(text.slice(0, 400));
    };
    page.on("pageerror", (e) => problem(`Page error: ${e.stack || e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error" && !m.text().startsWith("Failed to load resource"))
        problem(`Console error: ${m.text()}`);
    });
    page.on("response", (r) => {
      const { pathname } = new URL(r.url());
      if (r.status() >= 400 && pathname !== "/favicon.ico") problem(`${r.status()} for ${pathname}`);
    });
    await page.route("**/*", (route) => {
      const target = new URL(route.request().url());
      if (target.origin === origin || ["data:", "blob:"].includes(target.protocol)) return route.continue();
      problem(`Blocked outside request: ${target.origin}`);
      return route.abort();
    });
    const response = await page.goto(url, { waitUntil: "load", timeout: 12000 });
    if (!response?.ok()) throw new Error(`Game returned ${response?.status()}`);
    await page.evaluate(() => document.fonts.ready);
    return { browser, page, errors };
  } catch (e) {
    await browser.close();
    throw e;
  }
}

// Record what the page shows until stop(). Frames are sampled at a fixed rate, so playback speed is real.
export async function record(page) {
  const dir = ".lumon/captures";
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await tidy(dir);
  const name = `${dir}/${randomUUID()}`;
  const recordingPath = `${name}.mp4`;
  let frame = await page.screenshot({ type: "jpeg", quality: 85 });
  const cast = await page.context().newCDPSession(page);
  cast.on("Page.screencastFrame", ({ data, sessionId }) => {
    frame = Buffer.from(data, "base64");
    cast.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });
  await cast.send("Page.startScreencast", { format: "jpeg", quality: 85, maxWidth: 960, maxHeight: 540 });
  const input = ["-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "pipe:0"];
  const output = [
    "-an",
    "-vf",
    "scale=960:540",
    "-pix_fmt",
    "yuv420p",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
  ];
  const encoder = spawn(
    "ffmpeg",
    ["-loglevel", "error", ...input, ...output, "-movflags", "+faststart", recordingPath],
    {
      stdio: ["pipe", "ignore", "inherit"],
    },
  );
  const done = once(encoder, "close");
  await once(encoder, "spawn");
  const start = performance.now();
  let written = 0;
  function write() {
    const due = Math.floor(((performance.now() - start) / 1000) * FPS) + 1;
    for (; written < due; written++) encoder.stdin.write(frame);
  }
  const timer = setInterval(write, 1000 / FPS);
  return {
    recordingPath,
    async still() {
      const path = `${dir}/${randomUUID()}.png`;
      await page.screenshot({ path });
      return path;
    },
    async stop() {
      clearInterval(timer);
      write();
      encoder.stdin.end();
      const [code] = await done;
      if (code !== 0) throw new Error(`ffmpeg exited with ${code}`);
      if ((await stat(recordingPath)).size > 32 * 1024 * 1024)
        throw new Error("Recording exceeds the Roam 32 MiB file limit.");
    },
  };
}
