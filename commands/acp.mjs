#!/usr/bin/env node
// Let an agent that speaks ACP work in PiG Roam. Roam starts every worker as it starts PiG: `-p --mode json`, a session
// file, a model and a prompt. This takes those, runs one turn of the agent and prints what it does as PiG's events.
//   pigrance-acp <agent id> -p --mode json [--no-stdin] [--session file] [--model id] -- [@image...] prompt
import { createHash } from "node:crypto";
import { createInterface } from "node:readline";
import { basename, dirname, extname, join } from "node:path";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { AUTH_REQUIRED, connect, modelName, models } from "./lib/acp.mjs";
import { agents, launch, mcpFor, signIn } from "./lib/crew.mjs";
import { state } from "./lib/state.mjs";

// Roam shows the last line said here as the reason a worker failed.
process.on("uncaughtException", (e) => (console.error(e.message), process.exit(1)));

const alone = new Set([
  "-p",
  "--no-stdin",
  "--no-mcp",
  "--no-context-files",
  "--no-skills",
  "--no-prompt-templates",
]);
function parse([id, ...rest]) {
  const at = rest.indexOf("--");
  const files = rest.slice(at + 1, -1).map((f) => f.replace(/^@/, ""));
  const given = {};
  for (let i = 0; i < at; i++) {
    if (alone.has(rest[i])) given[rest[i]] = true;
    else (given[rest[i]] ??= []).push(rest[++i]);
  }
  return { id, files, prompt: rest.at(-1), given };
}
const emit = (event) => process.stdout.write(JSON.stringify(event) + "\n");
const text = (value) => ({ type: "text", text: value });

// The people's and agents' words in Roam's record of this chat.
async function transcript(path) {
  const said = [];
  for (const line of (await readFile(path, "utf8").catch(() => "")).split("\n")) {
    if (!line.includes('"message"')) continue;
    const { type, message } = JSON.parse(line);
    if (type !== "message" || !["user", "assistant"].includes(message?.role)) continue;
    const parts = typeof message.content === "string" ? [text(message.content)] : (message.content ?? []);
    const words = parts.map((p) => (p.type === "text" ? p.text : "")).join("");
    if (words.trim()) said.push({ role: message.role, words });
  }
  return said;
}
function earlier(said) {
  if (!said.length) return "";
  const words = said.map((s) => `${s.role === "user" ? "Them" : "You or a colleague"}: ${s.words}`);
  return `Earlier in this conversation:\n<conversation>\n${words.join("\n\n").slice(-60_000)}\n</conversation>\n\n`;
}

// PiG's names for what agents do, so the studio shows them all alike.
const tools = { execute: "bash", search: "grep", fetch: "web_fetch" };
function diffOf({ path, oldText, newText }) {
  const a = (oldText ?? "").split("\n"),
    b = newText.split("\n");
  if (oldText == null) a.length = 0;
  let start = 0,
    end = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  while (end < a.length - start && end < b.length - start && a.at(-1 - end) === b.at(-1 - end)) end++;
  const gone = a.slice(start, a.length - end),
    added = b.slice(start, b.length - end);
  const rows = [
    ...gone.map((l, i) => `-${start + i + 1} ${l}`),
    ...added.map((l, i) => `+${start + i + 1} ${l}`),
  ];
  return { path, diff: rows.join("\n"), additions: added.length, deletions: gone.length };
}
const calls = new Map();
function tool(change) {
  const known = calls.get(change.toolCallId);
  const call = known ?? {};
  for (const [key, value] of Object.entries(change)) if (value != null) call[key] = value;
  calls.set(change.toolCallId, call);
  if (call.over) return;
  const name = tools[call.kind] ?? (call.kind && call.kind !== "other" ? call.kind : call.title || "tool");
  const input = call.rawInput && Object.keys(call.rawInput).length > 0;
  const over = call.status === "completed" || call.status === "failed";
  // Many say first that they will use a tool, and only then what for.
  const settled = call.status !== "pending" || (known && input);
  if (!call.shown && settled) {
    call.shown = true;
    const path = call.locations?.[0]?.path;
    const args = input
      ? call.rawInput
      : call.kind === "execute"
        ? { command: call.title }
        : { title: call.title, path };
    emit({ type: "tool_execution_start", toolCallId: call.toolCallId, toolName: name, args });
  }
  if (!over) return;
  call.over = true;
  const content = [],
    diffs = [];
  for (const part of call.content ?? []) {
    if (part.type === "diff") diffs.push(diffOf(part));
    else if (part.content?.type === "text") content.push(text(part.content.text));
  }
  if (!content.length && !diffs.length && call.rawOutput != null)
    content.push(text(typeof call.rawOutput === "string" ? call.rawOutput : JSON.stringify(call.rawOutput)));
  const result = { content };
  if (diffs.length) {
    if (!content.length) content.push(text(`Changed ${diffs.map((d) => d.path).join(", ")}`));
    result.details = { diff: diffs.map((d) => d.diff).join("\n") };
    const sum = (key) => diffs.reduce((n, d) => n + d[key], 0);
    result.diffStats = { additions: sum("additions"), deletions: sum("deletions"), files: diffs.length };
  }
  emit({
    type: "tool_execution_end",
    toolCallId: call.toolCallId,
    toolName: name,
    result,
    isError: call.status === "failed",
  });
}
const delta = (type, content) =>
  content?.type === "text" &&
  emit({ type: "message_update", assistantMessageEvent: { type, delta: content.text } });
