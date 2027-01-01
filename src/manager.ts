import type { PiGRoamShell } from "@pig-roam/app/v1/web";
import { crafts, type Craft, type Role } from "./production";

// The floor manager: a small model call that turns what a director says into orders. Its instructions are in
// kit/manager.md. It names things as people do, and everything it asks for is checked before it is done.
// Its harness has no tools, and is nobody to hire.
export const MANAGER_HARNESS = "pigrance-manager";
export type Hire = Role & { agent?: string };
export type Action =
  | { do: "new_game"; title: string; pitch: string; team: Hire[] }
  | { do: "change"; game: string; text: string; who: string[]; big: boolean }
  | { do: "research"; question: string; game: string; who: string[] }
  | { do: "talk"; worker: string; text: string }
  | ({ do: "hire"; game: string } & Hire)
  | ({ do: "interview"; game: string; candidates: { agent?: string; model?: string }[] } & Hire)
  | { do: "pick"; worker: string }
  | { do: "fire"; worker: string; why: string }
  | { do: "remember"; text: string; field: string; game: string }
  | { do: "switch"; who: string[]; agent: string; model: string }
  | { do: "tools"; search: string }
  | { do: "play" | "watch" | "go" | "stop" | "continue" | "undo"; game: string }
  | { do: "rename"; game: string; title: string };
export interface Orders {
  say: string;
  actions: Action[];
}

const words = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const names = (value: unknown) =>
  (Array.isArray(value) ? value : value ? [value] : []).map((v) => words(v, 60)).filter(Boolean);
const taken = new Set(["main.js", "playtest.js", "index.js"]);
function hire(value: unknown): Hire | undefined {
  const { role, does, craft, file, agent } = (value ?? {}) as Record<string, unknown>;
  const title = words(role, 40);
  if (!title) return;
  const made =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "part";
  const wanted = words(file, 40).toLowerCase();
  return {
    role: title,
    does: words(does, 300) || title,
    craft: crafts.find((c) => c === craft) ?? ("play" satisfies Craft),
    file: /^[a-z][a-z0-9-]{0,30}\.js$/.test(wanted) && !taken.has(wanted) ? wanted : `${made}.js`,
    agent: words(agent, 60) || undefined,
  };
}
// No two people get the same file.
export function team(value: unknown): Hire[] {
  const used = new Set<string>();
  return (Array.isArray(value) ? value : []).slice(0, 5).flatMap((v) => {
    const one = hire(v);
    // Both are on every team already.
    if (!one || /\b(lead|qa|tester)\b/i.test(one.role)) return [];
    for (let n = 2, base = one.file; used.has(one.file); n++) one.file = base.replace(/\.js$/, `-${n}.js`);
    used.add(one.file);
    return [one];
  });
}
function action(value: unknown): Action | undefined {
  const v = (value ?? {}) as Record<string, unknown>;
  const game = words(v.game, 60),
    worker = words(v.worker, 60),
    text = words(v.text, 4000);
  switch (v.do) {
    case "new_game": {
      const title = words(v.title, 40),
        pitch = words(v.pitch, 4000);
      return title && pitch ? { do: v.do, title, pitch, team: team(v.team) } : undefined;
    }
    case "change":
      return text ? { do: v.do, game, text, who: names(v.who), big: v.big === true } : undefined;
    case "talk":
      return worker && text ? { do: v.do, worker, text } : undefined;
    case "hire": {
      const one = hire(v);
      return one && { do: v.do, game, ...one };
    }
    case "interview": {
      const one = hire(v);
      const candidates = (Array.isArray(v.candidates) ? v.candidates : []).slice(0, 4).map((c) => ({
        agent: words(c?.agent, 60) || undefined,
        model: words(c?.model, 200) || undefined,
      }));
      return one && { do: v.do, game, ...one, candidates };
    }
    case "pick":
      return worker ? { do: v.do, worker } : undefined;
    case "fire":
      return worker ? { do: v.do, worker, why: words(v.why, 600) } : undefined;
    case "remember":
      return text ? { do: v.do, text: text.slice(0, 400), field: words(v.field, 20), game } : undefined;
    case "switch": {
      const agent = words(v.agent, 60),
        model = words(v.model, 200);
      return agent || model ? { do: v.do, who: names(v.who), agent, model } : undefined;
    }
    case "research": {
      const question = words(v.question, 1500);
      return question ? { do: v.do, question, game, who: names(v.who) } : undefined;
    }
    case "tools":
      return { do: v.do, search: words(v.search, 60) };
    case "play":
    case "watch":
    case "go":
    case "stop":
    case "continue":
    case "undo":
      return { do: v.do, game };
    case "rename": {
      const title = words(v.title, 40);
      return title ? { do: v.do, game, title } : undefined;
    }
  }
}
export function parse(answer: string): Orders {
  const start = answer.indexOf("{"),
    end = answer.lastIndexOf("}");
  // Now and then it only talks.
  if (start < 0 && answer.trim()) return { say: words(answer.trim(), 400), actions: [] };
  let value: Record<string, unknown>;
  try {
    value = JSON.parse(answer.slice(start, end + 1));
  } catch {
    throw new Error("The floor manager did not catch that. Say it again.");
  }
  const actions = (Array.isArray(value.actions) ? value.actions : [])
    .slice(0, 8)
    .flatMap((a) => action(a) ?? []);
  return { say: words(value.say, 400), actions };
}

export async function consult(shell: PiGRoamShell, cwd: string, model: string, situation: unknown) {
  const abort = new AbortController();
  const late = setTimeout(() => abort.abort(), 60_000);
  try {
    const res = await shell.fetchResponse("/api/chat/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ harness: MANAGER_HARNESS, model, cwd, prompt: JSON.stringify(situation) }),
      signal: abort.signal,
    });
    if (res.status === 404)
      throw new Error("The floor manager is still on the way in. Try again in a moment.");
    if (!res.ok) throw new Error(`The floor manager can't work: ${(await res.text()).slice(0, 200)}`);
    let answer = "",
      failure = "";
    for await (const line of lines(res.body!.pipeThrough(new TextDecoderStream()))) {
      if (!line.startsWith("data:")) continue;
      const event = JSON.parse(line.slice(5));
      if (event.type === "text_delta") answer += event.text;
      if (event.type === "error") failure = event.error;
    }
    if (failure) throw new Error(`The floor manager can't work: ${failure.slice(0, 200)}`);
    return parse(answer);
  } catch (e) {
    if (abort.signal.aborted) throw new Error("The floor manager took too long. Say it again.");
    throw e;
  } finally {
    clearTimeout(late);
  }
}
async function* lines(stream: ReadableStream<string>) {
  const reader = stream.getReader();
  let rest = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    const all = (rest + value).split("\n");
    rest = all.pop()!;
    yield* all;
  }
  if (rest) yield rest;
}
// What a person calls something, matched with what it is called.
export function closest<T>(all: T[], name: string, called: (item: T) => string) {
  const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const wanted = plain(name);
  if (!wanted) return;
  return (
    all.find((a) => plain(called(a)) === wanted) ??
    all.find((a) => plain(called(a)).startsWith(wanted)) ??
    all.find((a) => plain(called(a)).includes(wanted)) ??
    all.find((a) => plain(called(a)).length > 3 && wanted.includes(plain(called(a))))
  );
}
