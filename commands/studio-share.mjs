#!/usr/bin/env node
// Let coworkers on a trusted network reach a studio that listens on this computer only, without restarting it.
// Over https with a certificate made here: browsers give a page the microphone only then. They warn once about it.
//   studio-share status <port>                {url, addresses: [{address, name}]}
//   studio-share start <port> [address]       pass https://<address>:8799 on to the studio at 127.0.0.1:<port>
//   studio-share stop <port>
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { execFile, fork } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID, X509Certificate } from "node:crypto";
import { once } from "node:events";
import { networkInterfaces } from "node:os";
import { chmod, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { state } from "./lib/state.mjs";
import * as voice from "./lib/voice.mjs";

const [action, port, wanted] = process.argv.slice(2);
if (!(Number(port) > 0)) throw new Error("Usage: studio-share status|start|stop <port> [address]");
const file = join(state, `share-${Number(port)}.json`);
const current = async () => JSON.parse(await readFile(file, "utf8").catch(() => "{}"));
const addresses = Object.entries(networkInterfaces()).flatMap(([name, all]) =>
  all.filter((i) => i.family === "IPv4" && !i.internal).map((i) => ({ address: i.address, name })),
);
const alive = (to) =>
  fetch(`http://127.0.0.1:${to}/api/health`, { signal: AbortSignal.timeout(2000) }).then(
    (r) => r.ok,
    () => false,
  );
const open = (port, host) =>
  new Promise((done) => {
    const probe = net.connect(port, host, () => (probe.destroy(), done(true)));
    probe.on("error", () => done(false));
    probe.setTimeout(2000, () => (probe.destroy(), done(false)));
  });
// Kept, so a browser that accepted it once does not ask again.
async function certificate() {
  const base = join(state, `tls-${wanted}`),
    key = `${base}.key`,
    cert = `${base}.crt`;
  const read = () => Promise.all([readFile(key), readFile(cert)]).then(([key, cert]) => ({ key, cert }));
  const made = await read().catch(() => null);
  if (made && new X509Certificate(made.cert).validToDate > new Date(Date.now() + 7 * 86_400_000)) return made;
  const args = [
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-sha256",
    "-days",
    "397",
    "-subj",
    "/CN=Pigrance",
  ];
  const names = ["-addext", `subjectAltName=IP:${wanted}`, "-addext", "extendedKeyUsage=serverAuth"];
  await promisify(execFile)("openssl", [...args, ...names, "-keyout", key, "-out", cert]);
  await chmod(key, 0o600);
  return read();
}
// A coworker's browser can't run commands, so it asks here to be heard and spoken to.
async function talk(req, res, path) {
  const reply = (code, body, type = "application/json") =>
    res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store" }).end(body);
  const signedIn = await fetch(`http://127.0.0.1:${Number(port)}/_p4/signed-in`, {
    headers: { authorization: req.headers.authorization ?? "" },
  }).then(
    (r) => r.ok,
    () => false,
  );
  // Not 401: Roam takes that for the end of the sign-in and sends the page away.
  if (!signedIn) return reply(403, "{}");
  if (path === "/status") return reply(200, JSON.stringify(await voice.status()));
  if (req.method !== "POST" || !req.headers.origin) return reply(405, "{}");
  const parts = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > 4_000_000) return reply(413, "{}");
    parts.push(part);
  }
  const body = Buffer.concat(parts);
  if (path === "/hear") return reply(200, JSON.stringify({ text: await voice.hear(body) }));
  if (path !== "/say") return reply(404, "{}");
  const { text, voice: who } = JSON.parse(body);
  reply(200, await voice.say(String(text), String(who)), "audio/wav");
}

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
    return host === here && (!origin || origin === `https://${here}`) && !/sign-in\/+owner/.test(path);
  }
  function headers(req) {
    const next = { ...req.headers, host: `127.0.0.1:${to}` };
    if (next.origin) next.origin = `http://127.0.0.1:${to}`;
    for (const name of Object.keys(next))
      if (name === "forwarded" || name.startsWith("x-forwarded-")) delete next[name];
    return next;
  }
  const secure = https.createServer(await certificate(), (req, res) => {
    if (!allowed(req)) return void res.writeHead(403).end();
    const ours = /^\/pigrance-voice(\/\w+)$/.exec(req.url)?.[1];
    if (ours)
      return void talk(req, res, ours).catch((e) =>
        res.headersSent ? res.destroy() : res.writeHead(500).end(JSON.stringify({ error: e.message })),
      );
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
  const plain = http.createServer((req, res) =>
    res.writeHead(308, { Location: `https://${wanted}:${server.address().port}${req.url}` }).end(),
  );
  // One address for both, so a link typed without the s still arrives.
  const server = net.createServer((socket) => {
    socket.on("error", () => socket.destroy());
    socket.once("data", (first) => {
      socket.pause();
      socket.unshift(first);
      (first[0] === 0x16 ? secure : plain).emit("connection", socket);
      process.nextTick(() => socket.resume());
    });
  });
  secure.on("upgrade", (req, socket, head) => {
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
  const taken = await open(8799, wanted);
  await listen(taken ? 0 : 8799).catch((e) => (e.code === "EADDRINUSE" ? listen(0) : Promise.reject(e)));
  const url = `https://${wanted}:${server.address().port}`;
  await writeFile(file, JSON.stringify({ url, port: to, token }), { mode: 0o600 });
  process.send({ url });
  process.disconnect();
  // End when sharing is turned off or the studio is gone.
  let missed = 0;
  setInterval(async () => {
    const mine = (await current().catch(() => ({}))).token === token;
    missed = (await alive(to)) ? 0 : missed + 1;
    if (mine && missed < 4) return;
    if (mine) await rm(file, { force: true });
    process.exit();
  }, 1500);
}

if (process.send) {
  await relay().catch((e) => process.send({ error: e.message }, () => process.exit(1)));
} else if (action === "status") {
  const share = await current();
  const { hostname, port: at } = new URL(share.url ?? "http://x");
  const on = share.port === Number(port) && (await open(Number(at), hostname));
  console.log(JSON.stringify({ url: on ? share.url : "", addresses }));
} else if (action === "start") {
  const address = wanted || addresses[0]?.address;
  if (!addresses.some((a) => a.address === address)) throw new Error("This computer is not on that network.");
  await rm(file, { force: true });
  await mkdir(state, { recursive: true, mode: 0o700 });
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
else throw new Error("Usage: studio-share status|start|stop <port> [address]");
