// Speech on this computer, with pi-speech by Mario Zechner (github.com/badlogic/pi-roam-voice, MIT): one program that
// hears with Parakeet and speaks with Supertonic. Nothing that is said leaves the computer.
import { createHash, randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { dirname, join } from "node:path";
import { chmod, mkdir, readFile, rename, rm, stat, utimes, writeFile } from "node:fs/promises";
import { state } from "./state.mjs";

export const dir = join(state, "voice");
const models = join(dir, "models"),
  server = join(dir, "server.json"),
  used = join(dir, "used"),
  progress = join(dir, "progress.json");
// His release 0.4.0. Each file runs only when it is the one named here.
const COMMIT = "bc88bd6305ac85f8832a03f42a58d0303408f847";
const files = {
  "darwin-arm64": "d453dadc89a7c6375c1b405c705d358781326834559dc97739a69810ac5b316e",
  "darwin-x64": "b557c1b594c70d5118ae0c2e654418f5b7b9765647a69426a68edd45c54e6dbb",
  "linux-arm64": "89cb9861581cdfd8859e6331fb7aa9924e9b1069bb1d826093f0005a16087fe1",
  "linux-x64": "fc5163a2988e748c1f2409b8748d4c4e334cfbbcbe89bcf8b0206147a4096cec",
};
const system = `${process.platform}-${process.arch}`;
const program = join(dir, `pi-speech-${system}`);
const ready = join(dir, "ready");
const IDLE = 30 * 60_000;
const RATE = 16_000;

const json = async (path) => JSON.parse(await readFile(path, "utf8").catch(() => "{}"));
async function put(path, value) {
  const next = `${path}.${process.pid}`;
  await writeFile(next, JSON.stringify(value), { mode: 0o600 });
  await rename(next, path);
}
function alive(pid) {
  try {
    return pid > 0 && process.kill(pid, 0);
  } catch {
    return false;
  }
}

export async function status() {
  if (!Object.hasOwn(files, system)) return { supported: false, ready: false };
  if ((await readFile(ready, "utf8").catch(() => "")) === COMMIT) return { supported: true, ready: true };
  const { pid, percent, error } = await json(progress);
  return { supported: true, ready: false, downloading: !error && alive(pid), percent, error };
}
// Fetch the program and its models, some 1.2 GB. Files that are there already are kept.
export async function download() {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const say = (now) => put(progress, { pid: process.pid, ...now });
  try {
    await say({ percent: 0 });
    const right = (data) => createHash("sha256").update(data).digest("hex") === files[system];
    if (!right(await readFile(program).catch(() => ""))) {
      const at = `https://raw.githubusercontent.com/badlogic/pi-roam-voice/${COMMIT}/bin/pi-speech-${system}`;
      const data = Buffer.from(await (await fetch(at)).arrayBuffer());
      if (!right(data)) throw new Error("The speech program did not arrive whole. Try again.");
      await writeFile(program, data);
    }
    await chmod(program, 0o755);
    const child = spawn(program, ["download", "--data", models], { stdio: ["ignore", "pipe", "pipe"] });
    let last = "";
    for (const out of [child.stdout, child.stderr])
      createInterface({ input: out }).on("line", (line) => {
        last = line;
        const percent = /^(\d+)%/.exec(line)?.[1];
        if (percent) void say({ percent: Number(percent) });
      });
    const code = await new Promise((done) => child.on("close", done).on("error", () => done(1)));
    if (code !== 0) throw new Error(last || "The download stopped. Try again.");
    await writeFile(ready, COMMIT);
    await rm(progress, { force: true });
  } catch (e) {
    await say({ error: e.message });
    process.exitCode = 1;
  }
}

// Runs in the background while voice is in use, and for half an hour after.
export async function serve() {
  const token = randomBytes(24).toString("hex");
  const child = spawn(program, ["serve", "--data", models, "--with-parent"], {
    env: { PATH: process.env.PATH, HOME: process.env.HOME, VOICE_TOKEN: token, HOST: "127.0.0.1", PORT: "0" },
    stdio: ["pipe", "pipe", "ignore"],
  });
  child.on("close", () => process.exit(1));
  createInterface({ input: child.stdout }).once("line", (line) =>
    put(server, { port: JSON.parse(line).listening, token, pid: process.pid }),
  );
  await writeFile(used, "");
  setInterval(async () => {
    const mine = (await json(server)).token === token;
    const at = (await stat(used).catch(() => null))?.mtimeMs ?? 0;
    if (mine && Date.now() - at < IDLE) return;
    if (mine) await rm(server, { force: true });
    child.stdin.end();
    process.exit();
  }, 30_000);
}
async function answers({ port }) {
  if (!port) return false;
  const url = `http://127.0.0.1:${port}/health`;
  return fetch(url, { signal: AbortSignal.timeout(1000) }).then(
    (r) => r.ok,
    () => false,
  );
}
export async function engine() {
  if (!(await status()).ready) throw new Error("Voice is not set up on this computer yet.");
  let at = await json(server);
  if (!(await answers(at))) {
    await rm(server, { force: true });
    const start = join(dirname(import.meta.dirname), "studio-voice.mjs");
    spawn(process.execPath, [start, "serve"], { detached: true, stdio: "ignore" }).unref();
    const end = Date.now() + 15_000;
    do {
      if (Date.now() > end) throw new Error("The speech program did not start.");
      await new Promise((done) => setTimeout(done, 50));
      at = await json(server);
    } while (!(await answers(at)));
  }
  await utimes(used, new Date(), new Date()).catch(() => {});
  return { at: `127.0.0.1:${at.port}`, headers: { Authorization: `Bearer ${at.token}` } };
}

// What was said in 16-bit mono sound at 16 kHz, or "".
export async function hear(sound) {
  const { at, headers } = await engine();
  const socket = new WebSocket(`ws://${at}/listen?silence=2`, { headers });
  const said = [];
  return new Promise((done, fail) => {
    let open = 0,
      quiet;
    const finish = () => {
      clearTimeout(quiet);
      clearTimeout(late);
      socket.close();
      done(said.join(" ").trim());
    };
    // No word at all ends here. A cold start loads the models first, which takes a second or two.
    const wait = (ms) => {
      clearTimeout(quiet);
      quiet = setTimeout(finish, ms);
    };
    const late = setTimeout(
      () => (socket.close(), fail(new Error("The speech program did not answer."))),
      25_000,
    );
    socket.onerror = () => (
      clearTimeout(quiet),
      clearTimeout(late),
      fail(new Error("The speech program stopped."))
    );
    socket.onopen = () => {
      // The pause after the last word tells it that this was all.
      const all = Buffer.concat([sound, Buffer.alloc(RATE * 2 * 2.5)]);
      for (let i = 0; i < all.length; i += RATE) socket.send(all.subarray(i, i + RATE));
      wait(4000);
    };
    socket.onmessage = ({ data }) => {
      const { type, text } = JSON.parse(data);
      if (type === "speech_start") (open++, clearTimeout(quiet));
      if (type !== "final") return;
      if (text) said.push(text);
      if (--open <= 0) wait(150);
    };
  });
}
// A WAV file of somebody saying this. Voices: F1 to F5 and M1 to M5.
export async function say(text, voice = "F1") {
  if (!/^[FM][1-5]$/.test(voice)) throw new Error("No such voice.");
  const { at, headers } = await engine();
  const res = await fetch(`http://${at}/speak`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ text: text.slice(0, 1200), voice: `supertonic-${voice}` }),
  });
  if (!res.ok) throw new Error("The speech program could not say that.");
  return Buffer.from(await res.arrayBuffer());
}
