import type { PiGRoamShell, ShellState } from "@pig-roam/app/v1/web";
import { dress, parsePerson, plain, randomPerson } from "./casting";
import type { Look } from "./characters";
import { uid } from "./store";

// Several directors in one studio. Roam lets a project's members read its chats, write to its agents and
// use its notebooks, but keeps files, commands and run lists for the owner. So the owner's window writes
// what the studio looks like into a notebook of the project, everybody writes where they stand into
// another, and what only the owner may do is asked for there and done by the owner's window.
const FLOOR = "Studio floor",
  BOARD = "Studio board";
const GONE = 20_000; // Every window writes at least every five seconds.
const NOTE = 9000; // Roam keeps at most 10,000 bytes in a note.

export interface Spot {
  room: string;
  x: number;
  z: number;
  yaw: number;
}
export interface Walker extends Spot {
  page: string;
  person: string;
  name: string;
  look: Look;
  away: boolean;
  // When they last moved in this window.
  at: number;
}
export interface Board {
  values: Record<string, unknown>;
  reports: [string, unknown][];
  models: ShellState["models"];
  harnesses: ShellState["harnesses"];
  activeModel: string;
  activeHarness: string;
  // The workers on a run. Roam lists runs only for the owner.
  running: string[];
}
interface Row {
  note: string;
  text: string;
  writtenAt: number;
  author: { person?: string; name?: string };
}
interface Person {
  name: string;
  owner: boolean;
}
export type Args = Record<string, unknown>;
interface Hooks {
  spot(): Spot | undefined;
  // The name the owner goes by in the studio. Members go by their Roam name.
  ownerName(): string;
  board(): Board;
  pictures(): Map<string, ImageBitmap | null>;
  // `person` is the coworker who asked, or nothing when it is the owner.
  perform(action: string, args: Args, who: string, person?: string): Promise<unknown>;
  // `board` is true when the shared studio changed, not only where people stand.
  changed(board: boolean): void;
  notify(message: string): void;
}

const record = (value: unknown): Args | undefined =>
  value && typeof value === "object" && !Array.isArray(value) ? { ...value } : undefined;
function parse(text: string) {
  try {
    return record(JSON.parse(text));
  } catch {
    return;
  }
}
const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && Math.abs(n) < 1e5;

export class Party {
  // Roam marks the page of an invited person before anything is drawn.
  readonly owner: boolean;
  readonly page = uid();
  me = "";
  // A guest of the project only watches.
  mayAct: boolean;
  folder = "";
  board: Board | undefined;
  look: Look;
  hosted = false;
  readonly walkers = new Map<string, Walker>();
  private person = "";
  private workspace = "";
  private people = new Map<string, Person>();
  private peopleAt = 0;
  private floor = "";
  private wall = "";
  private mine = "";
  private said = "";
  private saidAt = 0;
  private stood = "";
  private movedAt = 0;
  private version = "";
  private shown = "";
  private published = "";
  private rounds = 0;
  private answers = new Map<string, { resolve(value: unknown): void; reject(e: Error): void }>();
  private taken = new Set<string>();
  private working: Promise<unknown> = Promise.resolve();
  private stopped = false;
  private busy = false;
  private dueAt = 0;
  private readonly images = new Map<string, ImageBitmap | null>();

  constructor(
    private shell: PiGRoamShell,
    private hooks: Hooks,
  ) {
    this.owner = shell.getState().isOwner !== false;
    this.mayAct = this.owner;
    this.look = parsePerson(this.kept()) ?? randomPerson();
    localStorage.setItem("studio.me", JSON.stringify(this.look));
  }
  private kept(): unknown {
    try {
      return JSON.parse(localStorage.getItem("studio.me") ?? "null");
    } catch {
      return null;
    }
  }
  wear(look: Look) {
    this.look = look;
    localStorage.setItem("studio.me", JSON.stringify(look));
    this.hooks.changed(false);
  }
  // This window's person in Roam, and everybody else the project is shared with.
  get id() {
    return this.person;
  }
  get coworkers() {
    // Somebody who just came in is on the floor a moment before Roam's list is read again.
    const names = new Map([...this.walkers.values()].map((w) => [w.person, w.name]));
    for (const [id, { name }] of this.people) names.set(id, name);
    return [...names].filter(([id]) => id && !this.people.get(id)?.owner).map(([id, name]) => ({ id, name }));
  }
  get name() {
    return this.owner ? this.hooks.ownerName() : this.me || "Director";
  }
  // The room is shared with somebody, whether or not they are here now.
  get shared() {
    return [...this.people.values()].some((p) => !p.owner);
  }

