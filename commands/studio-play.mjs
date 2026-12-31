#!/usr/bin/env node
// Print the address of a game folder or recording, served by a background process for 30 minutes.
// A second argument names this computer as another one reaches it, to play from there.
import { fork } from "node:child_process";
import { once } from "node:events";
import { serve } from "./lib/serve.mjs";

const [target = "dist", hostname] = process.argv.slice(2);
if (!process.send) {
  const server = fork(import.meta.filename, [target, ...(hostname ? [hostname] : [])], {
    detached: true,
    stdio: ["ignore", "ignore", "ignore", "ipc"],
    env: {},
  });
  const [{ url, error }] = await once(server, "message");
  if (error) throw new Error(error);
  console.log(url);
  server.disconnect();
  server.unref();
} else {
  try {
    const { url, close } = await serve(target, hostname);
    process.send({ url });
    setTimeout(close, 30 * 60 * 1000);
  } catch (e) {
    process.send({ error: e.message }, () => process.exit(1));
  }
}
