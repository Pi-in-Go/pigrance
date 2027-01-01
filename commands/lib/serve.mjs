import http from "node:http";
import { randomBytes } from "node:crypto";
import { lookup } from "node:dns/promises";
import { networkInterfaces } from "node:os";
import { stat, realpath } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { resolve, relative, extname, isAbsolute } from "node:path";

const videos = { ".mp4": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime", ".ogv": "video/ogg" };
const types = {
  ...videos,
  ".html": "text/html",
  ".css": "text/css",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".json": "application/json",
  ".wasm": "application/wasm",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".avif": "image/avif",
  ".ogg": "audio/ogg",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".woff2": "font/woff2",
};
function safeChild(parent, path) {
  const rel = relative(parent, path);
  return rel && !isAbsolute(rel) && rel.split("/").every((p) => !p.startsWith("."));
}

// Serve a published game folder, or one recording, on its own origin. Never the Roam app or workspace root.
// With a hostname another computer uses for this one, serve on that address only, behind a secret path.
export async function serve(target, hostname = "127.0.0.1") {
  const { address } = await lookup(hostname);
  const own = Object.values(networkInterfaces()).flatMap((all) => all.map((i) => i.address));
  if (!own.includes(address)) throw new Error(`${hostname} is not an address of this computer.`);
  const loopback = address === "127.0.0.1" || address === "::1";
  const base = loopback ? "/" : `/${randomBytes(18).toString("base64url")}/`;
  const host = hostname.includes(":") ? `[${hostname}]` : hostname;
  const root = await realpath(target);
  // A recording is served alone, so it can live in a hidden folder such as .lumon/captures.
  const inside = relative(process.cwd(), root);
  const video =
    Object.hasOwn(videos, extname(root).toLowerCase()) &&
    !isAbsolute(inside) &&
    !inside.startsWith("..") &&
    (await stat(root)).isFile();
  if (!video && (!safeChild(process.cwd(), root) || !(await stat(resolve(root, "index.html"))).isFile()))
    throw new Error("Select a published game subfolder with index.html.");
  const server = http.createServer(async (req, res) => {
    const asked = new URL(req.url, "http://127.0.0.1").pathname;
    if (
      req.headers.host !== `${host}:${server.address().port}` ||
      !["GET", "HEAD"].includes(req.method) ||
      !asked.startsWith(base)
    ) {
      res.writeHead(403).end();
      return;
    }
    try {
      const name = "/" + decodeURIComponent(asked.slice(base.length));
      const path = video
        ? root
        : await realpath(resolve(root, "." + name + (name.endsWith("/") ? "index.html" : "")));
      const info = await stat(path);
      if ((video ? name !== "/" : !safeChild(root, path)) || !info.isFile()) {
        res.writeHead(404).end();
        return;
      }
      // Seeking needs byte ranges, and Safari plays no video without them.
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? "");
      const start = range ? Number(range[1]) : 0;
      const end = range?.[2] ? Math.min(Number(range[2]), info.size - 1) : info.size - 1;
      if (range && start > end) {
        res.writeHead(416, { "Content-Range": `bytes */${info.size}` }).end();
        return;
      }
      res.writeHead(range ? 206 : 200, {
        "Accept-Ranges": "bytes",
        "Content-Length": end - start + 1,
        ...(range && { "Content-Range": `bytes ${start}-${end}/${info.size}` }),
        "Content-Type": types[extname(path).toLowerCase()] || "application/octet-stream",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Cross-Origin-Resource-Policy": "same-origin",
      });
      if (req.method === "HEAD" || !info.size) res.end();
      else
        createReadStream(path, { start, end })
          .on("error", () => res.destroy())
          .pipe(res);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((done) => server.listen(0, address, done));
  return { url: `http://${host}:${server.address().port}${base}`, close: () => server.close() };
}