  private api<T>(path: string, method = "GET", body?: unknown, keepalive = false) {
    return this.shell.apiFetch<T>(path, {
      method,
      ...(body ? { body: JSON.stringify(body) } : {}),
      ...(keepalive ? { keepalive } : {}),
    });
  }
  private async rows(notebook: string) {
    const out: Row[] = [];
    let after = "";
    do {
      const page = await this.api<{ rows: Row[]; next?: string; canWrite: boolean }>(
        `/api/notes?workspace=${this.workspace}&notebook=${notebook}&after=${encodeURIComponent(after)}`,
      );
      out.push(...page.rows);
      after = page.next ?? "";
      if (!this.owner) this.mayAct = page.canWrite;
    } while (after);
    return out;
  }
  private async add(notebook: string, text: string) {
    const { note } = await this.api<{ note: string }>("/api/notes", "POST", {
      workspace: this.workspace,
      notebook,
      text,
    });
    return note;
  }
  private edit(notebook: string, note: string, text: string) {
    return this.api("/api/notes", "PATCH", { workspace: this.workspace, notebook, note, text });
  }
  private drop(notebook: string, note: string, leaving = false) {
    const at = new URLSearchParams({ workspace: this.workspace, notebook, note });
    return this.api(`/api/notes?${at}`, "DELETE", undefined, leaving).catch(() => {});
  }

