import type { PiGRoamShell, ShellState } from "@pig-roam/app/v1/web";
import {
  breed,
  cast,
  casting,
  castPicker,
  crew as members,
  dress,
  harnessName,
  harnessSelect,
  ownAccount,
  parseOutfit,
  plain,
  preferred,
  randomOutfits,
  randomPerson,
  talksOnly,
  unfit,
  type Outfit,
} from "./casting";
import { el, field } from "./dom";
import { Settings } from "./settings";
import { director, freshNames, personOf } from "./people";
import {
  assign as assignWork,
  harnessOf,
  jobs,
  Producer,
  production,
  productions,
  stages,
  temper,
  type Crew,
  type Job,
} from "./production";
import { quote, run, store, uid } from "./store";
import { portrait, type Look } from "./characters";
import { Party, type Args } from "./party";
import {
  agentRule,
  AGENTS,
  describe,
  EVERYONE,
  matches,
  mayUse,
  ownRule,
  providerOf,
  setRule,
} from "./access";
import { createScene, type Portal, type StudioScene, type Target } from "./scene";
import type { Desk } from "./workstation";
import { BANK, Seating, type Wing } from "./floor-plan";
import type { Transfer } from "./campus";
import { Directory, playable, valid as validRoom, type Room, type RoomKind } from "./rooms";
import type { Gear } from "./hands";
import { review, reportFile } from "./review";
import { installDictation } from "./dictation";

