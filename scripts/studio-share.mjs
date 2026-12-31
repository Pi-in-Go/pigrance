#!/usr/bin/env node
// Let coworkers on a trusted network reach a studio that listens on this computer only, without restarting it.
//   studio-share status <port>                {url, always, addresses: [{address, name}]}
//   studio-share start <port> [address]       pass <address>:8799 on to the studio at 127.0.0.1:<port>
//   studio-share stop
import http from "node:http";
import net from "node:net";
import { fork } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { networkInterfaces } from "node:os";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

const dir = process.env.PIG_CODING_AGENT_DIR;
if (!dir) throw new Error("Run this from the studio.");
const file = join(dir, "share.json");
const [action, port, wanted] = process.argv.slice(2);
const current = async () => JSON.parse(await readFile(file, "utf8").catch(() => "{}"));
const addresses = Object.entries(networkInterfaces()).flatMap(([name, all]) =>
  all.filter((i) => i.family === "IPv4" && !i.internal).map((i) => ({ address: i.address, name })),
);
const alive = (url) =>
  fetch(new URL("/api/health", url), { signal: AbortSignal.timeout(2000) }).then(
    (r) => r.ok,
    () => false,
  );

async function relay() {
  const to = Number(port),
    token = randomUUID();
  // The studio takes every request from here for one from this computer, so check what it would have checked: that
  // the page was asked for by this address, and that no other site is asking. Its owner signs in on this computer only.
  function allowed(req) {
    const here = `${wanted}:${server.address().port}`;
    let path;
    try {
      path = decodeURIComponent(new URL(req.url, "http://x").pathname).toLowerCase();
    } catch {
      return false;
    }
    const { host, origin } = req.headers;
    return host === here && (!origin || origin === `http://${here}`) && !/sign-in\/+owner/.test(path);
  }
  function headers(req) {
    const next = { ...req.headers, host: `127.0.0.1:${to}` };
    if (next.origin) next.origin = `http://127.0.0.1:${to}`;
    for (const name of Object.keys(next))
      if (name === "forwarded" || name.startsWith("x-forwarded-")) delete next[name];
    return next;
  }
  const server = http.createServer((req, res) => {
    if (!allowed(req)) return void res.writeHead(403).end();
    const up = http.request({
      host: "127.0.0.1",
      port: to,
      path: req.url,
      method: req.method,
      headers: headers(req),
    });
    up.on("response", (r) => {
      res.writeHead(r.statusCode, r.headers);
      r.pipe(res);
    });
    up.on("error", () => (res.headersSent ? res.destroy() : res.writeHead(502).end()));
    res.on("close", () => up.destroy());
    req.pipe(up);
  });
  server.on("upgrade", (req, socket, head) => {
    socket.on("error", () => socket.destroy());
    if (!allowed(req)) return void socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
    const up = net.connect(to, "127.0.0.1", () => {
      const lines = Object.entries(headers(req)).map(([k, v]) => `${k}: ${v}`);
      up.write([`GET ${req.url} HTTP/1.1`, ...lines, "", ""].join("\r\n"));
      up.write(head);
      up.pipe(socket).pipe(up);
    });
    up.on("error", () => socket.destroy());
    socket.on("close", () => up.destroy());
    up.on("close", () => socket.destroy());
  });
  const listen = (at) =>
    new Promise((done, fail) => {
      server.once("error", fail);
      server.listen(at, wanted, () => (server.off("error", fail), done()));
    });
  // The same port every time keeps coworkers signed in. Another studio on every address of this computer would lose
  // this one to us without an error, so ask first.
  const taken = await new Promise((done) => {
    const probe = net.connect(8799, wanted, () => (probe.destroy(), done(true)));
    probe.on("error", () => done(false));
  });
  await listen(taken ? 0 : 8799).catch((e) => (e.code === "EADDRINUSE" ? listen(0) : Promise.reject(e)));
  const url = `http://${wanted}:${server.address().port}`;
  await writeFile(file, JSON.stringify({ url, port: to, token }), { mode: 0o600 });
  process.send({ url });
  process.disconnect();
  // End when sharing is turned off or the studio is gone.
  let missed = 0;
  setInterval(async () => {
    const mine = (await current().catch(() => ({}))).token === token;
    missed = (await alive(`http://127.0.0.1:${to}`)) ? 0 : missed + 1;
    if (mine && missed < 4) return;
    if (mine) await rm(file, { force: true });
    process.exit();
  }, 1500);
}

if (process.send) {
  await relay().catch((e) => process.send({ error: e.message }, () => process.exit(1)));
} else if (action === "status") {
  // launch-roam.sh --share leaves a note with `always`: that studio is on the network by itself.
  const share = await current();
  const on = share.port === Number(port) && (await alive(share.url));
  console.log(JSON.stringify({ url: on ? share.url : "", always: on && share.always === true, addresses }));
} else if (action === "start") {
  const address = wanted || addresses[0]?.address;
  if (!addresses.some((a) => a.address === address)) throw new Error("This computer is not on that network.");
  if (!(Number(port) > 0)) throw new Error("Name the studio's port.");
  await rm(file, { force: true });
  await mkdir(dir, { recursive: true });
  // The one before it needs a moment to notice.
  await new Promise((done) => setTimeout(done, 1800));
  const child = fork(import.meta.filename, ["relay", port, address], {
    detached: true,
    stdio: ["ignore", "ignore", "ignore", "ipc"],
  });
  const [{ url, error }] = await once(child, "message");
  if (error) throw new Error(error);
  console.log(JSON.stringify({ url }));
  child.unref();
} else if (action === "stop") await rm(file, { force: true });
else throw new Error("Usage: studio-share status | start <port> [address] | stop");
