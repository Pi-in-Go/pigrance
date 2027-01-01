import type { PiGRoamShell, ShellState } from "@pig-roam/app/v1/web";
import { EVERYONE, ownRule, providerOf } from "./access";
import { breed, crew, dress, plain, type Member } from "./casting";
import { portrait } from "./characters";
import { el, field } from "./dom";
import { quote, run, store } from "./store";
import type { Voice } from "./voice";

// What only the studio's owner sets up: accounts, workers, tools, friends and voice.
export type Tab = "models" | "harnesses" | "tools" | "sharing" | "voice" | "setup";
interface Host {
  shell: PiGRoamShell;
  modal: HTMLDialogElement;
  signal: AbortSignal;
  view(): ShellState;
  dialog(title: string, code: string): void;
  button(label: string, action: () => unknown, cls?: string): HTMLButtonElement;
  notify(message: string): void;
  error(reason: unknown): void;
  invite(): Promise<void>;
  // The choice of what new teams think with.
  thinksWith(): HTMLElement;
  voice: Voice;
  limits(then: () => unknown): void;
  changed(): void;
}
interface Ready {
  node: boolean;
  // The studio's own folder, when this is another one.
  studio?: string;
  kit?: "ready" | "installing" | "failed";
  error?: string;
  missing?: string[];
}
// One of tools.json, and what is here of it.
interface Shelved {
  id: string;
  title: string;
  about: string;
  // What is left to do in the program itself.
  then: string;
  get: string;
  from: string;
  installed: boolean;
  added: boolean;
}
interface Found {
  id: string;
  title: string;
  about: string;
  // The address whose owner published it.
  from: string;
  runs: string;
  // It runs somewhere else.
  online: boolean;
  needs: { name: string; about: string; secret: boolean }[];
}
interface Accounts {
  providers: { id: string; name: string }[];
  signedIn: string[];
}
interface Sharing {
  url: string;
  addresses: { address: string; name: string }[];
}
interface Attempt {
  attempt: string;
  status: "working" | "done" | "ended";
  message?: string;
  prompt: null | {
    prompt: string;
    type: string;
    message: string;
    placeholder?: string;
    options?: { option: string; label: string }[];
  };
}
interface Provider {
  id: string;
  name: string;
  disconnect: boolean;
}
const OTHER = "other";

export class Settings {
  constructor(private host: Host) {}

