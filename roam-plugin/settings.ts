import type { PiGRoamShell, ShellState } from "@pig-roam/app/v1/web";
import { providerOf } from "./access";
import { breed, dress, plain, talksOnly } from "./casting";
import { portrait } from "./characters";
import { el, field } from "./dom";
import { quote, run, store } from "./store";

// What only the studio's owner sets up: models, harnesses and who can reach the studio.
export type Tab = "models" | "harnesses" | "sharing";
interface Host {
  shell: PiGRoamShell;
  modal: HTMLDialogElement;
  signal: AbortSignal;
  view(): ShellState;
  dialog(title: string, code: string): void;
  button(label: string, action: () => unknown, cls?: string): HTMLButtonElement;
  notify(message: string): void;
  invite(): Promise<void>;
}
interface Accounts {
  providers: { id: string; name: string }[];
  signedIn: string[];
  borrowed: boolean;
  mac: string[];
}
interface Sharing {
  url: string;
  // Started on the network, so it can't be taken off it from here.
  always: boolean;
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

  private port = Number(location.port) || 80;
  shared = () => this.answer<Sharing>(`studio-share status ${this.port}`);

  // Take in the harnesses installed on this computer. Those without file tools can't join a game team.
  async discover() {
    const list = await this.answer<{ id: string; builds: boolean }[]>("studio-harnesses");
    store.set(
      "talkers",
      list.filter((h) => !h.builds).map((h) => h.id),
    );
    await this.host.shell.refreshData();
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
    ] as const) {
      const b = host.button(label, () => this.open(id));
      b.ariaPressed = String(id === tab);
      tabs.append(b);
    }
    body.append(el("p", "", "Loading…"));
    host.modal.append(tabs, body);
    const parts = await this[tab]();
    if (body.isConnected) body.replaceChildren(...parts);
  }

  private async models() {
    const { host } = this;
    const [accounts, setup, flows] = await Promise.all([
      this.answer<Accounts>("studio-login list"),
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
      if (accounts.signedIn.includes(id)) {
        if (!accounts.borrowed)
          row.append(
            host.button("Sign out", async () => {
              await this.command(`studio-login logout ${quote(id)}`);
              await this.changed();
            }),
          );
      } else if (known?.disconnect)
        row.append(
          host.button("Remove", async () => {
            await this.api("/api/providers/setup/disconnect", { provider: id });
            await this.changed();
          }),
        );
      ready.append(row);
    }
    if (!ids.size) ready.append(el("p", "", "Nothing yet. Workers can't start without a model."));
    parts.push(ready);
    if (accounts.borrowed)
      parts.push(
        el("p", "", "The accounts are the ones PiG is signed in to on this computer."),
        host.button("Stop using this computer's PiG accounts", async () => {
          await this.command("studio-login return");
          await this.changed();
        }),
      );
    else if (accounts.mac.length && !accounts.signedIn.length)
      parts.push(
        host.button(
          `Use PiG's accounts on this computer (${accounts.mac.join(", ")})`,
          async () => {
            await this.command("studio-login borrow");
            await this.changed();
          },
          "primary",
        ),
      );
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
          accounts.borrowed
            ? el("small", "", "To sign in here, first stop using this computer's PiG accounts.")
            : host.button("Sign in with an account", () => this.signIn(id, names.get(id) ?? id), "primary"),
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
    await this.command(`studio-login start ${quote(id)}`);
    host.dialog(name, "Models   /   Sign in");
    const said = el("p", "b2-said"),
      reply = el("input"),
      row = el("div", "b2-row");
    reply.placeholder = "Answer, code or pasted address. Often empty.";
    const send = host.button(
      "Send",
      async () => {
        await this.command(`studio-login answer ${quote(reply.value)}`);
        reply.value = "";
      },
      "primary",
    );
    reply.onkeydown = (e) => {
      if (e.key === "Enter") send.click();
    };
    row.append(
      host.button("Cancel", async () => {
        await this.command("studio-login cancel");
        await this.open("models");
      }),
      send,
    );
    host.modal.append(said, reply, row);
    let shown = "";
    while (said.isConnected && host.modal.open && !host.signal.aborted) {
      const { running, ok, text } = await this.answer<{ running: boolean; ok: boolean; text: string }>(
        "studio-login read",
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
    await this.command("studio-login cancel");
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
    const list = el("div", "b2-people");
    for (const h of host.view().harnesses.filter((h) => h.available !== false)) {
      const row = el("div", "b2-person"),
        photo = el("span", "b2-photo"),
        info = el("span");
      photo.append(portrait(dress(h.id, plain), 96));
      info.append(
        el("strong", "", h.name || h.id),
        el("small", "", talksOnly(h.id) ? "Talks only: no file tools" : "Builds games"),
      );
      row.title = [h.id, breed(h.id).nature].filter(Boolean).join(": ");
      row.append(photo, info);
      list.append(row);
    }
    return [
      el(
        "p",
        "",
        "Every PiG harness installed on this computer. Install another, such as oh-my-pig, and look again. All of them use the studio's models.",
      ),
      list,
      host.button(
        "Look again",
        async () => {
          await this.discover();
          await this.open("harnesses");
        },
        "primary",
      ),
    ];
  }

  private async sharing() {
    const { host } = this;
    const { url, always, addresses } = await this.shared();
    if (url) {
      const at = el("input");
      at.readOnly = true;
      at.value = url;
      const row = el("div", "b2-row");
      if (!always)
        row.append(
          host.button("Stop sharing", async () => {
            await this.command("studio-share stop");
            await this.open("sharing");
          }),
        );
      row.append(host.button("Invite a coworker", () => host.invite(), "primary"));
      return [
        field("Coworkers reach this studio at", at),
        el(
          "p",
          "",
          always
            ? "It was started with --share, so it stays on the network until you stop it in the terminal."
            : "Only people you invite get in. Sharing ends when you stop it or close PiG Roam.",
        ),
        row,
      ];
    }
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
          await this.command(`studio-share start ${this.port} ${quote(network.value)}`);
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