  // Called a few times a second. Reads the floor more often while somebody else is on it.
  async tick(cwd: string) {
    // Roam names the project a moment after the page opens. Do not sit out the pause then.
    const moved = this.owner && cwd !== this.folder;
    if (this.busy || this.stopped || (!moved && performance.now() < this.dueAt)) return;
    this.busy = true;
    let pause = 5000;
    try {
      if (await this.find(cwd)) {
        await this.say();
        await this.read(await this.rows(this.floor));
        pause = document.hidden ? 1000 : this.walkers.size || this.answers.size ? 400 : 2000;
      }
    } finally {
      this.dueAt = performance.now() + pause;
      this.busy = false;
    }
  }
  private reset() {
    this.workspace = this.floor = this.wall = this.mine = this.said = this.shown = this.published = "";
    this.peopleAt = this.rounds = 0;
    this.people.clear();
    if (this.walkers.size) {
      this.walkers.clear();
      this.hooks.changed(false);
    }
  }
  private async projects() {
    const { projects } = await this.api<{ projects: { id: string; folder: string }[] }>(
      "/api/coding/projects",
    );
    return projects;
  }
  private async books() {
    const { notebooks } = await this.api<{ notebooks: { thing: string; name: string; here: boolean }[] }>(
      `/api/notes/notebooks?workspace=${this.workspace}`,
    );
    const book = (name: string) => notebooks.find((n) => n.here && n.name === name)?.thing ?? "";
    this.floor = book(FLOOR);
    this.wall = book(BOARD);
  }
  private async find(cwd: string) {
    if (this.owner && cwd !== this.folder) {
      this.leave();
      this.reset();
      this.folder = cwd;
    }
    if (!this.workspace) {
      const projects = await this.projects();
      if (this.owner) this.workspace = projects.find((p) => p.folder === cwd)?.id ?? "";
      else {
        // The project in the page's address is the one the invite was for.
        const at = projects.find((p) => location.pathname.includes(p.id)) ?? projects[0];
        this.workspace = at?.id ?? "";
        this.folder = at?.folder ?? "";
      }
      if (!this.workspace) return false;
    }
    if (performance.now() - this.peopleAt > 10_000 || !this.peopleAt) await this.meet();
    if (!this.floor || !this.wall) {
      await this.books();
      if (this.owner && this.shared) await this.openBooks();
    }
    return Boolean(this.floor && this.wall);
  }
  private async openBooks() {
    for (const [name, have] of [
      [FLOOR, this.floor],
      [BOARD, this.wall],
    ])
      if (!have) await this.api("/api/notes/notebooks", "POST", { workspace: this.workspace, name });
    await this.books();
  }
  private async meet() {
    const [{ people }, me] = await Promise.all([
      this.api<{ people: { party: { person?: string }; name: string; owner?: boolean }[] }>(
        `/api/things/people?workspace=${this.workspace}`,
      ),
      this.person ? undefined : this.api<{ person?: string }>("/api/session/permissions"),
    ]);
    if (me?.person) this.person = me.person;
    this.people = new Map(
      people.flatMap((p) => (p.party.person ? [[p.party.person, { name: p.name, owner: !!p.owner }]] : [])),
    );
    this.me = this.people.get(this.person)?.name ?? this.me;
    this.peopleAt = performance.now();
  }
  private async say() {
    const spot = this.hooks.spot();
    if (!this.mayAct || !spot) return;
    const stood = JSON.stringify(spot);
    if (stood !== this.stood) {
      this.stood = stood;
      this.movedAt = Date.now();
    }
    const text = JSON.stringify({
      k: "here",
      page: this.page,
      ...spot,
      at: this.movedAt,
      look: this.look,
      away: document.hidden,
      ...(this.owner ? { name: this.name, v: this.published } : {}),
    });
    if (text === this.said && performance.now() - this.saidAt < 5000) return;
    if (this.mine)
      try {
        await this.edit(this.floor, this.mine, text);
      } catch {
        this.mine = ""; // Another window cleared it while this one slept.
      }
    if (!this.mine) this.mine = await this.add(this.floor, text);
    this.said = text;
    this.saidAt = performance.now();
  }
  private async read(rows: Row[]) {
    const now = Math.max(0, ...rows.map((r) => r.writtenAt));
    const seen = new Map<string, Walker>();
    const windows: { page: string; away: boolean; v: string }[] = [];
    const asks: { row: Row; action: string; args: Args }[] = [];
    for (const row of rows) {
      const value = parse(row.text);
      if (!value) continue;
      const author = this.people.get(row.author.person ?? "");
      if (!author) this.peopleAt = 0; // Somebody new. Ask who at the next round.
      if (value.k === "here" && typeof value.page === "string") {
        if (now - row.writtenAt > GONE) {
          if (this.hosting) void this.drop(this.floor, row.note);
          continue;
        }
        const { page, room, x, z, yaw, v, name } = value,
          away = value.away === true;
        if (author?.owner) windows.push({ page, away, v: String(v ?? "") });
        if (page === this.page || typeof room !== "string" || !finite(x) || !finite(z) || !finite(yaw))
          continue;
        seen.set(page, {
          page,
          room,
          x,
          z,
          yaw,
          away,
          at: Number(value.at) || 0,
          person: row.author.person ?? "",
          name: ((author?.owner && typeof name === "string" && name) || row.author.name || "Director").slice(
            0,
            32,
          ),
          look: parsePerson(value.look) ?? { ...dress("", plain), style: "Bowler" },
        });
      } else if (value.k === "ask" && typeof value.action === "string")
        asks.push({ row, action: value.action, args: record(value.args) ?? {} });
      else if (value.k === "done" && author?.owner) {
        const waiting = this.answers.get(row.note);
        if (waiting) {
          this.answers.delete(row.note);
          if (typeof value.error === "string") waiting.reject(new Error(value.error));
          else waiting.resolve(value.value);
          void this.drop(this.floor, row.note);
        } else if (this.hosting && now - row.writtenAt > GONE) void this.drop(this.floor, row.note);
      } else if (value.k === "taken" && this.hosting && now - row.writtenAt > 300_000)
        void this.drop(this.floor, row.note);
    }
    // One of the owner's windows does the work. A window in view is quicker than a hidden one.
    windows.sort((a, b) => Number(a.away) - Number(b.away) || a.page.localeCompare(b.page));
    const host = windows[0];
    this.hosted = Boolean(host);
    this.rounds = this.owner && host?.page === this.page ? this.rounds + 1 : 0;
    // One figure for each person, whatever number of windows they have open: where they moved last.
    const figures = new Map<string, Walker>();
    for (const w of seen.values()) {
      const other = figures.get(w.person);
      if (w.person !== this.person && (!other || w.at > other.at)) figures.set(w.person, w);
    }
    seen.clear();
    for (const w of figures.values()) seen.set(w.page, w);
    const moved = JSON.stringify([...seen.values()]) !== JSON.stringify([...this.walkers.values()]);
    this.walkers.clear();
    for (const [page, walker] of seen) this.walkers.set(page, walker);
    if (moved) this.hooks.changed(false);
    if (this.hosting) {
      asks.sort((a, b) => a.row.writtenAt - b.row.writtenAt);
      for (const { row, action, args } of asks) this.serve(row, action, args);
      await this.publish();
    } else if (!this.owner && host?.v && host.v !== this.shown) await this.fetchBoard(host.v);
  }
  // Wait one more round after the last host left, so two windows never do the same work.
  private get hosting() {
    return this.owner && this.rounds > 1;
  }