  private async folder() {
    // Right after opening, Roam has not said yet which project this is.
    for (let i = 0; i < 80 && !this.host.view().cwd; i++) await pause(100);
    return this.host.view().cwd;
  }
  private async command(line: string) {
    const { exitCode, output } = await run(this.host.shell, await this.folder(), line);
    if (exitCode !== 0) throw new Error(/Error: (.+)/.exec(output)?.[1] ?? output.trim().slice(-300));
    return output;
  }
  private async answer<T>(line: string): Promise<T> {
    const output = await this.command(line);
    return JSON.parse(output.trim().split("\n").at(-1) ?? "");
  }
  private api<T>(path: string, body?: unknown, method = body ? "POST" : "GET") {
    return this.host.shell.apiFetch<T>(path, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
  }

  ready?: Ready;
  private script?: string;
  // Everything the plugin needs beside PiG Roam comes with it: this puts its commands in the project and fetches the
  // game kit the first time.
  async prepare(retry = "") {
    if (!this.script) {
      const { plugins } = await this.api<{ plugins: { name: string; path: string }[] }>("/api/plugins");
      const at = plugins.find((p) => p.name === "@pi-in-go/pigrance")?.path;
      if (!at) throw new Error("PiG Roam does not list Pigrance. Press ⌘K, type apply, then Apply changes.");
      this.script = `sh ${quote(at + "/commands/setup.sh")}`;
    }
    const cwd = await this.folder();
    const ready = await this.answer<Ready>(`${this.script} ${retry}`);
    if (cwd !== this.host.view().cwd) return;
    this.ready = ready;
    this.host.changed();
    if (ready.kit === "installing")
      setTimeout(() => {
        if (!this.host.signal.aborted) void this.prepare().catch(() => {});
      }, 3000);
    return ready;
  }
  // What stops a game from being made or tested here, in a few words.
  problem() {
    const { ready } = this;
    if (!ready) return "";
    if (!ready.node) return "Node.js is missing";
    if (ready.kit === "installing") return "Fetching the game kit…";
    if (ready.kit === "failed") return "The game kit did not install";
    return ready.missing?.length ? `${ready.missing.join(" and ")} missing` : "";
  }
  // The same when waiting does not help.
  stuck() {
    const problem = this.ready?.kit === "installing" ? "" : this.problem();
    return problem && `${problem}. Settings, Setup, says what to do.`;
  }

  private port = Number(location.port) || 80;
  shared = () => this.answer<Sharing>(`.lumon/bin/studio-share status ${this.port}`);

  // Ask everything on this computer that could work here what it can do. New ones join while Roam runs.
  async discover(again = "") {
    const list = await this.answer<Member[]>(`.lumon/bin/studio-harnesses ${again}`);
    if (JSON.stringify(list) !== JSON.stringify(crew())) store.set("crew", list);
    const offered = new Set(this.host.shell.getState().harnesses.map((h) => h.id));
    const works = new Set(list.filter((m) => m.runs).map((m) => m.id));
    if (
      [...works].some((id) => !offered.has(id)) ||
      list.some((m) => !m.runs && m.kind !== "pig" && offered.has(m.id))
    )
      await this.host.shell.refreshData();
    this.host.changed();
  }

  // `search` is what somebody asked for, such as a tool.
  async open(tab: Tab = "models", search = "") {
    const { host } = this;
    host.dialog("Studio settings", "B2   /   Owner only");
    const tabs = el("div", "b2-row b2-tabs"),
      body = el("div", "b2-settings");
    for (const [id, label] of [
      ["models", "AI accounts"],
      ["harnesses", "Workers"],
      ["tools", "Tools"],
      ["sharing", "Friends"],
      ["voice", "Voice"],
      ["setup", "Setup"],
    ] as const) {
      const b = host.button(label, () => this.open(id));
      b.ariaPressed = String(id === tab);
      tabs.append(b);
    }
    body.append(el("p", "", "Loading…"));
    host.modal.append(tabs, body);
    const parts = await this[tab](search);
    if (body.isConnected) body.replaceChildren(...parts);
  }

  private async models() {
    const { host } = this;
    const [accounts, setup, flows] = await Promise.all([
      this.answer<Accounts>(".lumon/bin/studio-login list"),
      this.api<{ providers: Provider[]; apis: string[] }>("/api/providers/setup"),
      this.api<{ providers: { id: string; name: string; methods: { method: string }[] }[] }>(
        "/api/providers/oauth/flows",
      ),
    ]);
    const parts: HTMLElement[] = host.view().models.length ? [host.thinksWith()] : [];
    parts.push(el("span", "b2-code", "Ready to use"));
    const ready = el("div", "b2-list");
    const groups = Map.groupBy(host.view().models, (m) => providerOf(m.id));
    const ids = new Set([...groups.keys(), ...accounts.signedIn]);
    for (const id of ids) {
      const count = groups.get(id)?.length ?? 0;
      const known = setup.providers.find((p) => p.id === id);
      const row = el("div", "b2-row"),
        info = el("span");
      info.append(
        el("strong", "", known?.name ?? id),
        el(
          "small",
          "",
          count ? `${count} model${count === 1 ? "" : "s"}` : "Signed in, but it offers no models",
        ),
      );
      row.append(info);
      if (!accounts.signedIn.includes(id) && known?.disconnect)
        row.append(
          host.button("Remove", async () => {
            await this.api("/api/providers/setup/disconnect", { provider: id });
            await this.changed();
          }),
        );
      ready.append(row);
    }
    if (!ids.size) ready.append(el("p", "", "Nothing yet. Workers can't start without a model."));
    parts.push(ready, el("p", "", "The same accounts PiG uses on this computer."));
    parts.push(el("span", "b2-code", "Add an account"));
    const pick = el("select"),
      form = el("div", "b2-settings");
    pick.ariaLabel = "Provider";
    const names = new Map(accounts.providers.map((p) => [p.id, p.name]));
    for (const p of flows.providers) if (!names.has(p.id)) names.set(p.id, p.name);
    pick.append(
      new Option("Choose a provider…", ""),
      new Option("Another server: Ollama, LM Studio, a proxy…", OTHER),
    );
    for (const [id, name] of [...names].sort((a, b) => a[1].localeCompare(b[1])))
      pick.append(new Option(name, id));
    pick.onchange = () => {
      form.replaceChildren();
      const id = pick.value;
      if (id === OTHER) return form.append(...this.server(setup.apis));
      const row = el("div", "b2-row");
      if (accounts.providers.some((p) => p.id === id))
        row.append(
          host.button("Sign in with an account", () => this.signIn(id, names.get(id) ?? id), "primary"),
        );
      if (flows.providers.some((p) => p.id === id && p.methods.some((m) => m.method === "apiKey")))
        row.append(host.button("Use an API key", () => this.key(id, form)));
      form.append(row);
    };
    parts.push(pick, form);
    return parts;
  }
  // Roam remembers its list of models for a minute, an empty one too. Any change of a provider makes it look again.
  private async changed() {
    await this.api("/api/providers/setup/disconnect", { provider: "pigrance-look-again" });
    await this.host.shell.refreshData();
    const count = this.host.view().models.length;
    this.host.notify(count ? `${count} models ready.` : "No models are ready yet.");
    await this.open("models");
  }

  private async signIn(id: string, name: string) {
    const { host } = this;
    await this.command(`.lumon/bin/studio-login start ${quote(id)}`);
    host.dialog(name, "AI accounts   /   Sign in");
    const said = el("p", "b2-said"),
      reply = el("input"),
      row = el("div", "b2-row");
    reply.placeholder = "Answer, code or pasted address. Often empty.";
    const send = host.button(
      "Send",
      async () => {
        await this.command(`.lumon/bin/studio-login answer ${quote(reply.value)}`);
        reply.value = "";
      },
      "primary",
    );
    reply.onkeydown = (e) => {
      if (e.key === "Enter") send.click();
    };
    row.append(
      host.button("Cancel", async () => {
        await this.command(".lumon/bin/studio-login cancel");
        await this.open("models");
      }),
      send,
    );
    host.modal.append(said, reply, row);
    let shown = "";
    while (said.isConnected && host.modal.open && !host.signal.aborted) {
      const { running, ok, text } = await this.answer<{ running: boolean; ok: boolean; text: string }>(
        ".lumon/bin/studio-login read",
      );
      if (text !== shown) {
        shown = text;
        said.replaceChildren(...linked(text.trim()));
      }
      if (!running) {
        if (ok) return this.changed();
        reply.remove();
        row.replaceChildren(host.button("Back", () => this.open("models")));
        return;
      }
      await pause(700);
    }
    await this.command(".lumon/bin/studio-login cancel");
  }

  // Roam asks what this provider needs, keeps it in its vault and gives it to the workers.
  private async key(id: string, form: HTMLElement) {
    const { host } = this;
    const step = async (now: Attempt): Promise<void> => {
      if (now.status === "done") return this.changed();
      if (now.status === "ended") throw new Error(now.message || "That did not work.");
      const { prompt } = now;
      const at = `/api/providers/oauth/attempts/${encodeURIComponent(now.attempt)}`;
      if (!prompt) {
        await pause(400);
        return step(await this.api<Attempt>(at));
      }
      let input: HTMLInputElement | HTMLSelectElement;
      if (prompt.options?.length) {
        input = el("select");
        for (const o of prompt.options) input.append(new Option(o.label, o.option));
      } else {
        input = el("input");
        input.type = prompt.type === "secret" ? "password" : "text";
        input.placeholder = prompt.placeholder ?? "";
        input.autocomplete = "off";
      }
      form.replaceChildren(
        field(prompt.message, input),
        host.button(
          "Save",
          async () =>
            step(await this.api<Attempt>(`${at}/answer`, { prompt: prompt.prompt, value: input.value })),
          "primary",
        ),
      );
      input.focus();
    };
    await step(await this.api<Attempt>("/api/providers/oauth/start", { provider: id, method: "apiKey" }));
  }

  private server(apis: string[]) {
    const { host } = this;
    const name = el("input"),
      address = el("input"),
      api = el("select"),
      key = el("input"),
      models = el("input");
    name.placeholder = "Ollama, or whose key it is";
    address.placeholder = "http://127.0.0.1:11434/v1";
    for (const id of apis) api.append(new Option(id, id));
    key.type = "password";
    key.autocomplete = "off";
    key.placeholder = "Leave empty for a local server";
    models.placeholder = "Names with commas between, or empty to ask the server";
    const grid = el("div", "b2-fields");
    grid.append(field("Name", name), field("Speaks", api));
    return [
      grid,
      field("Address", address),
      field("API key", key),
      field("Models", models),
      host.button(
        "Add provider",
        async () => {
          const base = address.value.trim().replace(/\/+$/, "");
          if (!/^https?:\/\/[^\s]+$/.test(base))
            throw new Error("An address starts with http:// or https://.");
          let ids = models.value
            .split(",")
            .map((m) => m.trim())
            .filter(Boolean);
          if (!ids.length) {
            const { output } = await run(
              host.shell,
              await this.folder(),
              `curl -s -m 6 ${quote(base + "/models")}`,
            );
            try {
              ids = JSON.parse(output).data.map((m: { id: string }) => m.id);
            } catch {
              ids = [];
            }
          }
          if (!ids.length) throw new Error("The server did not list its models. Type their names.");
          const { provider } = await this.api<{ provider: { id: string } }>("/api/providers/setup/make", {
            name: name.value.trim(),
            address: base,
            api: api.value,
            key: key.value || "none",
          });
          for (const id of ids)
            await this.api("/api/providers/setup/model", {
              provider: provider.id,
              model: id,
              definition: { id },
            });
          await this.changed();
        },
        "primary",
      ),
    ];
  }

  private async harnesses() {
    const { host } = this;
    const names = new Map(host.shell.getState().harnesses.map((h) => [h.id, h.name]));
    const folders = await this.answer<{ all: string[]; added: string[] }>(
      ".lumon/bin/studio-harnesses folders",
    );
    const edit = async (args: string, then = "") => {
      await this.command(`.lumon/bin/studio-harnesses ${args}`);
      await this.discover();
      if (then) host.notify(then);
      await this.open("harnesses");
    };
    const group = (kind: Member["kind"], title: string, about: string) => {
      const ready = el("div", "b2-people"),
        broken = el("details", "b2-list"),
        why = el("summary");
      broken.append(why);
      for (const m of crew()) {
        if (m.kind !== kind) continue;
        const name = m.name || names.get(m.id) || m.id,
          info = el("span");
        const remove = () =>
          host.button("Remove", () => edit(`remove-agent ${quote(m.id.replace(/^pig-acp-/, ""))}`));
        if (m.runs) {
          const row = el("div", "b2-person"),
            photo = el("span", "b2-photo");
          photo.append(portrait(dress(m.id, plain), 96));
          const does = m.model || (m.builds ? "Builds games" : "Talks only: no file tools");
          info.append(el("strong", "", name), el("small", "", does));
          row.title = [m.id, breed(m.id).nature].filter(Boolean).join(": ");
          row.append(photo, info);
          if (m.added) row.append(remove());
          ready.append(row);
        } else {
          const row = el("div", "b2-row");
          info.append(el("strong", "", name), el("small", "", m.why ?? ""));
          row.append(info);
          if (m.added) row.append(remove());
          broken.append(row);
        }
      }
      const count = broken.childElementCount - 1;
      why.textContent = `${count} installed, but can't work here. See why`;
      return [el("span", "b2-code", title), el("p", "", about), ready, ...(count ? [broken] : [])];
    };
    const again = host.button(
      "Look again",
      async () => {
        await host.shell.refreshData();
        await this.discover("again");
        await this.open("harnesses");
      },
      "primary",
    );
    const piglet = el("input"),
      folder = el("input"),
      agent = el("input"),
      command = el("input");
    piglet.placeholder = "npm:name, git:address or a file";
    folder.placeholder = "~/my-piglets";
    agent.placeholder = "Goose";
    command.placeholder = "goose acp";
    const beside = (label: string, input: HTMLInputElement, does: string, act: () => unknown) => {
      const row = el("div", "b2-row");
      row.append(
        field(label, input),
        host.button(does, () => (input.value.trim() ? act() : input.focus())),
      );
      return row;
    };
    const places = el("div", "b2-list");
    for (const path of folders.all) {
      const row = el("div", "b2-row"),
        info = el("span");
      info.append(el("small", "", path));
      row.append(info);
      if (folders.added.includes(path))
        row.append(host.button("Remove", () => edit(`remove-folder ${quote(path)}`)));
      places.append(row);
    }
    const own = el("div", "b2-fields");
    own.append(field("Name", agent), field("Command that speaks ACP", command));
    const more = el("details", "b2-list");
    more.append(
      el("summary", "", "Add another agent or piglet"),
      own,
      host.button("Add agent", async () => {
        if (!agent.value.trim()) return agent.focus();
        if (!command.value.trim()) return command.focus();
        await edit(`add-agent ${quote(agent.value.trim())} ${quote(command.value.trim())}`);
      }),
      beside("Piglet", piglet, "Add", () =>
        edit(`add-piglet ${quote(piglet.value.trim())}`, "Piglet added."),
      ),
      places,
      beside("Take piglets from another folder too", folder, "Add folder", () =>
        edit(`add-folder ${quote(folder.value.trim())}`),
      ),
    );
    return [
      again,
      ...group("pig", "PiG", "New teams are made of these. Say “put Zora on Codex” to change somebody."),
      ...group(
        "agent",
        "Other agents",
        "The vendors' own programs on this computer, through the Agent Client Protocol. They work on your accounts there, with the model shown, or with the one you pick in the studio if they have it.",
      ),
      ...group("piglet", "Piglets", "Agents described in a file. They use the model you pick, like PiG."),
      more,
    ];
  }

  // Names of what was added, for the workers' briefs.
  async added() {
    const list = await this.answer<{ name: string; what: string }[]>(".lumon/bin/studio-tools list");
    store.set("tools", list.length ? list.map((t) => t.name) : undefined);
    return list;
  }
  private async tools(search: string) {
    const { host } = this;
    const [shelf, have] = await Promise.all([
      this.answer<Shelved[]>(".lumon/bin/studio-tools shelf"),
      this.added(),
    ]);
    const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
    const asked = (t: Shelved, wanted: string) =>
      plain(`${t.title} ${t.about}`).includes(wanted) || wanted.includes(t.id);
    const card = (title: string, about: string, state: string, ...actions: HTMLElement[]) => {
      const row = el("div", "b2-row"),
        info = el("span");
      info.append(el("strong", "", title), el("small", "", about));
      if (state) info.append(el("small", "b2-state", state));
      row.append(info, ...actions);
      return row;
    };
    const link = (label: string, to: string) => {
      const a = el("a", "", label);
      a.href = to;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      return a;
    };
    const remove = (name: string) =>
      host.button("Remove", async () => {
        await this.command(`.lumon/bin/studio-tools remove ${quote(name)}`);
        host.notify("Removed.");
        await this.open("tools");
      });
    const add = async (line: string, title: string, then = "") => {
      host.notify(`Connecting ${title}…`);
      const { works } = await this.answer<{ works: boolean }>(`.lumon/bin/studio-tools ${line}`);
      host.notify(
        works
          ? `${title} is connected. Everybody has it from their next task on.`
          : `${title} was added. ${then || "It does not answer yet."}`,
      );
      await this.open("tools");
    };
    const games = el("div", "b2-list");
    const checked = shelf.map((t) => {
      const row = card(
        t.title,
        t.about,
        t.added ? t.then : t.installed ? "" : `${t.title} is not on this computer yet.`,
        link("About", t.from),
        t.added
          ? remove(t.id)
          : t.installed
            ? host.button("Add", () => add(`take ${t.id}`, t.title, t.then), "primary")
            : link(`Get ${t.title}`, t.get),
      );
      games.append(row);
      return { t, row };
    });
    const others = el("div", "b2-list");
    for (const { name, what } of have)
      if (!shelf.some((t) => t.id === name)) others.append(card(name, what, "", remove(name)));
    const name = el("input"),
      start = el("input"),
      own = el("details", "b2-list"),
      fields = el("div", "b2-fields");
    name.placeholder = "My tool";
    start.placeholder = "A command, or https://…";
    fields.append(field("Name", name), field("Command or address", start));
    own.append(
      el("summary", "", "Connect your own MCP server"),
      fields,
      host.button("Add", async () => {
        if (!name.value.trim()) return name.focus();
        if (!start.value.trim()) return start.focus();
        await add(`own ${quote(name.value.trim())} ${quote(start.value.trim())}`, name.value.trim());
      }),
    );
    // One search for both: the checked ones first, then what anybody has published.
    const query = el("input"),
      found = el("div", "b2-settings"),
      row = el("div", "b2-row"),
      title = el("span", "b2-code", "Checked, for making games");
    query.type = "search";
    query.placeholder = "Search for a tool: Blender, sound, Discord…";
    query.ariaLabel = query.placeholder;
    query.value = search;
    let turn = 0;
    const find = async () => {
      const text = query.value.trim(),
        mine = ++turn;
      const some = checked.filter(({ t, row }) => !(row.hidden = !!text && !asked(t, plain(text))));
      title.hidden = games.hidden = !some.length;
      found.replaceChildren();
      host.modal.querySelector(":scope > .b2-warning")?.remove();
      if (!text) return;
      found.append(el("p", "", "Searching the public list…"));
      const all = await this.answer<Found[]>(`.lumon/bin/studio-tools search ${quote(text)}`).catch((e) => {
        if (mine !== turn) return [];
        found.replaceChildren();
        throw e;
      });
      // Somebody searched for something else meanwhile.
      if (mine !== turn) return;
      const list = el("div", "b2-list");
      list.append(
        ...all.map((f) =>
          card(
            f.title,
            f.about,
            `From ${f.from}. ${f.runs}`,
            host.button("Add", () => this.give(f, add)),
          ),
        ),
      );
      found.replaceChildren(
        el("span", "b2-code", "From the public list, not checked"),
        el(
          "p",
          "",
          all.length
            ? "Anybody can publish here. One that runs on this computer can do what you can do on it, and one online gets what your workers send it. Add only what you trust."
            : "Nothing found that can be started here.",
        ),
        list,
      );
    };
    const look = host.button("Search", () => void find().catch(host.error));
    query.onkeydown = (e) => {
      if (e.key === "Enter") look.click();
    };
    // Cleared with its own cross.
    query.oninput = () => query.value || look.click();
    const box = el("label");
    box.append(query);
    row.append(box, look);
    if (search) look.click();
    return [
      el(
        "p",
        "",
        "Programs your workers can use beside their own. Games made here run in a browser. To work in a Godot, Unity, Unreal or Roblox project, talk to a worker at their desk.",
      ),
      row,
      title,
      games,
      found,
      ...(others.childElementCount ? [el("span", "b2-code", "Also connected"), others] : []),
      own,
    ];
  }
  // Ask for what a server needs, such as a key, then add it.
  private async give(f: Found, add: (line: string, title: string) => Promise<void>) {
    const { host } = this;
    const line = (values: Record<string, string>) => `add ${quote(f.id)} ${quote(JSON.stringify(values))}`;
    host.dialog(f.title, "Tools   /   Add");
    const inputs = f.needs.map((n) => {
      const input = el("input");
      input.type = n.secret ? "password" : "text";
      input.autocomplete = "off";
      host.modal.append(field(n.name, input), ...(n.about ? [el("p", "", n.about)] : []));
      return [n.name, input] as const;
    });
    const row = el("div", "b2-row");
    row.append(
      host.button("Back", () => this.open("tools", f.title)),
      host.button(
        "Add",
        () =>
          add(line(Object.fromEntries(inputs.map(([name, input]) => [name, input.value.trim()]))), f.title),
        "primary",
      ),
    );
    host.modal.append(
      el(
        "p",
        "",
        `From ${f.from}. ${f.runs}. ${
          f.online ? "It gets what your workers send it." : "It can do what you can do on this computer."
        }`,
      ),
      row,
    );
  }

  private async voice() {
    const { host } = this;
    const { supported, ready, downloading, percent = 0, error } = await host.voice.status();
    const licence = el("a", "", "Licences");
    licence.href = host.shell.pluginAssetUrl("@pi-in-go/pigrance", "voice-LICENSES.txt");
    licence.target = "_blank";
    licence.rel = "noopener noreferrer";
    const about = el(
      "p",
      "",
      "Hold V and talk. What you say is turned into words on this computer and never leaves it as sound. It uses pi-speech by Mario Zechner. The voices may not be used to harm or deceive people. ",
    );
    about.append(licence);
    if (!supported) return [el("p", "", "Voice does not run on this kind of computer. Typing always works.")];
    if (ready) {
      const aloud = host.button(host.voice.aloud ? "Stop speaking aloud" : "Speak aloud", async () => {
        host.voice.mute(host.voice.aloud);
        await this.open("voice");
      });
      return [about, el("strong", "", "Voice is ready."), aloud];
    }
    if (downloading) {
      const bar = el("progress");
      bar.max = 100;
      bar.value = percent;
      setTimeout(() => {
        if (bar.isConnected && host.modal.open) void this.open("voice").catch(() => {});
      }, 1500);
      return [about, el("strong", "", `Getting voice, ${percent}%`), bar];
    }
    return [
      about,
      ...(error ? [el("div", "b2-warning", error)] : []),
      host.button(
        "Get voice (1.2 GB, once)",
        async () => {
          await host.voice.setup();
          await pause(800);
          await this.open("voice");
        },
        "primary",
      ),
    ];
  }

  private async setup() {
    const { host } = this;
    const ready = await this.prepare();
    if (!ready) return [];
    const list = el("div", "b2-list");
    const line = (name: string, state: string) => {
      const row = el("div", "b2-row"),
        info = el("span");
      info.append(el("strong", "", name), el("small", "", state));
      row.append(info);
      list.append(row);
    };
    if (!ready.node) {
      line("Node.js", "Missing. Install version 22 or newer from nodejs.org.");
      return [list, host.button("Look again", () => this.open("setup"), "primary")];
    }
    line("Node.js", "Ready");
    const kit = {
      ready: "Ready",
      installing: "Being fetched. This takes a minute.",
      failed: "Did not install",
    };
    line(
      "Game kit: Phaser, three.js, Rapier, playtests",
      ready.kit ? kit[ready.kit] : "Waits for a project folder",
    );
    const missing = (name: string) => ready.missing?.includes(name);
    line("Google Chrome", missing("Google Chrome") ? "Missing. Playtests need it." : "Ready");
    line("FFmpeg", missing("FFmpeg") ? "Missing. Recordings need it: brew install ffmpeg" : "Ready");
    const parts: HTMLElement[] = [list];
    if (ready.error) parts.push(el("pre", "", ready.error));
    parts.push(
      host.button(
        ready.kit === "failed" ? "Try again" : "Look again",
        async () => {
          if (ready.kit === "failed") await this.prepare("retry");
          await this.open("setup");
        },
        "primary",
      ),
    );
    return parts;
  }

  private async sharing() {
    const { host } = this;
    const { url, addresses } = await this.shared();
    if (url) {
      const at = el("input");
      at.readOnly = true;
      at.value = url;
      const row = el("div", "b2-row");
      row.append(
        host.button("Stop sharing", async () => {
          await this.command(`.lumon/bin/studio-share stop ${this.port}`);
          await this.open("sharing");
        }),
        host.button("Invite a friend", () => host.invite(), "primary"),
      );
      return [
        field("Friends reach this studio at", at),
        el("p", "", "Only people you invite get in. Sharing ends when you stop it or close PiG Roam."),
        row,
      ];
    }
    if (!ownRule(EVERYONE))
      return [
        el(
          "p",
          "",
          "First choose the models your friends may use. What they start runs on your accounts, and until you choose they can use none.",
        ),
        host.button("Choose models", () => host.limits(() => this.open("sharing")), "primary"),
      ];
    if (!addresses.length) return [el("p", "", "This computer is on no network.")];
    const network = el("select");
    for (const { address, name } of addresses) network.append(new Option(`${address}  (${name})`, address));
    return [
      el(
        "p",
        "",
        "Let friends on your network walk in with a browser, and talk to the studio too. Each needs an invite from you. Share only on a network you trust. For friends elsewhere, choose a private one such as Tailscale.",
      ),
      field("Network", network),
      host.button(
        "Start sharing",
        async () => {
          await this.command(`.lumon/bin/studio-share start ${this.port} ${quote(network.value)}`);
          await this.open("sharing");
        },
        "primary",
      ),
    ];
  }
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
// Text with its web addresses as links.
function linked(text: string) {
  return text.split(/(https?:\/\/\S+)/).map((part, i) => {
    if (i % 2 === 0) return document.createTextNode(part);
    const a = el("a", "", part);
    a.href = part;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    return a;
  });
}