const meetings = {
  Progress: "Summarize files changed, checks run and your next step. File a desk report.",
  Blockers: "Describe concrete blockers or missing decisions, or confirm there are none.",
  "Code review": "Audit your changes for defects, edge cases and regressions. Fix the defects you find.",
  Challenge: "Stress-test your approach. What is most likely to break when the player starts the prototype?",
  Praise: "Strong work! Acknowledge briefly and choose the highest-leverage polish improvement next.",
};
const icons = {
  hire: "M9 12a4 4 0 1 0 0-8a4 4 0 0 0 0 8 M2 21v-2q0-4 7-4t7 4v2 M19 7v6m-3-3h6",
  meeting: "M2 5h15v11H9l-5 4v-4H2z M20 9h2v10h-2v3l-4-3h-5 M6 9h7M6 12h4",
  portal: "M4 21V4h16v17M9 21V7l8-2v16M12 14h.2",
  hr: "M4 20l5-5m-6 3l3 3m2-5 2-5 7-8q2-2 4 0t0 4l-8 7-5 2Z",
  bat: "M4 20l5-5m-6 3l3 3m2-5 2-5 7-8q2-2 4 0t0 4l-8 7-5 2Z",
  dart: "M4 20l6-6m2-2l7-7m-6 1l5 5M6 18l-2 2m4-6l4 4",
  walk: "M12 2l3 3m-3-3L9 5m3-3v20l3-3m-3 3-3-3M2 12l3-3m-3 3 3 3m-3-3h20l-3-3m3 3-3 3",
  game: "M7 8h10a5 5 0 0 1 5 5v1a4 4 0 0 1-7 2.6H9A4 4 0 0 1 2 14v-1a5 5 0 0 1 5-5zM7 11v4m-2-2h4M16 12h.2M18 14h.2",
  home: "M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6M9 12h6m-3-3v6",
};
function photo(look: Look) {
  const node = el("span", "b2-photo");
  node.append(portrait(look, 96));
  return node;
}
const avatar = (desk: Desk) => photo(desk.look);
function projectName(path: string) {
  return path.split("/").filter(Boolean).at(-1) || "Studio";
}
interface Report {
  summary: string;
  status: string;
  checkPassed?: boolean;
  portalCommand?: string;
  updatedAt?: string;
  question?: string;
  playtestUrl?: string;
  screenshotPath?: string;
}
function isReport(r: unknown): r is Report {
  return (
    !!r &&
    typeof r === "object" &&
    "summary" in r &&
    typeof r.summary === "string" &&
    "status" in r &&
    typeof r.status === "string" &&
    (!("checkPassed" in r) || typeof r.checkPassed === "boolean") &&
    (!("portalCommand" in r) || typeof r.portalCommand === "string") &&
    (!("playtestUrl" in r) || typeof r.playtestUrl === "string") &&
    (!("screenshotPath" in r) || typeof r.screenshotPath === "string") &&
    (!("question" in r) || typeof r.question === "string") &&
    (!("updatedAt" in r) || typeof r.updatedAt === "string")
  );
}
function totals(state: ShellState) {
  const t = state.sessionTokens;
  if (!t) return "";
  return [
    t.input != null ? `${t.input} in` : "",
    t.output != null ? `${t.output} out` : "",
    t.cacheRead ? `${t.cacheRead} cached` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

export function mountLumonStudioFloor(container: HTMLElement, shell: PiGRoamShell) {
  const lifetime = new AbortController(),
    { signal } = lifetime;
  const directory = new Directory();
  const party = new Party(shell, {
    spot: () => scene?.spot(),
    ownerName: director,
    pictures: () => shots,
    notify: (message) => notify(message),
    perform,
    board() {
      const { models, harnesses, activeModel, activeHarness } = view();
      return {
        values: Object.fromEntries(store.entries()),
        reports: [...reports],
        models: models.map(({ id, name }) => ({ id, name })) as ShellState["models"],
        harnesses: harnesses.map(({ id, name, available }) => ({
          id,
          name,
          available,
        })) as ShellState["harnesses"],
        activeModel,
        activeHarness,
        running: [...running.keys()],
      };
    },
    changed(board) {
      if (board && party.board) {
        store.adopt(party.board.values);
        void watchRuns();
        reports = new Map(party.board.reports.filter((r): r is [string, Report] => isReport(r[1])));
      }
      sync();
    },
  });
  // An invited director sees the owner's models, harnesses and folder through the shared board.
  function view(): ShellState {
    const state = shell.getState();
    if (party.owner) return { ...state, harnesses: state.harnesses.filter((h) => !unfit(h.id)) };
    const { board } = party;
    const models = (board?.models ?? []).filter((m) => mayUse(party.id, m.id));
    return {
      ...state,
      cwd: party.folder,
      models,
      harnesses: (board?.harnesses ?? []).filter(
        (h) => !ownAccount(h.id) || mayUse(party.id, agentRule(h.id)),
      ),
      activeModel: (models.find((m) => m.id === board?.activeModel) ?? models[0])?.id ?? "",
      activeHarness: board?.activeHarness ?? "",
    };
  }
  let reviewSession: AbortController | undefined;
  let speaking: SpeechSynthesisUtterance | undefined;
  function hush() {
    if (speaking) {
      window.speechSynthesis.cancel();
      speaking = undefined;
    }
  }
  const canvas = el("canvas", "b2-canvas");
  canvas.tabIndex = -1;
  canvas.ariaLabel = "Walkable studio. Click to capture the mouse, use WASD to walk, E to interact.";
  const header = el("div", "b2-location"),
    room = el("strong"),
    count = el("span");
  const chooseRoom = button("", roomDirectory, "b2-rooms");
  chooseRoom.ariaLabel = "Rooms";
  chooseRoom.append(room, el("span", "", "▾"));
  const stage = button("", () => gamePanel(directory.active), "b2-stage");
  const connect = button("Connect a model", () => settings.open("models"), "primary");
  connect.hidden = true;
  const tools = button("", () => settings.open("tools"));
  tools.hidden = true;
  header.append(el("b", "b2-number", "B2"), chooseRoom, count, stage, connect, tools);
  const producer = new Producer(shell, () => sync(), notify);
  const actions = el("nav", "b2-actions"),
    dock = el("nav", "b2-dock"),
    strip = el("div", "b2-directory");
  const toast = el("div", "b2-toast");
  toast.role = "status";
  const target = el("div", "b2-target"),
    reticle = el("div", "b2-reticle");
  const drawer = el("aside", "b2-drawer");
  drawer.hidden = true;
  const modal = el("dialog", "b2-modal");
  const settings = new Settings({
    shell,
    modal,
    signal,
    view,
    dialog,
    button,
    notify,
    invite,
    limits: (then) => limits(EVERYONE, "Everyone else", then),
    changed: () => sync(),
  });
  container.addEventListener(
    "settings",
    () => {
      if (party.owner) void settings.open().catch(error);
      else notify("Only the studio's owner can change these.");
    },
    { signal },
  );
  // Roam needs a moment to list its models.
  const settled = performance.now() + 6000;
  setTimeout(() => sync(), 6100);
  const traffic = el("div", "b2-transfers");
  traffic.ariaLive = "polite";
  const transit = new Map<string, Transfer>();
  const seating = new Seating();
  let wings: Wing[] = [],
    following = "",
    moving = "";
  container.replaceChildren(
    canvas,
    header,
    actions,
    strip,
    dock,
    reticle,
    target,
    drawer,
    toast,
    traffic,
    modal,
  );
  let scene: StudioScene | undefined,
    gear: Gear = "hands",
    timer = 0,
    inspected = "",
    tab: "monitor" | "diff" = "monitor";
  let desks: Desk[] = [],
    projects: Portal[] = [],
    reports = new Map<string, Report>(),
    // Conversation id to run id. The shell's streaming and activeRunId describe the run this
    // page follows, which can belong to a worker other than the selected one.
    running = new Map<string, string>(),
    followed: string | null = null,
    runsAsked = 0,
    runsShown = 0;
  let rosterKey = "",
    drawerKey = "",
    priorCwd = "",
    selection = 0,
    selecting = false;
  const drafts = new Map<string, string>();
  installDictation(container, signal, notify);
  modal.addEventListener("close", () => {
    if (modal.open || signal.aborted) return;
    reviewSession?.abort();
    modal.classList.remove("b2-wide");
    delete modal.dataset.game;
    modal.replaceChildren();
    scene?.syncInput();
  });
  function notify(message: string) {
    clearTimeout(timer);
    toast.textContent = message;
    timer = window.setTimeout(() => (toast.textContent = ""), 3800);
  }
  function error(reason: unknown) {
    const message = reason instanceof Error ? reason.message : String(reason);
    if (!modal.open) {
      notify(message);
      return;
    }
    modal.querySelector(".b2-warning")?.remove();
    const notice = el("div", "b2-warning", message);
    notice.role = "alert";
    modal.append(notice);
    notice.scrollIntoView({ block: "nearest" });
  }
  function button(label: string, action: () => unknown, cls = "") {
    const btn = el("button", cls, label);
    btn.type = "button";
    btn.onclick = async () => {
      try {
        const result = action();
        if (result instanceof Promise) {
          btn.disabled = true;
          await result;
        }
      } catch (e) {
        error(e);
      } finally {
        btn.disabled = false;
      }
    };
    return btn;
  }
  function control(icon: keyof typeof icons, label: string, key: string, click: () => unknown) {
    const btn = button(label, click);
    btn.title = label + (key ? `  (${key})` : "");
    btn.ariaLabel = label;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(svg.namespaceURI, "path");
    path.setAttribute("d", icons[icon]);
    svg.append(path);
    btn.replaceChildren(svg, el("span", "", label));
    if (key) btn.append(el("kbd", "", key));
    return btn;
  }
  function dialog(title: string, code: string) {
    delete modal.dataset.game;
    const top = el("div", "b2-row");
    top.append(
      el("span", "b2-code", code),
      button("×", () => modal.close(), "b2-close"),
    );
    modal.ariaLabel = title;
    modal.replaceChildren(top, el("h2", "", title));
    if (!modal.open) modal.showModal();
    scene?.syncInput();
  }
  modal.addEventListener("click", (e) => {
    if (e.target !== modal) return;
    const r = modal.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) modal.close();
  });
  function closeDesk() {
    hush();
    selection++;
    selecting = false;
    inspected = "";
    drawer.hidden = true;
    drawer.replaceChildren();
    sync();
    scene?.syncInput();
  }
  async function enterRoom(plan?: Room) {
    directory.enter(plan?.id ?? "");
    closeDesk();
    modal.close();
    scene?.jump("spawn");
    void refresh();
  }
  function roomDirectory() {
    const state = view(),
      active = directory.current();
    dialog("Room directory", "B2    /    Workspace");
    const list = el("div", "b2-rooms-list");
    list.append(
      button(
        `Main office  ·  ${wings[0]?.count ?? 0} unassigned`,
        () => enterRoom(),
        active ? "" : "primary",
      ),
    );
    for (const r of directory.entries) {
      const b = button(
        `${r.kind}  /  ${r.name}   ·   ${wings.find((w) => w.id === r.id)?.count ?? r.members.length}${production(r.id) ? `   ·   ${progress(r.id)}` : ""}`,
        () => enterRoom(r),
        active?.id === r.id ? "primary" : "",
      );
      list.append(b);
    }
    modal.append(
      el(
        "p",
        "",
        "Walk along the corridor behind the desks to reach neighboring rooms, or jump here. New desk bays open as teams grow.",
      ),
      list,
      button("Create room", () => editRoom(), "primary"),
    );
    if (active) modal.append(button("Edit room", () => editRoom(active)));
    const search = el("input");
    search.type = "search";
    search.placeholder = "Find a worker by name or role";
    search.ariaLabel = "Find worker";
    const people = el("div", "b2-rooms-list");
    function results() {
      people.replaceChildren();
      const query = search.value.trim().toLowerCase();
      for (const wing of wings)
        for (const [i, d] of wing.seats.entries()) {
          if (d.id.startsWith("seat:") || !`${d.name} ${d.role} ${d.harness}`.toLowerCase().includes(query))
            continue;
          const b = button(`${d.name}   ·   ${wing.name} / ${i + 1}`, async () => {
            if (wing.id !== (active?.id ?? "")) await enterRoom(wing.plan);
            else modal.close();
            await inspect(d.id);
          });
          people.append(b);
        }
      if (!people.childElementCount) people.append(el("small", "", "No matching workers"));
    }
    search.oninput = results;
    results();
    modal.append(search, people);
  }
  const roomName = (id: string) => directory.entries.find((r) => r.id === id)?.name ?? "Main office";
  async function visit(page: string) {
    const walker = party.walkers.get(page);
    if (!walker) return;
    if (walker.room !== directory.active)
      await enterRoom(directory.entries.find((r) => r.id === walker.room));
    else if (inspected || selecting) closeDesk();
    modal.close();
    scene?.visit(page);
  }
  function directors() {
    dialog("Directors", "B2   /   Who runs the studio");
    const card = el("div", "b2-row b2-profile"),
      face = photo(party.look);
    const name = el("input");
    name.value = party.name;
    name.maxLength = 32;
    name.disabled = !party.owner;
    card.append(
      face,
      field(party.owner ? "Your name" : "Your name in PiG Roam", name),
      button("New look", () => {
        party.wear(randomPerson());
        face.replaceChildren(portrait(party.look, 96));
      }),
    );
    modal.append(card);
    if (party.owner)
      modal.append(
        button("Save name", () => {
          store.set("director", name.value.trim() || undefined);
          modal.close();
        }),
      );
    modal.append(el("span", "b2-code", "On the floor now"));
    const list = el("div", "b2-people");
    for (const w of party.walkers.values()) {
      const chip = button("", () => visit(w.page), "b2-person");
      const info = el("span");
      info.append(el("strong", "", w.name), el("small", "", w.away ? "Away" : roomName(w.room)));
      chip.append(photo(w.look), info);
      list.append(chip);
    }
    if (!list.childElementCount) list.append(el("small", "", "Only you."));
    modal.append(list);
    if (!party.owner) return;
    modal.append(el("span", "b2-code", "Models and agents they may use"));
    const rules = el("div", "b2-rooms-list");
    for (const { id, name } of [...party.coworkers, { id: EVERYONE, name: "Everyone else" }]) {
      const own = ownRule(id);
      const text = !own && id !== EVERYONE ? "Same as everyone else" : describe(own);
      const here = [...party.walkers.values()].some((w) => w.person === id);
      rules.append(button(`${name}${here ? " (here now)" : ""}   ·   ${text}`, () => limits(id, name)));
    }
    modal.append(rules);
    modal.append(
      el(
        "p",
        "",
        "Coworkers can do what you do here: walk the floor, greenlight and play games, hire, talk to workers and stop them. The workers run on your computer with your models, so invite only people you trust.",
      ),
    );
    modal.append(
      button(
        "Invite a coworker",
        async () => {
          // Right after opening, Roam has not said yet which project this is.
          for (let i = 0; i < 80 && !view().cwd; i++)
            await new Promise((resolve) => setTimeout(resolve, 100));
          await invite();
        },
        "primary",
      ),
    );
  }
  // An invite is of no use until others can reach this studio.
  async function invite() {
    const { url } = await settings.shared();
    if (url) invitation(await party.invite(view().cwd, url));
    else await settings.open("sharing");
  }
  function limits(person: string, name: string, then: () => unknown = directors) {
    dialog(name, "Directors   /   Models and agents they may use");
    const { models } = view();
    const rule = ownRule(person) ?? ownRule(EVERYONE);
    modal.append(
      el(
        "p",
        "",
        "To let somebody pay with their own key, add it under Settings, Models as another server with their name, then tick only that provider here. These limits hold in the studio. PiG Roam's own chat page does not know them, so they guide people you trust and do not stop somebody determined.",
      ),
    );
    const groups: { provider: string; all: HTMLInputElement; each: Map<string, HTMLInputElement> }[] = [];
    const list = el("div", "b2-models");
    const agents = members()
      .filter((m) => m.kind === "agent" && m.runs)
      .map((m) => ({ id: agentRule(m.id), name: `${harnessName(m.id)}, on your account there` }));
    for (const [provider, offered] of Map.groupBy([...models, ...agents], (m) => providerOf(m.id))) {
      const box = el("details"),
        head = el("summary"),
        all = el("input");
      all.type = "checkbox";
      const label = provider === AGENTS ? "Other agents" : provider;
      all.ariaLabel = `All of ${label}`;
      all.checked = Boolean(rule?.includes(provider + "/*"));
      head.append(all, el("span", "", label), el("small", "", `${offered.length}`));
      box.append(head);
      const each = new Map<string, HTMLInputElement>();
      for (const m of offered) {
        const label = el("label", "cast-check"),
          tick = el("input");
        tick.type = "checkbox";
        tick.checked = matches(rule, m.id);
        tick.onchange = () => {
          if (!tick.checked) all.checked = false;
        };
        label.append(tick, m.name || m.id);
        each.set(m.id, tick);
        box.append(label);
      }
      all.onchange = () => {
        for (const tick of each.values()) tick.checked = all.checked;
      };
      box.open = !all.checked && [...each.values()].some((t) => t.checked);
      groups.push({ provider, all, each });
      list.append(box);
    }
    if (!models.length) list.append(el("small", "", "No models yet. Connect one under Settings first."));
    const save = (next: string[] | undefined) => {
      setRule(person, next);
      return then();
    };
    const row = el("div", "b2-row");
    row.append(
      person === EVERYONE
        ? button("Allow all models", () =>
            save(groups.filter((g) => g.provider !== AGENTS).map((g) => g.provider + "/*")),
          )
        : button("Same as everyone else", () => save(undefined)),
      button(
        "Save",
        () =>
          save(
            groups.flatMap(({ provider, all, each }) =>
              all.checked
                ? [provider + "/*"]
                : [...each].filter(([, tick]) => tick.checked).map(([id]) => id),
            ),
          ),
        "primary",
      ),
    );
    modal.append(list, row);
  }
  function invitation(link: string) {
    dialog("Invite a coworker", "Directors   /   One person, one week");
    const url = el("input");
    url.readOnly = true;
    url.value = link;
    url.onfocus = () => url.select();
    modal.append(
      field("Send them this link", url),
      button(
        "Copy link",
        async () => {
          url.select();
          // The clipboard is closed to pages over plain http, except on this computer.
          if (!navigator.clipboard) throw new Error("Press Ctrl+C or Cmd+C to copy the selected link.");
          await navigator.clipboard.writeText(url.value);
          notify("Link copied.");
        },
        "primary",
      ),
      el(
        "p",
        "",
        "It lets one person in. To take somebody out again, use Share… on the project in PiG Roam.",
      ),
    );
  }
  function editRoom(existing?: Room, onCreated?: (plan: Room) => void) {
    const state = view();
    dialog(existing ? "Edit room" : "Create room", "Studio planning");
    const name = el("input");
    name.placeholder = "Room name";
    name.maxLength = 48;
    name.value = existing?.name ?? "";
    const type = el("select");
    for (const kind of ["Game", "Project", "Team"]) type.add(new Option(kind, kind));
    type.value = existing?.kind ?? "Game";
    const play = el("input");
    play.value = existing?.play ?? "";
    play.placeholder = "http://127.0.0.1:5173/";
    const pair = el("div", "b2-fields");
    pair.append(field("Room name", name), field("Type", type));
    modal.append(pair, field("Optional local playtest URL", play));
    const save = button(
      existing ? "Save room" : onCreated ? "Create room and move" : "Generate room",
      async () => {
        const title = name.value.trim();
        if (!title) {
          name.focus();
          return;
        }
        if (
          directory.entries.some((r) => r.id !== existing?.id && r.name.toLowerCase() === title.toLowerCase())
        )
          throw new Error("Choose a unique room name in this project.");
        const url = play.value.trim();
        if (url && !playable(url)) throw new Error("Use a loopback HTTP or HTTPS game URL.");
        const plan: Room = {
          id: existing?.id ?? uid(),
          kind: type.value as RoomKind,
          name: title,
          cwd: state.cwd,
          play: url,
          members: existing?.members ?? [],
        };
        directory.put(plan);
        if (onCreated) {
          onCreated(plan);
          return;
        }
        await enterRoom(plan);
      },
      "primary",
    );
    modal.append(save);
    if (existing)
      modal.append(
        button("Remove room, keep workers", () => {
          dialog("Return workers to the main floor?", existing.name);
          modal.append(
            button(
              "Remove room",
              async () => {
                directory.remove(existing);
                await enterRoom();
              },
              "primary",
            ),
          );
        }),
      );
    name.focus();
  }
  function showTraffic() {
    traffic.replaceChildren();
    for (const t of transit.values()) {
      const row = el("div", "b2-row");
      const label = el("span", "", `${t.name} → ${t.destination} / ${t.number}`);
      const toggle = button(following === t.id ? "Stop following" : "Follow", () =>
        scene?.follow(following === t.id ? "" : t.id),
      );
      toggle.append(el("kbd", "", "T"));
      toggle.ariaLabel = following === t.id ? "Stop following" : "Follow";
      toggle.title = "T · Toggle follow";
      row.append(label, toggle);
      traffic.append(row);
    }
  }
  function reassign(desk: Desk) {
    if (transit.has(desk.id)) {
      notify("This worker is already on the way.");
      return;
    }
    const cwd = view().cwd;
    dialog("Move desk", desk.name);
    const follow = el("input");
    follow.type = "checkbox";
    const option = el("label", "cast-check");
    option.append(follow, "Follow the walk with my camera");
    modal.append(option);
    const send = (destination?: Room) => {
      seating.release(desk.id);
      directory.assign(desk.id, destination);
      moving = desk.id;
      closeDesk();
      modal.close();
      if (follow.checked) scene?.follow(desk.id);
    };
    for (const wing of wings) {
      if (wing.id === (directory.current()?.id ?? "")) continue;
      modal.append(button(wing.name, () => send(wing.plan)));
    }
    modal.append(button("Create destination room", () => editRoom(undefined, send)));
  }
  function openReview(desk: Desk) {
    dialog("Review work", desk.name + " / " + desk.role);
    modal.classList.add("b2-wide");
    reviewSession?.abort();
    reviewSession = new AbortController();
    const session = reviewSession;
    const cwd = view().cwd;
    const plan = directory.current();
    const url = playable(plan?.play || "");
    if (url) {
      const action = button("Capture playtest", async () => {
        action.textContent = "Recording…";
        try {
          const payload = JSON.stringify({ agentName: desk.name, role: desk.role, studio: plan?.name, url });
          const quoted = "'" + payload.replaceAll("'", "'\\''") + "'";
          const result = await shell.runShellCommand(`.lumon/bin/studio-proof ${quoted}`, { cwd });
          if (result.exitCode !== 0) throw new Error(result.output || "Capture failed.");
          if (!session.signal.aborted) {
            await refresh();
            if (!session.signal.aborted) openReview(desk);
          }
        } finally {
          action.textContent = "Capture playtest";
        }
      });
      action.title = `Record four seconds of ${url} with no keyboard input and publish to this desk`;
      modal.append(action);
    }
    modal.append(
      review(
        shell,
        view().cwd,
        desk.name,
        async (text) => {
          await dispatch(desk.id, `[Director review] ${text}`);
          modal.close();
        },
        reviewSession.signal,
      ),
    );
  }
  const shots = new Map<string, ImageBitmap | null>();
  function buildDesks(state: ShellState): Desk[] {
    return state.durableConversations
      .filter((c) => !c.archived && (!state.cwd || !c.cwd || c.cwd === state.cwd || c.project === state.cwd))
      .map((conv) => {
        const active = conv.id === state.activeDurableId && !state.loadingSession;
        const [name, ...rest] = (conv.title || "Worker").split(/ [—-] /);
        const report = reports.get(name.trim().toLowerCase());
        const last = active ? state.messages.at(-1) : undefined;
        const tool = last?.toolCalls?.at(-1);
        const status =
          active && state.pendingRequests.some((r) => r.runId === running.get(conv.id))
            ? "Approval"
            : running.has(conv.id)
              ? "Running"
              : report?.status === "blocked"
                ? "Blocked"
                : "Idle";
        const shot = report?.screenshotPath ?? "";
        return {
          id: conv.id,
          name,
          role: rest.join(" — ") || "Studio engineer",
          status,
          ...casting(conv.id, state),
          summary: last?.content?.slice(-160) || report?.summary || "Ready for assignment",
          tool: tool ? [tool.name, tool.status].join(" ") : "",
          tokens: active ? totals(state) : "",
          passed: report?.checkPassed,
          shot: picture(shot),
        };
      });
  }
  const picture = (path: string) => (party.owner ? shots : party.pictures).get(path) ?? undefined;
  function arrange(state: ShellState) {
    const workers = buildDesks(state);
    // A configured harness can be previewed before it has any conversations. It is not a run.
    const available = workers.length
      ? []
      : state.harnesses
          .filter((h) => h.available !== false)
          .sort((a, b) => Number(b.id === "pig-lumon") - Number(a.id === "pig-lumon"));
    return seating.layout(state.cwd, directory.entries, workers, (index, main) => {
      const harness = main && index < BANK ? available.shift()?.id : undefined;
      return {
        id: "seat:" + index,
        name: harness ? harnessName(harness) : "Open desk",
        role: harness ? "Harness · available" : "Unassigned",
        harness: harness || "",
        look: dress(harness || preferred(state), plain),
        status: harness ? "Available" : "Vacant",
        summary: "Select to assign a worker",
        tool: "",
        tokens: "",
      };
    });
  }
  async function openStudio(cwd: string) {
    if (!cwd) return;
    const ready = await settings.prepare();
    if (!ready || cwd !== view().cwd || !ready.node) return;
    if (ready.homeless) {
      if (!ready.last) return chooseFolder(cwd);
      await shell.selectProject(ready.last);
      return sync();
    }
    await store.load();
    sync();
    await settings.discover();
  }
  // Only the first time: after that the studio opens where it was.
  function chooseFolder(at: string) {
    dialog("Where do your games live?", "B2   /   First day");
    const folder = el("input");
    folder.value = "~/Pigrance";
    modal.append(
      el("p", "", "Everything the studio makes stays in one folder: games, recordings, rooms and people."),
      field("Folder", folder),
      button(
        "Open the studio",
        async () => {
          const wanted = folder.value.trim();
          if (!/^(~\/|\/)./.test(wanted)) throw new Error("Start the folder with ~/ or /.");
          const path = wanted.startsWith("~/") ? `"$HOME"/${quote(wanted.slice(2))}` : quote(wanted);
          const { output, exitCode } = await run(shell, at, `mkdir -p ${path} && cd ${path} && pwd -P`);
          if (exitCode !== 0) throw new Error(output.trim().slice(-200));
          await shell.selectProject(output.trim());
          modal.close();
          sync();
        },
        "primary",
      ),
    );
  }
  function sync() {
    if (signal.aborted) return;
    const state = view();
    const workspaceChanged = state.cwd !== priorCwd;
    if (workspaceChanged) {
      priorCwd = state.cwd;
      reports.clear();
      projects = [];
      directory.open(state.cwd);
      if (party.owner) {
        store.open(shell, state.cwd, error, sync);
        void openStudio(state.cwd).catch(error);
      } else store.open(shell, state.cwd, error, sync, (key, value) => party.ask("set", { key, value }));
    }
    wings = arrange(state);
    const current = directory.current();
    const here = wings.find((w) => w.id === current?.id) ?? wings[0];
    const transfer = scene?.sync(state.cwd, wings, here.id, moving);
    moving = "";
    if (transfer) {
      transit.set(transfer.id, transfer);
      showTraffic();
    }
    const visible = here.seats;
    desks = visible.filter((d) => !d.id.startsWith("seat:"));
    room.textContent = current ? `${current.kind}  /  ${current.name}` : "Main office";
    const bays = visible.length / BANK;
    const game = current && production(current.id);
    stage.hidden = !game;
    stage.textContent = game ? progress(current.id) : "";
    stage.append(el("kbd", "", "O"));
    stage.dataset.status = game?.status ?? "";
    if (modal.open && modal.dataset.game) gamePanel(modal.dataset.game);
    count.textContent =
      (current
        ? `${desks.length} ${desks.length === 1 ? "worker" : "workers"}`
        : `${desks.length} unassigned`) + (bays > 1 ? ` · ${bays} bays` : "");
    const lacking = party.owner ? settings.problem() : "";
    tools.textContent = lacking;
    tools.hidden = !lacking;
    connect.hidden = !party.owner || state.models.length > 0 || performance.now() < settled;
    scene?.people(party.walkers.values());
    for (const b of [recruit, greenlight, meet, batButton, gunButton]) b.hidden = !party.mayAct;
    const walkers = [...party.walkers.values()];
    const key = JSON.stringify([
      here.id,
      party.name,
      party.look,
      party.mayAct,
      walkers.map((w) => [w.page, w.name, w.look, w.away, roomName(w.room)]),
      [...transit.keys()],
      desks.length,
      inspected,
      visible.map((d) => [d.id, d.look, d.name, d.status, d.harness]),
    ]);
    if (key !== rosterKey) {
      rosterKey = key;
      strip.replaceChildren();
      const you = button("", directors, "b2-person b2-you");
      you.title = "You. Click to change your name or invite others.";
      const plate = el("span");
      plate.append(
        el("strong", "", party.name),
        el("small", "", party.mayAct ? "You · Director" : "You · Watching"),
      );
      you.append(photo(party.look), plate);
      strip.append(you);
      for (const w of walkers) {
        const b = button("", () => visit(w.page), "b2-person b2-you");
        b.title = `${w.name} · Director. Click to walk over.`;
        const info = el("span");
        info.append(el("strong", "", w.name), el("small", "", w.away ? "Away" : roomName(w.room)));
        b.append(photo(w.look), info);
        strip.append(b);
      }
      for (const [index, d] of visible.entries()) {
        if (d.status === "Vacant") continue;
        const b = button("", () => (d.status === "Available" ? hire(d.harness) : inspect(d.id)), "b2-person");
        b.title = `${d.name} · ${d.role} · ${harnessName(d.harness)}`;
        b.ariaPressed = String(inspected === d.id);
        const info = el("span");
        info.append(
          el("strong", "", d.name),
          el(
            "small",
            "",
            `${String(index + 1).padStart(2, "0")} · ${transit.has(d.id) ? "Walking" : d.status}`,
          ),
        );
        b.dataset.status = d.status;
        b.append(avatar(d), info);
        strip.append(b);
      }
    }
    scene?.portals(portals(state).slice(0, 3));
    if (inspected) updateDrawer(state);
    if (workspaceChanged) void refresh();
    if (state.activeRunId !== followed) {
      followed = state.activeRunId;
      void watchRuns().catch(() => {});
    }
  }
  function portals(state: ShellState) {
    const command = deskReports().find((r) => r.portalCommand)?.portalCommand;
    const plan = directory.current();
    return [
      {
        path: state.cwd,
        label: plan?.name || projectName(state.cwd),
        command,
        ...(plan && gameScreen(plan.id)),
      },
      ...directory.entries
        .filter((r) => r.id !== plan?.id)
        .map((r) => ({ path: r.id, label: r.name, ...gameScreen(r.id), action: "Enter studio   →" })),
      ...projects.filter((p) => p.path !== state.cwd),
    ];
  }
  // Reports of the people in this room.
  const deskReports = () => desks.flatMap((d) => reports.get(d.name.toLowerCase()) ?? []);
  const built = (id: string) => {
    const p = production(id);
    return !!p && (p.stage !== "core" || !!p.change || p.status === "ready");
  };
  function progress(id: string) {
    const p = production(id);
    if (!p) return "";
    if (p.status === "ready") return "Ready to play";
    const round = p.round ? ` · round ${p.round + 1}` : "";
    return p.status === "paused"
      ? "Paused"
      : (p.change && p.stage === "core" ? "Your change" : stages[p.stage]) + round;
  }
  function gameScreen(id: string) {
    const p = production(id);
    if (!p) return {};
    const shotPath = p.result?.screenshotPath ?? newestShot(p.crew);
    return {
      action: built(id) ? "Play   →" : progress(id),
      shotPath,
      shot: picture(shotPath),
    };
  }
  function newestShot(crew: Crew[]) {
    return (
      crew
        .map((w) => reports.get(w.name.toLowerCase()))
        .filter((r) => r?.screenshotPath)
        .sort((a, b) => (b?.updatedAt ?? "").localeCompare(a?.updatedAt ?? ""))[0]?.screenshotPath ?? ""
    );
  }
  // Pictures for the monitors and wall screens. Bitmaps are drawn into textures, so Roam's image policy is not involved.
  async function loadShots(cwd: string) {
    const wanted = new Set<string>();
    for (const r of reports.values()) if (r.screenshotPath) wanted.add(r.screenshotPath);
    for (const { game } of productions())
      if (game.result?.screenshotPath) wanted.add(game.result.screenshotPath);
    for (const [path, shot] of shots)
      if (!wanted.has(path)) {
        shot?.close();
        shots.delete(path);
      }
    // A picture that is still being written can be read at the next look.
    const missing = [...wanted].filter((path) => !shots.get(path));
    await Promise.all(
      missing.map(async (path) => {
        shots.set(path, null);
        const url = `/api/workspace/file/download?cwd=${encodeURIComponent(cwd)}&path=${encodeURIComponent(path)}`;
        const res = await shell.fetchResponse(url);
        if (!res.ok) return;
        const bitmap = await createImageBitmap(await res.blob(), { resizeWidth: 960, resizeQuality: "high" });
        if (signal.aborted || cwd !== view().cwd) bitmap.close();
        else shots.set(path, bitmap);
      }),
    );
    if (missing.length) sync();
  }
  // Serve a game or its recording. A director on another computer names this one as they reach it.
  async function serveGame(id: string, what: "game" | "recording", hostname = "127.0.0.1") {
    const p = production(id);
    const target = what === "game" ? p?.folder : p?.result?.recordingPath;
    if (!target || !/^[\w.:-]+$/.test(hostname)) throw new Error("There is nothing to play yet.");
    const { output, exitCode } = await run(
      shell,
      view().cwd,
      `.lumon/bin/studio-play ${quote(target)} ${quote(hostname)}`,
    );
    if (exitCode !== 0)
      throw new Error(what === "game" ? "There is no playable build yet." : "The recording is gone.");
    return output.trim();
  }
  async function openGame(id: string, what: "game" | "recording") {
    // Open the tab while the click still counts, then send it to the game.
    const page = window.open("about:blank", "_blank");
    if (!page) throw new Error("Allow pop-ups for the studio to open the game.");
    page.opener = null;
    try {
      const { hostname } = location;
      const url = party.owner
        ? await serveGame(id, what)
        : await party.ask("play", { id, what, hostname: hostname.replace(/^\[|\]$/g, "") });
      const to = new URL(String(url));
      if (to.protocol !== "http:" || !(playable(to.href) || to.hostname === hostname))
        throw new Error("The game could not be opened.");
      page.location.href = to.href;
    } catch (e) {
      page.close();
      throw e;
    }
  }
  const playGame = (id: string) => openGame(id, "game");
  // The production's buttons. The owner's window does them, for whoever asked.
  function command(action: "hold" | "resume" | "change", id: string, text = "") {
    return party.ask(action, { id, text });
  }
  async function stopEveryone(id: string, by: string) {
    const p = production(id);
    if (!p) return;
    await producer.hold(id, by);
    await watchRuns();
    await Promise.all(p.crew.map((w) => running.get(w.id)).map((r) => r && shell.stopRun(r)));
    await watchRuns();
  }
  let panelKey = "";
  function gamePanel(id: string) {
    const p = production(id);
    if (!p) return;
    const busy = p.crew.filter((w) => running.has(w.id));
    const key = JSON.stringify([id, p, busy.map((w) => w.id)]);
    const open = modal.open && modal.dataset.game === id;
    if (open && (key === panelKey || modal.querySelector("textarea")?.value)) return;
    dialog(p.title, `Production   /   ${progress(id)}`);
    modal.dataset.game = id;
    panelKey = key;
    const order = Object.keys(stages) as (keyof typeof stages)[];
    const steps = el("ol", "b2-steps");
    for (const s of order.filter((s) => !(p.change && s === "content"))) {
      const at = order.indexOf(p.stage),
        i = order.indexOf(s);
      const li = el("li", "", s === "core" && p.change ? "Your change" : stages[s]);
      li.dataset.state = p.status === "ready" || i < at ? "done" : i === at ? "now" : "next";
      steps.append(li);
    }
    modal.append(steps);
    if (p.note) modal.append(el("div", "b2-warning", p.note));
    const play = button(built(id) ? "Play" : "No build yet", () => playGame(id), "primary");
    play.disabled = !built(id);
    const row = el("div", "b2-row");
    row.append(play);
    if (p.status === "paused" && party.mayAct) row.append(button("Resume", () => command("resume", id)));
    if ((p.status === "working" || busy.length) && party.mayAct)
      row.append(button(busy.length ? `Stop everyone (${busy.length})` : "Pause", () => command("hold", id)));
    modal.append(row);
    if (p.result) {
      const { passed, failures, framesPerSecond } = p.result;
      const box = el("div", passed ? "b2-passed" : "b2-warning");
      box.append(
        el(
          "strong",
          "",
          passed
            ? `Studio playtest passed${framesPerSecond ? ` · ${framesPerSecond} fps` : ""}`
            : `Studio playtest found ${failures.length} problem${failures.length === 1 ? "" : "s"}`,
        ),
      );
      if (!passed) box.append(el("p", "", failures[0].slice(0, 260)));
      const video = p.result.recordingPath;
      if (video) box.append(button("Watch the playtest", () => openGame(id, "recording")));
      modal.append(box);
    }
    const people = el("div", "b2-people");
    for (const w of p.crew) {
      const chip = button(
        "",
        async () => {
          modal.close();
          await inspect(w.id);
        },
        "b2-person",
      );
      const info = el("span");
      info.append(
        el("strong", "", w.name),
        el("small", "", `${jobs[w.job]}${running.has(w.id) ? " · working" : ""}`),
      );
      const photo = el("span", "b2-photo");
      photo.append(portrait(casting(w.id, view()).look, 96));
      chip.append(photo, info);
      people.append(chip);
    }
    modal.append(people);
    if (party.mayAct && (p.status === "ready" || (p.status === "paused" && p.result))) {
      const text = el("textarea");
      text.rows = 3;
      text.placeholder = "What should change? The team builds it, tests it and tells you when it is ready.";
      modal.append(
        field("Request a change", text),
        button(
          "Send to the team",
          async () => {
            const change = text.value.trim();
            if (!change) return text.focus();
            await command("change", id, change.slice(0, 6000));
            text.value = "";
          },
          "primary",
        ),
      );
    }
  }
  const team: Job[] = ["lead", "art", "sound", "levels", "qa"];
  const takenNames = () =>
    shell
      .getState()
      .durableConversations.filter((c) => !c.archived && c.cwd === view().cwd)
      .map((c) => personOf(c.title));
  async function employ(name: string, role: string, model: string) {
    const res = await shell.apiFetch<{ conversation?: { id: string }; id?: string }>(
      "/api/durable/conversations",
      { method: "POST", body: JSON.stringify({ title: `${name} — ${role}`, model, cwd: view().cwd }) },
    );
    const id = res.conversation?.id ?? res.id;
    if (!id) throw new Error(`Could not hire ${name}.`);
    return id;
  }
  // Another director may have hired somebody of that name a moment ago.
  function vacant(names: string[]) {
    const taken = takenNames();
    const used = new Set(taken.map(reportFile));
    return names.map((name) => {
      const free = used.has(reportFile(name)) ? freshNames(1, [...taken, ...names])[0] : name;
      used.add(reportFile(free));
      return free;
    });
  }
  async function produce(
    plan: {
      title: string;
      pitch: string;
      model: string;
      names: string[];
      harnesses: string[];
      looks: Outfit[];
    },
    by: string,
  ) {
    const { title, pitch, model, harnesses, looks } = plan;
    const names = vacant(plan.names);
    const { cwd } = view();
    const slug =
      title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "game";
    const used = new Set(productions().map(({ game }) => game.folder));
    let folder = `games/${slug}`;
    const exists = async (path: string) =>
      used.has(path) || (await run(shell, cwd, `test -e ${quote(path)}`)).exitCode === 0;
    for (let n = 2; await exists(folder); n++) folder = `games/${slug}-${n}`;
    const crew: Crew[] = [];
    for (const [i, job] of team.entries()) {
      const id = await employ(names[i], jobs[job], model);
      cast(id, harnesses[i], looks[i]);
      store.set("seat:" + id, i);
      crew.push({ id, name: names[i], job, harness: harnesses[i] });
    }
    const room: Room = {
      id: uid(),
      kind: "Game",
      name: title,
      cwd,
      play: "",
      members: crew.map((w) => w.id),
    };
    directory.put(room);
    await producer.start(room.id, { title, pitch, folder, model, crew, by });
    await shell.refreshDurableConversations();
    void producer.tick(cwd).catch(error);
    return { room: room.id, lead: names[0] };
  }
  async function recruitOne(plan: {
    name: string;
    role: string;
    model: string;
    harness: string;
    look?: Outfit;
    room: string;
  }) {
    const id = await employ(vacant([plan.name])[0], plan.role, plan.model);
    cast(id, plan.harness, plan.look);
    directory.assign(
      id,
      directory.entries.find((r) => r.id === plan.room),
    );
    await shell.refreshDurableConversations();
    return id;
  }
  // Everything only the owner's window can do. Invited directors ask for it by name, so every value
  // here may come from another person's browser and is checked before it is used.
  async function perform(action: string, args: Args, who: string, person?: string): Promise<unknown> {
    if (!store.ready) throw new Error("The studio is still opening. Try again.");
    if (["greenlight", "resume", "change"].includes(action) && settings.problem())
      throw new Error(`Not yet: ${settings.problem()}. See Settings, Tools.`);
    const mine = !person;
    const permit = (id: string) => {
      if (person && !mayUse(person, id))
        throw new Error(`${id || "This model"} is not one of your models here. Ask the studio's owner.`);
      return id;
    };
    const allowed = (harness: string) => {
      if (person && ownAccount(harness) && !mayUse(person, agentRule(harness)))
        throw new Error(`${harnessName(harness)} is not one of your agents here. Ask the studio's owner.`);
      return harness;
    };
    // Whoever sends a game back to work uses the model and the agents it runs on.
    const permitGame = (id: string) => {
      const p = production(id);
      permit(p?.model ?? "");
      for (const w of p?.crew ?? []) allowed(harnessOf(w));
    };
    const words = (key: string, max: number) => {
      const value = args[key];
      if (typeof value !== "string" || !value.trim() || value.length > max)
        throw new Error(`Check the ${key}.`);
      return value.trim();
    };
    const game = () => {
      const id = words("id", 80);
      const p = production(id);
      if (!p) throw new Error("That game is gone.");
      return { id, title: p.title };
    };
    const tell = (message: string) => {
      if (!mine) notify(`${who} ${message}`);
    };
    const model = () => {
      const id = words("model", 200);
      if (!view().models.some((m) => m.id === id)) throw new Error("Choose a model the studio has.");
      return permit(id);
    };
    const installed = (id: unknown) => {
      if (typeof id !== "string" || !view().harnesses.some((h) => h.id === id && h.available !== false))
        throw new Error(`${harnessName(String(id).slice(0, 80))} can't work here.`);
      return allowed(id);
    };
    const worker = (id: unknown) => {
      const conv = view().durableConversations.find(
        (c) => c.id === id && !c.archived && (c.project ?? c.cwd) === view().cwd,
      );
      if (!conv) throw new Error("That worker left the studio.");
      return { id: conv.id, name: personOf(conv.title) };
    };
    switch (action) {
      case "greenlight": {
        const { names, looks, harnesses } = args;
        if (
          !Array.isArray(names) ||
          !Array.isArray(looks) ||
          !Array.isArray(harnesses) ||
          harnesses.length !== team.length ||
          names.length !== team.length ||
          !names.every((n) => typeof n === "string" && /^[\p{L}\p{N} .'-]{1,32}$/u.test(n))
        )
          throw new Error("Check the team.");
        const spare = randomOutfits(team.length);
        const plan = {
          title: words("title", 40),
          pitch: words("pitch", 6000),
          model: model(),
          names,
          harnesses: harnesses.map((h) => {
            if (talksOnly(installed(h)))
              throw new Error(`${harnessName(String(h))} can only talk. Pick another harness.`);
            return installed(h);
          }),
          looks: spare.map((look, i) => parseOutfit(looks[i]) ?? look),
        };
        // The next game starts from the owner's last choice of team.
        if (mine) store.set("team", plan.harnesses);
        const made = await produce(plan, who);
        tell(`greenlit ${plan.title}`);
        return made;
      }
      case "hire": {
        const name = words("name", 48);
        const id = await recruitOne({
          name,
          role: words("role", 80),
          model: model(),
          harness: installed(args.harness),
          look: parseOutfit(args.look),
          room: typeof args.room === "string" ? args.room : "",
        });
        tell(`hired ${name}`);
        return id;
      }
      case "say": {
        const w = worker(words("id", 40));
        const prompt = words("text", 9000);
        const uses = view().durableConversations.find((c) => c.id === w.id)?.model || view().activeModel;
        permit(uses);
        await watchRuns();
        const own = running.get(w.id);
        if (own) return void (await shell.steerRun(own, prompt, "steer"));
        await assignWork(shell, w, {
          prompt,
          harness: installed(casting(w.id, view()).harness),
          model: uses,
          cwd: view().cwd,
        });
        await watchRuns();
        return;
      }
      case "hold": {
        const { id, title } = game();
        await stopEveryone(id, who);
        tell(`stopped ${title}`);
        return;
      }
      case "resume": {
        const { id, title } = game();
        permitGame(id);
        await producer.resume(id);
        tell(`resumed ${title}`);
        return;
      }
      case "change": {
        const { id, title } = game();
        permitGame(id);
        await producer.change(id, words("text", 6000), who);
        tell(`asked for a change to ${title}`);
        return;
      }
      case "play":
        return serveGame(game().id, args.what === "recording" ? "recording" : "game", words("hostname", 253));
      case "set": {
        const key = words("key", 120),
          value = args.value ?? undefined,
          [, kind, id] = /^(room|seat|cast):([\w-]+)$/.exec(key) ?? [];
        if (kind === "room") {
          if (value !== undefined) {
            if (!validRoom(value) || value.id !== id || value.cwd !== view().cwd || value.name.length > 48)
              throw new Error("Check the room.");
            if (value.play && !playable(value.play)) throw new Error("Use a loopback game URL.");
            value.members.forEach(worker);
            const { name, kind, cwd, play, members } = value;
            store.set(key, { id, name, kind, cwd, play, members });
          } else store.set(key, undefined);
        } else if (kind === "seat") {
          if (value !== undefined && !(Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 400))
            throw new Error("Check the desk.");
          store.set(key, value);
        } else if (kind === "cast" && value && typeof value === "object" && "harness" in value) {
          const look = "look" in value ? parseOutfit(value.look) : undefined;
          store.set(key, { harness: installed(value.harness), look });
        } else throw new Error("That can't be changed from here.");
        return;
      }
      default:
        throw new Error("This studio does not know that request. Reload both windows.");
    }
  }
  const noModel = () =>
    party.owner
      ? "No model is ready. Connect one under Settings first."
      : "You have no models here yet. Ask the studio's owner to allow some.";
  // Grouped by provider, so it is plain whose account a choice uses.
  function modelSelect(state: ShellState) {
    const select = el("select");
    const groups = Map.groupBy(state.models, (m) => providerOf(m.id));
    for (const [provider, models] of groups) {
      const group = el("optgroup");
      group.label = provider;
      for (const m of models) group.append(new Option(m.name || m.id, m.id));
      select.append(group);
    }
    select.value = state.activeModel;
    if (!select.value && state.models[0]) select.value = state.models[0].id;
    return select;
  }
  function newGame() {
    const state = view();
    dialog("New game", "Studio   /   Greenlight");
    const pitch = el("textarea");
    pitch.rows = 4;
    pitch.maxLength = 6000;
    pitch.placeholder = "Describe the game you want to play.";
    const title = el("input");
    title.maxLength = 40;
    title.value = `Game ${productions().length + 1}`;
    const model = modelSelect(state);
    let names = freshNames(team.length, takenNames());
    const looks = randomOutfits(team.length);
    const ready = state.harnesses.filter((h) => h.available !== false && !talksOnly(h.id));
    // The team of the last game, or else a mix of the PiG harnesses. Others' accounts are only used when picked.
    const last = store.get("team");
    const pigs = ready.filter((h) => (members().find((m) => m.id === h.id)?.kind ?? "pig") === "pig");
    const harnesses = team.map((_, i) => {
      const before: unknown = Array.isArray(last) ? last[i] : undefined;
      return ready.find((h) => h.id === before)?.id ?? pigs[i % pigs.length]?.id ?? "pig-lumon";
    });
    const people = el("div", "b2-people");
    const show = () => {
      people.replaceChildren();
      team.forEach((job, i) => {
        const card = el("div", "b2-person b2-hire"),
          info = el("span"),
          photo = el("span", "b2-photo");
        const runs = harnessSelect(ready, harnesses[i]);
        runs.ariaLabel = `${names[i]}'s harness`;
        const dressed = () => photo.replaceChildren(portrait(dress(harnesses[i], looks[i]), 96));
        runs.onchange = () => {
          harnesses[i] = runs.value;
          dressed();
          accounts();
        };
        dressed();
        info.append(el("strong", "", names[i]), el("small", "", jobs[job]), runs);
        card.append(photo, info);
        people.append(card);
      });
      people.append(
        button("New names", () => {
          names = freshNames(team.length, [...takenNames(), ...names]);
          show();
        }),
      );
    };
    const paid = el("p");
    const accounts = () => {
      const own = [...new Set(harnesses.filter(ownAccount).map(harnessName))];
      paid.textContent = own.length
        ? `${own.join(", ")} ${own.length === 1 ? "works" : "work"} on ${party.owner ? "your" : "the owner's"} account there, and with ${own.length === 1 ? "its" : "their"} own model unless it has the one picked here.`
        : "";
    };
    show();
    accounts();
    const fields = el("div", "b2-fields");
    fields.append(field("Working title", title), field("Model", model));
    modal.append(
      field("The pitch", pitch),
      fields,
      people,
      paid,
      el(
        "p",
        "",
        "Five people build, test and fix it until it passes a real playtest. That is at least six model runs.",
      ),
      button(
        "Greenlight",
        async () => {
          const text = pitch.value.trim(),
            name = title.value.trim();
          if (!text) return pitch.focus();
          if (!name) return title.focus();
          if (!model.value) throw new Error(noModel());
          const made = (await party.ask("greenlight", {
            title: name,
            pitch: text,
            model: model.value,
            names,
            harnesses,
            looks,
          })) as { room: string; lead: string };
          if (!party.owner) await shell.refreshDurableConversations();
          await arrive(made.room);
          notify(`${name} is greenlit · ${made.lead} is building the core`);
        },
        "primary",
      ),
    );
    pitch.focus();
  }
  // The room another window just made reaches this one with the next board.
  async function arrive(id: string) {
    const deadline = performance.now() + 15_000;
    let plan;
    while (!(plan = directory.entries.find((r) => r.id === id)) && performance.now() < deadline)
      await new Promise((resolve) => setTimeout(resolve, 100));
    await enterRoom(plan);
  }
  async function watchRuns() {
    const asked = ++runsAsked;
    const next = new Map<string, string>();
    if (party.owner) {
      const { runs } = await shell.apiFetch<{
        runs: { id: string; conversationId?: string; status: string }[] | null;
      }>("/api/runs");
      for (const run of runs ?? [])
        if (run.status === "running" && run.conversationId) next.set(run.conversationId, run.id);
      // Another window may have hired somebody.
      await shell.refreshDurableConversations();
    } else {
      // Members may not list runs. The owner's window says who is busy, and Roam which run this page follows.
      const { activeDurableId, activeRunId } = shell.getState();
      if (party.hosted) for (const id of party.board?.running ?? []) next.set(id, "elsewhere");
      if (activeDurableId && activeRunId) next.set(activeDurableId, activeRunId);
      await shell.refreshDurableConversations();
    }
    // Several workers can start at once. Never let an older answer replace a newer one.
    if (signal.aborted || asked < runsShown) return;
    runsShown = asked;
    const same = next.size === running.size && Array.from(next).every(([id, run]) => running.get(id) === run);
    running = next;
    if (same) return;
    sync();
    // A worker usually files a report just before its run ends.
    void refresh();
  }
  async function currentRun(id: string) {
    if (!party.owner) return party.runOf(id);
    await watchRuns();
    return running.get(id) ?? "";
  }
  async function refresh() {
    if (!party.owner) return; // The board brings reports and pictures.
    const { cwd } = view();
    const list = await shell.listProjects().catch(() => []);
    const next = new Map<string, Report>();
    for (const desk of wings.flatMap((w) => w.seats).filter((d) => !d.id.startsWith("seat:"))) {
      const path = reportFile(desk.name);
      if (signal.aborted || cwd !== view().cwd) return;
      try {
        const { content } = await shell.apiFetch<{ content: string }>(
          `/api/workspace/file?cwd=${encodeURIComponent(cwd)}&path=${encodeURIComponent(path)}`,
        );
        const value: unknown = JSON.parse(content);
        if (isReport(value) && "agentName" in value && typeof value.agentName === "string")
          next.set(value.agentName.toLowerCase(), value);
      } catch {
        /* Atomic replacements can race a workspace listing. */
      }
    }
    if (signal.aborted || cwd !== view().cwd) return;
    projects = list.map((p) => ({ path: p.path, label: p.name || projectName(p.path) }));
    reports = next;
    sync();
    void loadShots(cwd).catch(() => {});
  }
  async function inspect(id: string) {
    hush();
    const n = ++selection;
    selecting = true;
    scene?.syncInput();
    try {
      if (view().activeDurableId !== id) await shell.selectDurableConversation(id);
      if (signal.aborted || n !== selection) return;
      if (view().activeDurableId !== id) throw new Error("Desk unavailable.");
      inspected = id;
      drawerKey = "";
      tab = "monitor";
      sync();
      scene?.jump("desk", id);
      void refresh();
    } finally {
      if (n === selection) {
        selecting = false;
        scene?.syncInput();
      }
    }
  }
  // Roam takes one prompt per page while it follows a run. Let another worker's run go on in the
  // background; selecting that worker follows it again. A stopped run can be followed briefly
  // while it shuts down and can't be backgrounded, so wait for that one to end.
  async function freePage() {
    const deadline = performance.now() + 8000;
    while (view().streaming) {
      if (performance.now() > deadline) throw new Error("Roam is still finishing a run. Try again.");
      await watchRuns();
      const run = view().activeRunId;
      if (run && Array.from(running.values()).includes(run)) {
        // It can still end between the check and this call. The loop looks again.
        await shell.backgroundRun(run).catch(() => {});
      }
      if (view().streaming) await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  // Resolves when the page follows a new run. The prompt itself settles only when the run ends.
  function runStarted() {
    const { promise, resolve } = Promise.withResolvers<void>();
    const stop = shell.subscribe(() => {
      if (view().activeRunId) resolve();
    });
    return { promise, stop };
  }
  // Resolves once the worker has the message; `done` settles when its run ends.
  async function dispatch(id: string, text: string) {
    if (!party.mayAct)
      throw new Error("You can only look around here. Ask the studio's owner to invite you as a coworker.");
    if (view().activeDurableId !== id) await shell.selectDurableConversation(id);
    const state = view();
    if (state.activeDurableId !== id || state.loadingSession)
      throw new Error("Desk changed. Select it again.");
    const desk = desks.find((d) => d.id === id);
    if (!desk) throw new Error("Worker left this project.");
    const own = party.owner && (await currentRun(id));
    if (own) {
      await shell.steerRun(own, text, "steer");
      return { done: Promise.resolve() };
    }
    if (!state.harnesses.some((h) => h.id === desk.harness && h.available !== false))
      throw new Error(
        party.owner || !ownAccount(desk.harness)
          ? `${harnessName(desk.harness)} can't work here. Change it in Character, or see Settings, Harnesses.`
          : `${harnessName(desk.harness)} is not one of your agents here. Ask the studio's owner.`,
      );
    const plan = directory.current();
    const assignment = `[Studio: ${plan?.name || projectName(state.cwd)} · Desk: ${desk.name} · Role: ${desk.role} · Director: ${party.name}]${temper(desk.harness)}`;
    if (!party.owner) {
      // Roam drops the worker's model from a member's message, so the owner's window sends it.
      await party.ask("say", { id, text: `${assignment}\n${text}` });
      await watchRuns();
      return { done: Promise.resolve() };
    }
    await freePage();
    const started = runStarted();
    const sent = shell.sendPrompt(`${assignment}\n${text}`, {
      harness: desk.harness,
      cwd: state.cwd,
      durableConversationId: id,
      model: state.activeModel || undefined,
      rejectOnFailure: true,
      // These PiG print-mode binaries wait for EOF; they do not speak RPC on stdin.
      interactive: false,
    });
    try {
      await Promise.race([sent, started.promise]);
    } finally {
      started.stop();
    }
    return { done: sent.then(refresh) };
  }
  const intervening = new Set<string>();
  const yelps = [
    "Ow! I'm calling Human Resources.",
    "Hey! That goes in my incident report.",
    "Ouch! I was on my break.",
    "Please enjoy each swing equally.",
    "My lawyer is also a pig.",
    "Not the snout!",
  ];
  let yelped = 0;
  async function bonk(id: string) {
    if (transit.has(id)) {
      notify("This worker is walking to their desk.");
      return;
    }
    const preview = id.startsWith("seat:");
    const busy = !preview && party.mayAct && running.has(id);
    scene?.bonk(
      id,
      preview
        ? "Ow! I don't even work here yet. Press E to hire me."
        : busy
          ? "Okay, okay! I'm stopping."
          : yelps[yelped++ % yelps.length],
    );
    reticle.animate(
      [
        { transform: "translate(-50%,-50%) scale(3.6)", background: "#e86431" },
        { transform: "translate(-50%,-50%) scale(1)", background: "#fffef1de" },
      ],
      { duration: 320, easing: "ease-out" },
    );
    if (preview || !party.mayAct) return;
    if (intervening.has(id)) {
      notify("Already answering HR.");
      return;
    }
    const run = await currentRun(id);
    if (!run) return;
    // A print-mode run reads nothing after its prompt, so Roam rejects an interrupt.
    // Stop it and give the intervention its own turn in the same conversation.
    intervening.add(id);
    try {
      notify("Run stopped · HR intervention sent.");
      await shell.stopRun(run);
      if (view().activeDurableId !== id) await shell.selectDurableConversation(id);
      // A stopped reply stays in the chat but not in the agent's own session. Quote its end.
      const last = view().messages.at(-1);
      const partial = last?.role === "assistant" ? last.content.trim().slice(-600) : "";
      const { done } = await dispatch(
        id,
        `HR intervention: ${party.name}, a studio director, stopped your run. Do not resume the task or use tools. ` +
          "In at most three sentences, say what you were doing, what was going wrong or is unclear, " +
          "and what you propose next. Then wait for the director's reply." +
          (partial ? `\n\nYour reply was cut off here:\n${partial}` : ""),
      );
      await done;
      const reply = view().activeDurableId === id ? view().messages.at(-1) : undefined;
      if (reply?.role === "assistant" && reply.content.trim())
        scene?.say(
          id,
          reply.content
            .replace(/[*_`#]+/g, "")
            .trim()
            .slice(0, 170),
        );
    } finally {
      intervening.delete(id);
    }
  }
  function updateDrawer(state: ShellState) {
    const id = inspected,
      desk = desks.find((d) => d.id === id);
    if (!desk || state.activeDurableId !== id) {
      drawer.hidden = true;
      drawerKey = "";
      scene?.syncInput();
      return;
    }
    const key = JSON.stringify([id, tab, desk.name, desk.role, desk.look, desk.harness]);
    const fresh = key !== drawerKey;
    drawerKey = key;
    if (fresh) {
      drawer.hidden = false;
      scene?.syncInput();
      const header = el("div", "b2-row b2-profile"),
        who = el("div");
      who.append(el("h2", "", desk.name), el("small", "", desk.role));
      header.append(avatar(desk), who, button("×", closeDesk, "b2-close"));
      const meta = el("div", "b2-code b2-meta");
      const tabs = el("div", "b2-row b2-tabs");
      // The project's files are the owner's to read and commit.
      for (const mode of party.owner ? (["monitor", "diff"] as const) : (["monitor"] as const)) {
        const b = button(mode === "monitor" ? "Monitor" : "Git diff", () => {
          tab = mode;
          updateDrawer(view());
        });
        b.ariaPressed = String(mode === tab);
        tabs.append(b);
      }
      if (party.mayAct)
        tabs.append(
          button("Character", () => {
            dialog("Edit character", desk.name + "  /  Personnel");
            const picker = castPicker(id, view());
            modal.append(
              picker.element,
              button(
                "Save character",
                () => {
                  picker.save(id);
                  modal.close();
                  sync();
                },
                "primary",
              ),
            );
          }),
        );
      if (party.owner) tabs.append(button("Review", () => openReview(desk)));
      if (party.mayAct) tabs.append(button("Move", () => reassign(desk)));
      const body = el("div", "b2-history");
      const footer = el("div", "b2-compose");
      if (tab === "monitor") {
        const input = el("textarea");
        input.value = drafts.get(id) || "";
        input.placeholder = `Assign work to ${desk.name}…`;
        input.rows = 3;
        input.ariaLabel = "Task";
        input.oninput = () => drafts.set(id, input.value);
        const send = button(
          "Send",
          async () => {
            const text = input.value.trim();
            if (!text) return;
            input.value = "";
            drafts.delete(id);
            try {
              await dispatch(id, text);
            } catch (e) {
              if (!input.value) {
                input.value = text;
                drafts.set(id, text);
              }
              throw e;
            }
          },
          "primary send",
        );
        input.onkeydown = (e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
            e.preventDefault();
            send.click();
          }
        };
        const row = el("div", "b2-row");
        row.append(
          button("Bonk", () => bonk(id)),
          button(
            "Stop run",
            async () => {
              const run = await currentRun(id);
              if (run) await shell.stopRun(run);
              await watchRuns();
            },
            "stop",
          ),
          send,
        );
        footer.append(input, row);
        footer.hidden = !party.mayAct;
      } else {
        const msg = el("input");
        msg.placeholder = "Commit message";
        msg.ariaLabel = "Commit message";
        footer.append(
          msg,
          button(
            "Stage all & commit",
            async () => {
              if (msg.value.trim()) {
                await shell.gitCommit(msg.value.trim(), { stageAll: true });
                msg.value = "";
                notify("Workspace committed.");
              }
            },
            "primary",
          ),
        );
      }
      drawer.replaceChildren(header, meta, tabs, body, footer);
    }
    if (drawer.querySelector(".b2-warning:focus-within")) return;
    const body = drawer.querySelector<HTMLElement>(".b2-history")!;
    const scroll = body.scrollTop,
      follow = fresh || scroll + body.clientHeight >= body.scrollHeight - 25;
    drawer.querySelector(".b2-meta")!.textContent = [desk.status, harnessName(desk.harness), desk.tokens]
      .filter(Boolean)
      .join("   /   ");
    body.replaceChildren();
    for (const request of state.pendingRequests.filter((r) => r.runId === running.get(id))) {
      const block = el("div", "b2-warning");
      block.append(
        el("strong", "", request.toolName || request.kind),
        el("p", "", request.prompt || request.title || request.toolArgs),
      );
      if (request.kind === "approval")
        for (const [choice, title] of [
          ["once", "Approve once"],
          ["session", "Session"],
          ["deny", "Deny"],
        ] as const) {
          block.append(button(title, () => shell.respondApproval(request.id, choice)));
        }
      else {
        const form = request.kind === "form" || request.kind === "elicitation";
        if (!form)
          for (const option of request.options ?? [])
            block.append(button(option.label, () => shell.respondClarify(request.id, option.id)));
        if (form || !request.options?.length || request.allowCustom) {
          const answer = el("textarea");
          answer.placeholder = form ? "Values as a JSON object" : "Your answer";
          answer.value = drafts.get(request.id) || "";
          answer.oninput = () => drafts.set(request.id, answer.value);
          if (form) block.append(el("pre", "", JSON.stringify(request.schema, null, 2)));
          block.append(
            answer,
            button("Answer", async () => {
              if (form) {
                const values: unknown = JSON.parse(answer.value);
                if (!values || typeof values !== "object" || Array.isArray(values))
                  throw new Error("Enter a JSON object.");
                await shell.respondForm(request.id, { ...values });
              } else await shell.respondClarify(request.id, answer.value);
              drafts.delete(request.id);
            }),
          );
        }
      }
      body.append(block);
    }
    if (tab === "diff") {
      body.append(el("pre", "", state.gitDiff || "No workspace diff available."));
      return;
    }
    drawer.querySelector<HTMLButtonElement>(".stop")!.disabled = !running.has(id);
    drawer.querySelector(".send")!.textContent = running.has(id) ? "Send after run" : "Send to desk";
    const report = reports.get(desk.name.toLowerCase());
    if (report)
      body.append(
        el("small", "b2-code", `${report.status}  ${report.updatedAt || ""}`),
        el("p", "", report.summary),
      );
    if (report?.question) body.append(el("div", "b2-warning", report.question));
    const reply = state.messages.findLast(
      (m) => m.role === "assistant" && m.content && !m.streaming && !m.error,
    );
    if (reply && "speechSynthesis" in window)
      body.append(
        button("Read latest reply", () => {
          const voice = window.speechSynthesis
            .getVoices()
            .find((v) => v.localService && v.lang.startsWith(navigator.language.slice(0, 2)));
          if (!voice) throw new Error("No local system voice available.");
          hush();
          const utterance = new SpeechSynthesisUtterance(reply.content);
          speaking = utterance;
          utterance.voice = voice;
          utterance.onend = () => {
            if (speaking === utterance) speaking = undefined;
          };
          window.speechSynthesis.speak(utterance);
        }),
        button("Stop reading", hush),
      );
    if (!state.messages.length) body.append(el("p", "b2-empty", "Ready for the first assignment."));
    for (const m of state.messages.slice(-18)) {
      const section = el("section");
      section.append(
        el(
          "b",
          "b2-code",
          [
            m.role,
            m.durationMs != null ? `${(m.durationMs / 1000).toFixed(1)}s` : "",
            m.cost ? `$${m.cost.toFixed(4)}` : "",
          ]
            .filter(Boolean)
            .join(" · "),
        ),
      );
      if (m.content || m.error) {
        // Text before and after a tool call is separate; content joins it without a break.
        const said = m.parts
          ?.flatMap((part) => (part.kind === "text" ? [part.text.trim()] : []))
          .join("\n\n");
        const text = m.error || said || m.content;
        section.append(el("p", "", text));
        if (/\/providers\.md|\/models\.md \(exit status 1\)|No models available|No API key/.test(text)) {
          section.append(el("div", "b2-warning", "No model was ready. Connect one under Settings, Models."));
        }
      }
      for (const t of m.toolCalls || [])
        section.append(el("pre", "", `${t.name}  ${t.status || ""}\n${t.output || ""}`));
      body.append(section);
    }
    body.scrollTop = follow ? body.scrollHeight : scroll;
  }
  function hire(harness?: string) {
    const state = view();
    dialog("Hire a worker", "Personnel   /   New desk");
    const name = el("input"),
      role = el("input"),
      task = el("textarea");
    name.placeholder = "Name";
    role.placeholder = "Assignment";
    task.rows = 2;
    task.placeholder = "Optional first task";
    const fields = el("div", "b2-fields");
    fields.append(field("Name", name), field("Role", role));
    name.value = freshNames(1, takenNames())[0];
    const picker = castPicker(null, state, harness, randomOutfits(1)[0]);
    const model = modelSelect(state);
    const roomSelect = el("select");
    roomSelect.add(new Option("Main office  ·  Unassigned pool", ""));
    for (const room of directory.entries)
      roomSelect.add(new Option(`${room.kind}  /  ${room.name}`, room.id));
    roomSelect.value = directory.current()?.id ?? "";
    const assign = button(
      "Assign cubicle",
      async () => {
        if (!name.value.trim()) {
          name.focus();
          return;
        }
        const person = name.value.trim(),
          job = role.value.trim() || "Studio engineer";
        if (!model.value) throw new Error(noModel());
        if (
          state.durableConversations.some(
            (c) =>
              !c.archived &&
              c.cwd === state.cwd &&
              reportFile((c.title || "").split(/ [—-] /)[0]) === reportFile(person),
          )
        )
          throw new Error("Use a different desk name for this project so reports stay separate.");
        const id = String(
          await party.ask("hire", {
            name: person,
            role: job,
            model: model.value,
            room: roomSelect.value,
            ...picker.value(),
          }),
        );
        if (!party.owner) await shell.refreshDurableConversations();
        const targetRoom = directory.entries.find((r) => r.id === roomSelect.value);
        modal.close();
        if ((targetRoom?.id ?? "") !== (directory.active || "")) await enterRoom(targetRoom);
        await inspect(id);
        if (task.value.trim()) await dispatch(id, task.value.trim());
      },
      "primary",
    );
    const place = el("div", "b2-fields");
    place.append(field("Model", model), field("Home room", roomSelect));
    modal.append(fields, picker.element, place, field("Directive", task), assign);
    name.focus();
  }
  function meeting() {
    dialog("Conference room", "02   /   Team meeting");
    closeDesk();
    if (!desks.length) {
      modal.append(
        el("p", "", "Assign a desk before calling a meeting."),
        button("Hire worker", () => hire(), "primary"),
      );
      return;
    }
    modal.append(el("p", "", "Invite up to four workers. Select a directive to send."));
    const selected = new Set(desks.slice(0, 4).map((d) => d.id)),
      people = el("div", "b2-people");
    for (const d of desks) {
      const chip = button(
        "",
        () => {
          if (selected.has(d.id)) selected.delete(d.id);
          else if (selected.size < 4) selected.add(d.id);
          chip.ariaPressed = String(selected.has(d.id));
        },
        "b2-person",
      );
      chip.ariaPressed = String(selected.has(d.id));
      const info = el("span");
      info.append(el("strong", "", d.name), el("small", "", d.role));
      chip.append(avatar(d), info);
      people.append(chip);
    }
    const row = el("div", "b2-row");
    for (const [label, text] of Object.entries(meetings))
      row.append(
        button(label, async () => {
          if (!selected.size) return;
          modal.close();
          for (const id of selected) {
            if (signal.aborted) return;
            await dispatch(id, `[Conference room · ${label}] ${text}`);
          }
          notify(`${label} · ${selected.size} workers`);
        }),
      );
    modal.append(people, row);
  }
  function portal(path?: string) {
    const state = view();
    dialog("Project portals", "01   /   Launch & switch");
    closeDesk();
    const [current, ...others]: Portal[] = portals(state);
    if (!party.owner) {
      for (const { id, game } of productions())
        modal.append(button(`${game.title}   ·   ${progress(id)}`, () => gamePanel(id), "primary"));
      for (const p of others.filter((p) => !production(p.path)))
        modal.append(
          button(p.label + "  →", () => enterRoom(directory.entries.find((r) => r.id === p.path))),
        );
      if (modal.children.length < 3) modal.append(el("p", "", "No games yet. Press N to greenlight one."));
      return;
    }
    const plan = directory.current();
    const link = playable(plan?.play || deskReports().find((r) => r.playtestUrl)?.playtestUrl || "");
    function addPlay(url: string) {
      const a = el("a", "b2-play", "Playtest  ↗");
      a.href = url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      modal.querySelector(".b2-play")?.remove();
      modal.insertBefore(a, modal.children[2] ?? null);
    }
    if (link) addPlay(link);
    const folder = el("input");
    folder.value = productions().at(-1)?.game.folder ?? "dist";
    folder.placeholder = "Published subfolder";
    modal.append(
      el("p", "", "Serve a published subfolder for 30 minutes. Use Review at a desk to capture this game."),
    );
    modal.append(
      field("Web game folder", folder),
      button("Start local playtest", async () => {
        if (!/^[\w-]+(?:\/[\w-]+)*$/.test(folder.value))
          throw new Error("Enter a relative folder such as dist or games/demo.");
        const result = await shell.runShellCommand(`.lumon/bin/studio-play ${folder.value}`, {
          cwd: state.cwd,
        });
        const url = playable(result.output.trim());
        if (result.exitCode || !url) throw new Error(result.output || "Could not start the build");
        if (plan) {
          directory.put({ ...plan, play: url });
        }
        addPlay(url);
      }),
    );
    const cmd = el("input");
    cmd.placeholder = "Launch command";
    cmd.value = current.command || "";
    const out = el("pre");
    out.hidden = true;
    const row = el("div", "b2-row");
    row.append(
      button(
        "Run command",
        async () => {
          if (!cmd.value.trim()) {
            cmd.focus();
            return;
          }
          out.hidden = false;
          out.textContent = "Running…";
          try {
            const r = await shell.runShellCommand(cmd.value, { cwd: state.cwd });
            out.textContent = `Exit ${r.exitCode}\n${r.output}`;
          } catch (e) {
            out.textContent = String(e);
          }
        },
        "primary",
      ),
      button("Open terminal", async () => {
        const t = await shell.openTerminal({ cwd: state.cwd, cols: 100, rows: 28 });
        notify(`Terminal opened · ${t.id}`);
      }),
    );
    modal.append(field(current.label, cmd), row, out);
    if (others.length) modal.append(el("span", "b2-code", "Other studios"));
    for (const p of others)
      modal.append(
        button(
          p.label + "  →",
          async () => {
            const other = directory.entries.find((r) => r.id === p.path);
            if (other) return enterRoom(other);
            await shell.selectProject(p.path);
            modal.close();
            scene?.jump("spawn");
            await refresh();
          },
          p.path === path ? "primary" : "",
        ),
      );
  }
  function syncGear() {
    batButton.ariaPressed = String(gear === "bat");
    gunButton.ariaPressed = String(gear === "gun");
  }
  function arm(value: Gear) {
    gear = gear === value ? "hands" : value;
    scene?.equip(gear);
    syncGear();
    notify(
      gear === "hands"
        ? "Equipment stowed."
        : gear === "bat"
          ? "Foam bat ready — left click a worker to hit."
          : "Dart gun ready — left click a worker to fire.",
    );
  }
  const armory = control("hr", "Armory", "", () => {
    dialog("HR armory", "B2  /  Equipment");
    for (const [id, label] of [
      ["hands", "Empty hands  ·  1"],
      ["bat", "Foam bat  ·  B"],
      ["gun", "Dart gun  ·  G"],
    ] as const) {
      const b = button(label, () => {
        if (gear !== id) arm(id);
        modal.close();
      });
      b.ariaPressed = String(gear === id);
      modal.append(b);
    }
    modal.append(
      el(
        "p",
        "",
        "Click a worker to request an HR intervention on their active run. Press E to inspect without intervening.",
      ),
    );
  });
  const batButton = control("bat", "Bat", "B", () => arm("bat"));
  const gunButton = control("dart", "Dart", "G", () => arm("gun"));
  syncGear();
  const walk = control("walk", "Walk", "", () => {
    if (inspected || selecting) closeDesk();
    scene?.walk();
  });
  const home = control("home", "Overview", "", () => {
    closeDesk();
    scene?.jump("spawn");
  });
  const recruit = control("hire", "Hire worker", "H", () => hire());
  const greenlight = control("game", "New game", "N", newGame);
  greenlight.className = "primary";
  const meet = control("meeting", "Meeting", "M", meeting),
    play = control("portal", "Projects", "P", () => portal());
  actions.append(walk, home, recruit, greenlight);
  dock.append(meet, play, batButton, gunButton);
  const hint = el("div", "b2-hint", "WASD   Move      Click   Look      E   Inspect");
  container.append(hint);
  function interact(t: Target, armed: boolean) {
    if (t.kind === "meeting") meeting();
    else if (t.kind === "armory") armory.click();
    else if (armed) void bonk(t.id).catch(error);
    else if (t.kind === "portal") {
      const plan = directory.current();
      // The wall screen of a game room starts its game.
      if (plan && production(plan.id) && (t.id === plan.id || t.id === plan.cwd)) {
        if (built(plan.id)) void playGame(plan.id).catch(error);
        else gamePanel(plan.id);
        return;
      }
      const url = plan && plan.id === t.id ? playable(plan.play) : undefined;
      if (url) window.open(url, "_blank", "noopener,noreferrer");
      else portal(t.id);
    } else if (t.id.startsWith("seat:")) {
      hire(
        (wings.find((w) => w.id === directory.active) ?? wings[0]).seats.find((d) => d.id === t.id)
          ?.harness || undefined,
      );
    } else void inspect(t.id).catch(error);
  }
  const shortcuts: Record<string, HTMLButtonElement> = {
    KeyH: recruit,
    KeyN: greenlight,
    KeyM: meet,
    KeyP: play,
    KeyR: chooseRoom,
  };
  // Intercept Escape before native <dialog> closes and leaks the key to scene.ts.
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.code !== "Escape" || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (container.querySelector(".b2-dict-pop")) return;
      if (modal.open) {
        e.preventDefault();
        e.stopImmediatePropagation();
        modal.close();
        return;
      }
      if (inspected || selecting) {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeDesk();
      }
    },
    { signal, capture: true },
  );
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || modal.open) return;
      if (!drawer.hidden || selecting) return;
      if (e.target instanceof HTMLElement && e.target.closest("input,textarea,select,[contenteditable=true]"))
        return;
      if (e.code === "KeyG" || e.code === "KeyB" || e.code === "Digit1") {
        arm(e.code === "KeyG" ? "gun" : e.code === "KeyB" ? "bat" : "hands");
        return;
      }
      if (e.code === "KeyT" && transit.size) {
        scene?.follow(following ? "" : (Array.from(transit.keys()).at(-1) ?? ""));
        return;
      }
      if (e.code === "KeyO" && production(directory.active)) {
        gamePanel(directory.active);
        return;
      }
      const key = shortcuts[e.code];
      if (key) {
        e.preventDefault();
        key.click();
      }
    },
    { signal },
  );
  void createScene(canvas, drawer, shell, signal, {
    interact,
    seated: (id) =>
      !id.startsWith("seat:") ||
      (wings.find((w) => w.id === directory.active) ?? wings[0]).seats.some(
        (d) => d.id === id && d.status === "Available",
      ),
    hover: (text) => (target.textContent = text),
    paused: () => modal.open || !drawer.hidden || selecting,
    crossed(id) {
      directory.enter(id);
      sync();
      void refresh();
    },
    following(id) {
      following = id;
      showTraffic();
    },
    arrived(id) {
      const t = transit.get(id);
      transit.delete(id);
      showTraffic();
      if (t) notify(`${t.name} seated · ${t.destination} / ${t.number}`);
      queueMicrotask(sync);
    },
    locked: (on) => {
      walk.ariaPressed = String(on);
      hint.textContent = on
        ? "WASD Move  ·  Q/F Turn  ·  E Inspect  ·  Esc Free mouse"
        : "WASD Move  ·  Click Look  ·  E Inspect";
    },
  })
    .then((value) => {
      scene = value;
      scene?.equip(gear);
      sync();
    })
    .catch((e) => {
      if (!signal.aborted) container.append(el("div", "b2-failure", `3D unavailable: ${e.message}`));
    });
  const unsub = shell.subscribe(sync);
  sync();
  void watchRuns().catch(() => {});
  // Browsers slow a hidden page's timers to one a minute. A worker's clock keeps productions and
  // other directors' requests going while this window is behind another.
  let clock: Worker | undefined;
  const beat = () => void party.tick(view().cwd).catch(() => {});
  const slow = window.setInterval(beat, 200);
  let lastPoll = 0;
  try {
    clock = new Worker(shell.pluginAssetUrl("@pi-in-go/pigrance", "clock.js"));
    clock.onmessage = () => {
      beat();
      if (document.hidden && performance.now() - lastPoll > 3000) pollStudio();
    };
  } catch {
    // The page's own timers still work.
  }
  window.addEventListener("pagehide", () => party.leave(), { signal });
  function pollStudio() {
    lastPoll = performance.now();
    if (!document.hidden || party.shared) void watchRuns().catch(() => {});
    if (!party.owner) return;
    void store
      .load()
      .then((changed) => {
        if (changed) sync();
        return producer.tick(view().cwd);
      })
      .catch(error);
  }
  const runPoll = window.setInterval(pollStudio, 3000);
  const poll = window.setInterval(() => {
    if (!document.hidden) void refresh();
  }, 15000);
  return () => {
    hush();
    reviewSession?.abort();
    lifetime.abort();
    party.stop();
    clock?.terminate();
    clearInterval(slow);
    clearInterval(poll);
    clearInterval(runPoll);
    clearTimeout(timer);
    unsub();
    modal.close();
    container.replaceChildren();
  };
}