function update({ sessionUpdate, ...u }) {
  if (sessionUpdate === "agent_message_chunk") delta("text_delta", u.content);
  else if (sessionUpdate === "agent_thought_chunk") delta("thinking_delta", u.content);
  else if (sessionUpdate === "tool_call" || sessionUpdate === "tool_call_update") tool(u);
  else if (sessionUpdate === "plan") emit({ type: "todos_update", todos: u.entries });
  else if (sessionUpdate === "usage_update" && u.size > 0)
    emit({ type: "context_usage", used: u.used, window: u.size });
}

const { id, files, prompt, given } = parse(process.argv.slice(2));
const agent = (await agents()).find((a) => a.id === id);
if (!agent) throw new Error(`${id} is no longer set up here.`);
const cwd = process.cwd();
const { command, env } = await launch(agent);
let sessionId,
  stopped = false,
  // Until the prompt is sent an agent only repeats the chat so far, or greets.
  quiet = true;
const acp = connect(command, {
  cwd,
  env,
  update: (method, params) => method === "session/update" && !quiet && update(params.update),
  // Workers here act without asking, as PiG's own do. What the agent's settings forbid stays forbidden.
  ask(method, { options, toolCall }) {
    if (method !== "session/request_permission") return;
    if (toolCall) tool(toolCall);
    const allow =
      options.find((o) => o.kind === "allow_once") ?? options.find((o) => o.kind === "allow_always");
    if (stopped || !allow) return { outcome: { outcome: "cancelled" } };
    return { outcome: { outcome: "selected", optionId: allow.optionId } };
  },
});
const cancel = () => sessionId && acp.notify("session/cancel", { sessionId });
process.on("SIGTERM", () => {
  stopped = true;
  cancel();
  setTimeout(() => (acp.kill("SIGKILL"), process.exit(143)), 2500);
});

// One chat of Roam keeps one session of the agent, also when others spoke in it in the meantime.
const [path] = given["--session"] ?? [];
const chat = path && (/^(\d+)-/.exec(basename(path))?.[1] ?? basename(path));
const key =
  path &&
  createHash("sha256")
    .update([dirname(path), chat, id].join("\0"))
    .digest("hex")
    .slice(0, 24);