  // Ask the owner's window to do something. Resolves with its answer.
  async ask(action: string, args: Args): Promise<unknown> {
    if (this.owner) return this.hooks.perform(action, args, this.name);
    if (!this.mayAct)
      throw new Error("You can only look around here. Ask the studio's owner to invite you as a coworker.");
    if (!this.floor) throw new Error("The studio is still opening. Try again in a moment.");
    const text = JSON.stringify({ k: "ask", action, args });
    if (new TextEncoder().encode(text).length > NOTE) throw new Error("That is too long. Shorten the text.");
    const note = await this.add(this.floor, text);
    this.dueAt = 0;
    if (!this.hosted) throw new Error("Sent. It starts when the studio's owner opens the studio.");
    const { promise, resolve, reject } = Promise.withResolvers<unknown>();
    this.answers.set(note, { resolve, reject });
    const late = setTimeout(() => {
      this.answers.delete(note);
      reject(new Error("The owner's studio has not answered yet. It will do this when it wakes up."));
    }, 90_000);
    return promise.finally(() => clearTimeout(late));
  }
  private serve(row: Row, action: string, args: Args) {
    if (this.taken.has(row.note)) return;
    this.taken.add(row.note);
    this.working = this.working.then(async () => {
      // Somebody taken out of the project since they asked no longer decides anything here.
      await this.meet();
      const who = this.people.get(row.author.person ?? "");
      if (!who || this.stopped) return this.drop(this.floor, row.note);
      // Marked before it is done: an accident may lose a request but never does it twice.
      await this.edit(this.floor, row.note, JSON.stringify({ k: "taken" }));
      let answer: Args;
      try {
        answer = { value: (await this.hooks.perform(action, args, who.name, row.author.person)) ?? null };
      } catch (e) {
        answer = { error: (e instanceof Error ? e.message : String(e)).slice(0, 500) };
      }
      await this.publish();
      await this.edit(this.floor, row.note, JSON.stringify({ k: "done", ...answer }));
    });
    this.working = this.working.catch((e) => {
      this.taken.delete(row.note);
      this.hooks.notify(e instanceof Error ? e.message : String(e));
    });
  }

