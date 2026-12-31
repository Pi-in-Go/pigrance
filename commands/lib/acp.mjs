// Speak the Agent Client Protocol (version 1, JSON-RPC over stdio) to an agent.
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

export const AUTH_REQUIRED = -32000;

export function connect([command, ...args], { cwd, env, detached = false, update, ask }) {
  const child = spawn(command, args, { cwd, env, detached, stdio: ["pipe", "pipe", "pipe"] });
  const waiting = new Map();
  let last = 0,
    said = "",
    over;
  const write = (message) => {
    if (!over) child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
  };
  function end(why) {
    if (over) return;
    over = new Error(why);
    for (const { reject } of waiting.values()) reject(over);
    waiting.clear();
  }
  // Its last words, without its log and stack, are the best reason there is.
  const reason = () => {
    const lines = said.split("\n").filter((l) => l.trim() && !/^\s+at |^\d{4}-\d\d-\d\d|^Node\.js/.test(l));
    return lines.slice(-4).join(" ").slice(0, 300);
  };
  child.stdin.on("error", () => {});
  child.stderr.on("data", (d) => (said = (said + d).slice(-4000)));
  child.on("error", (e) => end(e.message));
  child.on("close", () => end(reason() || "It stopped without a reason."));
  createInterface({ input: child.stdout }).on("line", async (line) => {
    let m;
    try {
      m = JSON.parse(line);
    } catch {
      return;
    }
    if (m.method && m.id === undefined) return update?.(m.method, m.params ?? {});
    if (m.method) {
      const result = await ask?.(m.method, m.params ?? {});
      const error = { code: -32601, message: "Not supported here" };
      return write({ id: m.id, ...(result ? { result } : { error }) });
    }
    const call = waiting.get(m.id);
    waiting.delete(m.id);
    if (!m.error) return call?.resolve(m.result ?? {});
    const { data, message, code } = m.error;
    const detail = typeof data === "string" ? data : (data?.message ?? data?.details);
    call?.reject(Object.assign(new Error(detail ? `${message}: ${detail}` : message), { code }));
  });
  const request = (method, params) =>
    new Promise((resolve, reject) => {
      if (over) return reject(over);
      const id = ++last;
      waiting.set(id, { resolve, reject });
      write({ id, method, params });
    });
  return {
    request,
    notify: (method, params) => write({ method, params }),
    reason,
    kill(signal = "SIGTERM") {
      try {
        if (detached) process.kill(-child.pid, signal);
        else child.kill(signal);
      } catch {
        // It has ended already.
      }
    },
    initialize: () =>
      request("initialize", {
        protocolVersion: 1,
        clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
        clientInfo: { name: "pigrance", title: "Pigrance", version: "0.3.0" },
      }),
  };
}

// The models a session offers: {current, name, all, set(id)}. Agents have two ways to say it.
export function models(agent, sessionId, { configOptions, models: older }) {
  const option = configOptions?.find((o) => o.category === "model" && o.type === "select");
  if (option) {
    const all = option.options.flatMap((o) => o.options ?? [o]).map((o) => ({ id: o.value, name: o.name }));
    const set = (value) =>
      agent.request("session/set_config_option", { sessionId, configId: option.id, value });
    return { current: option.currentValue, all, set };
  }
  const all = (older?.availableModels ?? []).map((m) => ({ id: m.modelId, name: m.name }));
  const set = (modelId) => agent.request("session/set_model", { sessionId, modelId });
  return { current: older?.currentModelId, all, set };
}
export const modelName = ({ current, all }) => all.find((m) => m.id === current)?.name ?? current ?? "";