const record = key && join(state, "sessions", key + ".json");
async function open() {
  const { agentCapabilities: can = {} } = await acp.initialize();
  const said = path ? await transcript(path) : [];
  const mcpServers = await mcpFor(can.mcpCapabilities);
  const asked = said.filter((s) => s.role === "user").length;
  const last = record && JSON.parse(await readFile(record, "utf8").catch(() => "null"));
  let session,
    missed = said;
  if (last?.cwd === cwd && last.asked <= asked && (can.sessionCapabilities?.resume || can.loadSession)) {
    const method = can.sessionCapabilities?.resume ? "session/resume" : "session/load";
    session = await acp.request(method, { sessionId: last.sessionId, cwd, mcpServers }).catch(() => null);
    if (session) {
      sessionId = last.sessionId;
      let seen = 0;
      const from = said.findIndex((s) => s.role === "user" && ++seen > last.asked);
      missed = from < 0 ? [] : said.slice(from);
    }
  }
  const fresh = !session;
  if (fresh) {
    session = await acp.request("session/new", { cwd, mcpServers });
    sessionId = session.sessionId;
  }
  if (record) {
    await mkdir(dirname(record), { recursive: true, mode: 0o700 });
    await writeFile(record, JSON.stringify({ sessionId, cwd, asked: asked + 1 }));
  }
  // The model picked in the studio counts when the agent has it too. Otherwise the agent keeps its own.
  const [wanted = ""] = given["--model"] ?? [];
  const offered = models(acp, sessionId, session);
  const names = [
    wanted,
    ...(agent.models ?? []).filter((p) => wanted.startsWith(p)).map((p) => wanted.slice(p.length)),
  ];
  const match = offered.all.find((m) => names.includes(m.id));
  if (match && match.id !== offered.current) await offered.set(match.id);
  if (!match && fresh && offered.current)
    emit({ type: "notice", text: `${agent.name} works on its own account, with ${modelName(offered)}.` });
  return { missed, fresh, images: can.promptCapabilities?.image };
}
const kinds = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
};
async function first({ missed, fresh, images }) {
  let before = earlier(missed);
  if (fresh)
    for (const told of given["--append-system-prompt"] ?? [])
      before = `${await readFile(told, "utf8").catch(() => told)}\n\n${before}`;
  const blocks = [];
  for (const file of files) {
    const mimeType = kinds[extname(file).toLowerCase()];
    if (images && mimeType) blocks.push({ type: "image", mimeType, data: await readFile(file, "base64") });
    else before += `Attached file: ${file}\n`;
  }
  return [...blocks, text(before + prompt)];
}

const queue = [];
let failure, usage;
try {
  queue.push(await first(await open()));
  quiet = false;
  // Without --no-stdin, Roam may hand over more messages while the agent works. They are its next turn.
  if (!given["--no-stdin"])
    createInterface({ input: process.stdin }).on("line", (line) => {
      const { type, mode, text: words } = JSON.parse(line);
      if (type !== "steer" || !words) return;
      queue.push([text(words)]);
      if (mode === "interrupt") cancel();
    });
  while (queue.length && !stopped) {
    const { stopReason, usage: used } = await acp.request("session/prompt", {
      sessionId,
      prompt: queue.shift(),
    });
    usage = used ?? usage;
    if (stopReason === "refusal") failure = `${agent.name} refused.`;
    else if (stopReason.startsWith("max_")) failure = `${agent.name} reached its limit before it was done.`;
    else failure = undefined;
  }
} catch (e) {
  const why = e.message
    .split("\n")[0]
    .slice(0, 300)
    .replace(/[\s:{.]+$/, "");
  failure = `${agent.name}: ${e.code === AUTH_REQUIRED ? signIn(agent, why) : why}`;
}
for (const { toolCallId, shown, over } of calls.values())
  if (shown && !over)
    tool({ toolCallId, status: "failed", content: [{ content: text("It did not finish.") }] });
emit({
  type: "message_end",
  message: {
    role: "assistant",
    stopReason: stopped ? "aborted" : failure ? "error" : "stop",
    errorMessage: failure,
    usage: usage && {
      input: usage.inputTokens ?? 0,
      output: usage.outputTokens ?? 0,
      cacheRead: usage.cachedReadTokens ?? 0,
      cacheWrite: usage.cachedWriteTokens ?? 0,
    },
  },
});
acp.kill();
process.stdout.write("", () => process.exit(stopped ? 143 : 0));