  private publishing: Promise<unknown> = Promise.resolve();
  private publish() {
    this.publishing = this.publishing.catch(() => {}).then(() => this.write());
    return this.publishing;
  }
  private lastBoard = "";
  private async write() {
    const pictures = this.hooks.pictures();
    const drawn = [...pictures].filter(([, image]) => image).map(([path]) => path);
    // ASCII, so characters are bytes and a note can be cut anywhere.
    const text = JSON.stringify({ ...this.hooks.board(), drawn }).replace(
      /[\u0080-\uffff]/g,
      (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"),
    );
    if (text === this.lastBoard && this.published) return;
    const version = `${this.page.slice(0, 8)}.${Date.now()}`;
    const parts: Row[] = [],
      kept = new Set<string>();
    for (const row of await this.rows(this.wall)) {
      const value = parse(row.text.split("\n")[0]);
      if (value?.k === "picture" && typeof value.path === "string" && drawn.includes(value.path))
        kept.add(value.path);
      else if (value?.k === "part") parts.push(row);
      else await this.drop(this.wall, row.note);
    }
    for (const path of drawn) {
      const image = pictures.get(path);
      const small = !kept.has(path) && image && thumbnail(image);
      if (small) await this.add(this.wall, `${JSON.stringify({ k: "picture", path })}\n${small}`);
    }
    const count = Math.ceil(text.length / NOTE);
    for (let i = 0; i < count; i++) {
      const head = JSON.stringify({ k: "part", v: version, i, n: count });
      const note = `${head}\n${text.slice(i * NOTE, (i + 1) * NOTE)}|`;
      if (parts[i]) await this.edit(this.wall, parts[i].note, note);
      else await this.add(this.wall, note);
    }
    for (const extra of parts.slice(count)) await this.drop(this.wall, extra.note);
    this.lastBoard = text;
    this.published = version;
    this.saidAt = 0;
    await this.say();
  }
  private async fetchBoard(version: string) {
    const parts: string[] = [];
    let count = Infinity;
    const pictures = new Map<string, string>();
    for (const row of await this.rows(this.wall)) {
      // Only the owner's window speaks for the studio.
      if (!this.people.get(row.author.person ?? "")?.owner) continue;
      const [head, body = ""] = row.text.split("\n");
      const value = parse(head);
      if (value?.k === "part" && value.v === version && typeof value.i === "number") {
        parts[value.i] = body.slice(0, -1);
        count = Number(value.n);
      } else if (value?.k === "picture" && typeof value.path === "string") pictures.set(value.path, body);
    }
    // Caught in the middle of a change. The next round reads the rest.
    if (parts.filter((p) => p !== undefined).length !== count) return;
    const board: Board = JSON.parse(parts.join(""));
    for (const [path, image] of this.images)
      if (!pictures.has(path)) {
        image?.close();
        this.images.delete(path);
      }
    for (const [path, data] of pictures)
      if (!this.images.has(path)) this.images.set(path, await unpack(data).catch(() => null));
    this.board = board;
    this.shown = version;
    this.hooks.changed(true);
  }
  // Pictures of the games, for a page that may not read the project's files.
  get pictures() {
    return this.images;
  }

  // Which run a worker is on. Members may not list runs, but may follow each chat.
  async runOf(conversation: string) {
    const abort = new AbortController();
    const res = await this.shell.fetchResponse(`/api/durable/conversations/${conversation}/live`, {
      signal: abort.signal,
    });
    const reader = res.body?.pipeThrough(new TextDecoderStream()).getReader();
    let text = "";
    try {
      while (reader && !text.includes("\n\n")) {
        const { value, done } = await reader.read();
        if (done) break;
        text += value;
      }
    } finally {
      abort.abort();
    }
    const run = parse(/^data: (.*)$/m.exec(text)?.[1] ?? "")?.runId;
    return typeof run === "string" ? run : "";
  }

  // Make the project shareable and return a link that lets one person in.
  async invite(cwd: string, address: string) {
    if (cwd !== this.folder) {
      this.reset();
      this.folder = cwd;
    }
    if (!this.workspace) {
      if (!this.folder) throw new Error("Open a project first.");
      const name = this.folder.split("/").filter(Boolean).at(-1) || "Studio";
      await this.api("/api/coding/projects", "POST", { name, folder: this.folder });
      this.workspace = (await this.projects()).find((p) => p.folder === this.folder)?.id ?? "";
      if (!this.workspace) throw new Error("Roam did not open this folder as a project.");
    }
    await this.books();
    await this.openBooks();
    const { url } = await this.api<{ url: string }>("/api/things/invites", "POST", {
      workspace: this.workspace,
      role: "member",
      uses: "one",
    });
    this.dueAt = 0;
    const { pathname, hash } = new URL(url, address);
    return new URL(pathname + hash, address).href;
  }
  leave() {
    if (this.mine) void this.drop(this.floor, this.mine, true);
    this.mine = this.said = "";
  }
  stop() {
    this.stopped = true;
    this.leave();
    for (const image of this.images.values()) image?.close();
  }
}

function thumbnail(image: ImageBitmap) {
  const canvas = document.createElement("canvas");
  canvas.width = 384;
  canvas.height = 216;
  canvas.getContext("2d")?.drawImage(image, 0, 0, 384, 216);
  for (let quality = 0.7; quality > 0.05; quality -= 0.15) {
    const data = canvas.toDataURL("image/webp", quality);
    if (data.length < NOTE) return data;
  }
}
// The page's policy forbids fetching data: addresses.
function unpack(data: string) {
  const [, type, body] = /^data:(image\/[a-z]+);base64,(.+)$/.exec(data) ?? [];
  const bytes = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  return createImageBitmap(new Blob([bytes], { type }));
}
