import type { PiGRoamShell, ShellState } from "@pig-roam/app/v1/web";
import { EVERYONE, ownRule, providerOf } from "./access";
import { breed, crew, dress, plain, type Member } from "./casting";
import { portrait } from "./characters";
import { el, field } from "./dom";
import { quote, run, store } from "./store";

// What only the studio's owner sets up: models, harnesses and who can reach the studio.
export type Tab = "models" | "harnesses" | "sharing" | "tools";
interface Host {
  shell: PiGRoamShell;
  modal: HTMLDialogElement;
  signal: AbortSignal;
  view(): ShellState;
  dialog(title: string, code: string): void;
  button(label: string, action: () => unknown, cls?: string): HTMLButtonElement;
  notify(message: string): void;
  invite(): Promise<void>;
  limits(then: () => unknown): void;
  changed(): void;
}
interface Tools {
  node: boolean;
  // The project folder is the home folder or the top of the disk.
  homeless?: boolean;
  // The project the studio was last open in, if it is still there.
  last?: string;
  kit?: "ready" | "installing" | "failed";
  error?: string;
  missing?: string[];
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

  tools?: Tools;
  private setup?: string;
  // Everything the plugin needs beside PiG Roam comes with it: this puts its commands in the project and fetches the
  // game kit the first time.
  async prepare(retry = "") {
    if (!this.setup) {
      const { plugins } = await this.api<{ plugins: { name: string; path: string }[] }>("/api/plugins");
      const at = plugins.find((p) => p.name === "@pi-in-go/pigrance")?.path;
      if (!at) throw new Error("PiG Roam does not list Pigrance. Press ⌘K, type apply, then Apply changes.");
      this.setup = `sh ${quote(at + "/commands/setup.sh")}`;
    }
    const cwd = await this.folder();
    const tools = await this.answer<Tools>(`${this.setup} ${retry}`);
    if (cwd !== this.host.view().cwd) return;
    this.tools = tools;
    this.host.changed();
    if (tools.kit === "installing")
      setTimeout(() => {
        if (!this.host.signal.aborted) void this.prepare().catch(() => {});
      }, 3000);
    return tools;
  }
  // What stops a game from being made or tested here, in a few words.
  problem() {
    const { tools } = this;
    if (!tools) return "";
    if (!tools.node) return "Node.js is missing";
    if (tools.kit === "installing") return "Fetching the game kit…";
    if (tools.kit === "failed") return "The game kit did not install";
    return tools.missing?.length ? `${tools.missing.join(" and ")} missing` : "";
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

  async open(tab: Tab = "models") {
    const { host } = this;
    host.dialog("Studio settings", "B2   /   Owner only");
    const tabs = el("div", "b2-row b2-tabs"),
      body = el("div", "b2-settings");
    for (const [id, label] of [
      ["models", "Models"],
      ["harnesses", "Harnesses"],
      ["sharing", "Sharing"],
      ["tools", "Tools"],
    ] as const) {
      const b = host.button(label, () => this.open(id));
      b.ariaPressed = String(id === tab);
      tabs.append(b);
    }
    body.append(el("p", "", "Loading…"));
    host.modal.append(tabs, body);
    const parts = await this[tab === "tools" ? "kit" : tab]();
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
    const parts: HTMLElement[] = [el("span", "b2-code", "Ready to use")];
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
    parts.push(ready, el("p", "", "These are PiG's own accounts and servers on this computer."));
    parts.push(el("span", "b2-code", "Add a provider"));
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
    host.dialog(name, "Models   /   Sign in");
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
    return [
      again,
      ...group("pig", "PiG", "Every PiG harness installed on this computer."),
      ...group(
        "agent",
        "Other agents",
        "The vendors' own programs on this computer, through the Agent Client Protocol. They work on your accounts there, with the model shown, or with the one you pick in the studio if they have it.",
      ),
      own,
      host.button("Add agent", async () => {
        if (!agent.value.trim()) return agent.focus();
        if (!command.value.trim()) return command.focus();
        await edit(`add-agent ${quote(agent.value.trim())} ${quote(command.value.trim())}`);
      }),
      ...group("piglet", "Piglets", "Agents described in a file. They use the model you pick, like PiG."),
      beside("Add a piglet", piglet, "Add", () =>
        edit(`add-piglet ${quote(piglet.value.trim())}`, "Piglet added."),
      ),
      places,
      beside("Take piglets from another folder too", folder, "Add folder", () =>
        edit(`add-folder ${quote(folder.value.trim())}`),
      ),
    ];
  }

  private async kit() {
    const { host } = this;
    const tools = await this.prepare();
    if (!tools) return [];
    const list = el("div", "b2-list");
    const line = (name: string, state: string) => {
      const row = el("div", "b2-row"),
        info = el("span");
      info.append(el("strong", "", name), el("small", "", state));
      row.append(info);
      list.append(row);
    };
    if (!tools.node) {
      line("Node.js", "Missing. Install version 22 or newer from nodejs.org.");
      return [list, host.button("Look again", () => this.open("tools"), "primary")];
    }
    line("Node.js", "Ready");
    const kit = {
      ready: "Ready",
      installing: "Being fetched. This takes a minute.",
      failed: "Did not install",
    };
    line(
      "Game kit: Phaser, three.js, Rapier, playtests",
      tools.kit ? kit[tools.kit] : "Waits for a project folder",
    );
    const missing = (name: string) => tools.missing?.includes(name);
    line("Google Chrome", missing("Google Chrome") ? "Missing. Playtests need it." : "Ready");
    line("FFmpeg", missing("FFmpeg") ? "Missing. Recordings need it: brew install ffmpeg" : "Ready");
    const parts: HTMLElement[] = [list];
    if (tools.error) parts.push(el("pre", "", tools.error));
    parts.push(
      host.button(
        tools.kit === "failed" ? "Try again" : "Look again",
        async () => {
          if (tools.kit === "failed") await this.prepare("retry");
          await this.open("tools");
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
        host.button("Invite a coworker", () => host.invite(), "primary"),
      );
      return [
        field("Coworkers reach this studio at", at),
        el("p", "", "Only people you invite get in. Sharing ends when you stop it or close PiG Roam."),
        row,
      ];
    }
    if (!ownRule(EVERYONE))
      return [
        el(
          "p",
          "",
          "First choose the models coworkers may use. What they start runs on your PiG accounts, and until you choose they can use none.",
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
        "Let coworkers on your network walk in with a browser. Each needs an invite from you. The connection is not encrypted, so share only on a network you trust. For friends elsewhere, choose a private one such as Tailscale.",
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
