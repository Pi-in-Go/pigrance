import type { PiGRoamShell } from "@pig-roam/app/v1/web";

// Browsers offer crypto.randomUUID only on this computer or over https. Coworkers use neither.
export const uid = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
export const quote = (text: string) => "'" + text.replaceAll("'", "'\\''") + "'";

// Unlike shell.runShellCommand, this leaves no trace in the selected worker's chat.
export function run(shell: PiGRoamShell, cwd: string, command: string) {
  return shell.apiFetch<{ output: string; exitCode: number }>("/api/chat/shell", {
    method: "POST",
    body: JSON.stringify({ command, cwd }),
  });
}

export async function readFile(shell: PiGRoamShell, cwd: string, path: string) {
  const { content } = await shell.apiFetch<{ content: string }>(
    `/api/workspace/file?cwd=${encodeURIComponent(cwd)}&path=${encodeURIComponent(path)}`,
  );
  return content;
}

// Rooms, people and productions live in the workspace's .lumon/studio.json, so every browser
// and the Roam app show the same studio.
class Store {
  cwd = "";
  ready = false;
  private shell?: PiGRoamShell;
  private values: Record<string, unknown> = {};
  private pending: Record<string, unknown> = {};
  private saving: Promise<unknown> = Promise.resolve();
  private failed: (e: unknown) => void = () => {};
  private changed: () => void = () => {};
  private version = 0;
  // An invited director can't write the file. The owner's window does it for them.
  private send?: (key: string, value: unknown) => Promise<unknown>;
  private sent = new Map<string, unknown>();

  open(
    shell: PiGRoamShell,
    cwd: string,
    failed: (e: unknown) => void,
    changed: () => void = () => {},
    send?: (key: string, value: unknown) => Promise<unknown>,
  ) {
    this.shell = shell;
    this.failed = failed;
    this.changed = changed;
    this.send = send;
    this.sent.clear();
    this.cwd = cwd;
    this.ready = false;
    this.values = {};
    this.pending = {};
  }
  get mine() {
    return !this.send;
  }
  // What the owner's window says the studio is. A change still on its way there stays visible here.
  adopt(values: Record<string, unknown>) {
    this.values = { ...values };
    for (const [key, value] of this.sent) this.values[key] = value;
    this.ready = true;
  }
  // Resolves to whether anything changed since the last load.
  async load() {
    const { shell, cwd } = this;
    if (!shell || !cwd || this.send) return false;
    await this.saving;
    const version = this.version;
    let next: Record<string, unknown> = {};
    try {
      const value: unknown = JSON.parse(await readFile(shell, cwd, ".lumon/studio.json"));
      if (value && typeof value === "object") next = { ...value };
    } catch (e) {
      const missing = e instanceof Error && "status" in e && e.status === 404;
      if (!missing) throw e;
    }
    // A value changed here while the file was on its way is newer than the file.
    if (cwd !== this.cwd || version !== this.version) return false;
    const changed = !this.ready || JSON.stringify(next) !== JSON.stringify(this.values);
    this.values = next;
    this.ready = true;
    return changed;
  }
  get(key: string) {
    return this.values[key];
  }
  entries() {
    return Object.entries(this.values);
  }
  set(key: string, value: unknown) {
    if (JSON.stringify(this.values[key]) === JSON.stringify(value)) return;
    this.values[key] = value;
    this.version++;
    queueMicrotask(this.changed);
    if (this.send) {
      this.sent.set(key, value);
      this.send(key, value)
        .catch(this.failed)
        .finally(() => {
          if (this.sent.get(key) === value) this.sent.delete(key);
        });
      return;
    }
    const first = Object.keys(this.pending).length === 0;
    this.pending[key] = value ?? null;
    if (first) queueMicrotask(() => this.flush());
  }
  private flush() {
    const { shell, cwd } = this;
    if (!shell) return;
    this.saving = this.saving.then(async () => {
      const set = this.pending;
      this.pending = {};
      if (!Object.keys(set).length) return;
      const { exitCode, output } = await run(shell, cwd, `studio-state ${quote(JSON.stringify({ set }))}`);
      if (exitCode !== 0) throw new Error(`Could not save the studio: ${output.slice(-300)}`);
    });
    this.saving = this.saving.catch(this.failed);
  }
  // Change one value only if it still is what the caller started from.
  async claim(key: string, value: unknown, from: unknown) {
    const { shell, cwd } = this;
    if (!shell) return false;
    await this.saving;
    const patch = { set: { [key]: value ?? null }, if: { [key]: from ?? null } };
    const { exitCode, output } = await run(shell, cwd, `studio-state ${quote(JSON.stringify(patch))}`);
    if (exitCode === 3) {
      await this.load();
      return false;
    }
    if (exitCode !== 0) throw new Error(`Could not save the studio: ${output.slice(-300)}`);
    this.version++;
    if (cwd === this.cwd) this.values[key] = value;
    return true;
  }
}
export const store = new Store();

// Before this file existed, rooms, seats and looks were kept in one browser. Bring them over once.
export function importBrowserStudio(cwd: string) {
  if (store.entries().length) return;
  const old = (key: string): unknown => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "null");
    } catch {
      return null;
    }
  };
  const rooms = old("studio.rooms.v1");
  if (rooms && typeof rooms === "object" && "rooms" in rooms && Array.isArray(rooms.rooms))
    for (const room of rooms.rooms) if (room?.cwd === cwd && room.id) store.set("room:" + room.id, room);
  const seats = old("studio.seats.v1:" + cwd);
  if (Array.isArray(seats)) for (const [id, slot] of seats) store.set("seat:" + id, slot);
  const looks = "lumon.casting.v1.desk:";
  for (const key of Object.keys(localStorage))
    if (key.startsWith(looks)) store.set("cast:" + key.slice(looks.length), old(key));
}
