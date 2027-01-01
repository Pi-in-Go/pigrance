import type { PiGRoamShell, ShellState } from "@pig-roam/app/v1/web";
import {
  assignment,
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
import { director, freshNames, personOf, reportFile } from "./people";
import {
  assign as assignWork,
  harnessOf,
  doing,
  fieldOf,
  jobOf,
  lead,
  modelOf,
  Producer,
  production,
  productions,
  progress,
  research,
  temper,
  tester,
  working,
  type Crew,
  type Role,
} from "./production";
import { closest, consult, MANAGER_HARNESS } from "./manager";
import { forget, interviews, leaving, learn, lessons, marks, pick, Staff, type Field } from "./staff";
import { goOn, isStop, MANAGER, NoMicrophone, Voice, voiceOf } from "./voice";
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
import { Directory, playable, valid as validRoom, type Room } from "./rooms";
import type { Gear } from "./hands";

const icons = {
  home: "M3 11 12 3l9 8v10H3zM9 21v-7h6v7",
  hire: "M9 12a4 4 0 1 0 0-8a4 4 0 0 0 0 8 M2 21v-2q0-4 7-4t7 4v2 M19 7v6m-3-3h6",
  games: "M3 5h7v6H3z M14 5h7v6h-7z M3 15h7v5H3z M14 15h7v5h-7z",
  hr: "M4 20l5-5m-6 3l3 3m2-5 2-5 7-8q2-2 4 0t0 4l-8 7-5 2Z",
  bat: "M4 20l5-5m-6 3l3 3m2-5 2-5 7-8q2-2 4 0t0 4l-8 7-5 2Z",
  dart: "M4 20l6-6m2-2l7-7m-6 1l5 5M6 18l-2 2m4-6l4 4",
  walk: "M12 2l3 3m-3-3L9 5m3-3v20l3-3m-3 3-3-3M2 12l3-3m-3 3 3 3m-3-3h20l-3-3m3 3-3 3",
  game: "M7 8h10a5 5 0 0 1 5 5v1a4 4 0 0 1-7 2.6H9A4 4 0 0 1 2 14v-1a5 5 0 0 1 5-5zM7 11v4m-2-2h4M16 12h.2M18 14h.2",
  ideas: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z",
  mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z M19 11a7 7 0 0 1-14 0 M12 18v3 M8.5 21h7",
  sound: "M4 9v6h4l5 4V5L8 9H4z M16.5 9a4 4 0 0 1 0 6 M19 6.5a8 8 0 0 1 0 11",
  quiet: "M4 9v6h4l5 4V5L8 9H4z M17 9.5l5 5m0-5-5 5",
};
function icon(name: keyof typeof icons) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", icons[name]);
  svg.append(path);
  return svg;
}
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const listed = (names: string[]) => new Intl.ListFormat("en").format(names);
function photo(look: Look) {
  const node = el("span", "b2-photo");
  node.append(portrait(look, 96));
  return node;
}
const avatar = (desk: Desk) => photo(desk.look);
interface Report {
  summary: string;
  status: string;
  checkPassed?: boolean;
  updatedAt?: string;
  question?: string;
  screenshotPath?: string;
  recordingPath?: string;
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
    (!("recordingPath" in r) || typeof r.recordingPath === "string") &&
    (!("screenshotPath" in r) || typeof r.screenshotPath === "string") &&
    (!("question" in r) || typeof r.question === "string") &&
    (!("updatedAt" in r) || typeof r.updatedAt === "string")
  );
}
// What was said in a chat, without what the studio adds to every message.
function plainly(role: string, text: string) {
  if (role !== "user") return text.trim();
  if (/^(You were interrupted[^\n]*\n\n)?You are [^\n]*is the studio director\./.test(text)) return "";
  if (text.startsWith("[Studio:")) text = text.slice(text.indexOf("\n") + 1);
  return text.startsWith("HR intervention:") ? "Bonk." : text.replace(/\n\n\(Answer[^]*$/, "").trim();
}
// Files and commands, as somebody who does not read code would put them.
function deeds(calls: { name: string }[]) {
  let made = 0,
    tried = 0,
    read = 0;
  for (const { name } of calls) {
    if (/edit|write|patch/i.test(name)) made++;
    else if (/bash|shell|exec|terminal/i.test(name)) tried++;
    else read++;
  }
  const count = (n: number, one: string, many: string) => (n ? [n === 1 ? one : `${n} ${many}`] : []);
  return [
    ...count(made, "changed something", "changes"),
    ...count(tried, "tried something", "tries"),
    ...count(read, "looked something up", "look-ups"),
  ].join(", ");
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
      const { models, harnesses, activeHarness } = view();
      return {
        values: Object.fromEntries(store.entries()),
        reports: [...reports],
        models: models.map(({ id, name }) => ({ id, name })) as ShellState["models"],
        harnesses: harnesses.map(({ id, name, available }) => ({
          id,
          name,
          available,
        })) as ShellState["harnesses"],
        activeModel: teamModel(),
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
    if (party.owner)
      return { ...state, harnesses: state.harnesses.filter((h) => h.id !== MANAGER_HARNESS && !unfit(h.id)) };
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
  const voice = new Voice(
    shell,
    party.owner,
    () => view().cwd,
    () => showVoice(),
  );
  const canvas = el("canvas", "b2-canvas");
  canvas.tabIndex = -1;
  canvas.ariaLabel = "Walkable studio. WASD to walk, V to talk, E to look at a desk.";
  const header = el("div", "b2-location"),
    room = el("strong"),
    count = el("span");
  const chooseRoom = button("", games, "b2-rooms");
  chooseRoom.ariaLabel = "Games";
  chooseRoom.append(room, el("span", "", "▾"));
  const stage = button("", () => gamePanel(directory.active), "b2-stage");
  const connect = button("Connect an AI account", () => settings.open("models"), "primary");
  connect.hidden = true;
  const tools = button("", () => settings.open("setup"));
  tools.hidden = true;
  header.append(el("b", "b2-number", "B2"), chooseRoom, count, stage, connect, tools);
  const staff = new Staff(
    shell,
    (message, aloud) => {
      notify(message);
      if (aloud) announce(message);
    },
    (worker, prompt, harness, model) =>
      assignWork(shell, worker, { prompt, harness, model, cwd: view().cwd }),
    (id) => goodbye(id),
  );
  const producer = new Producer(
    shell,
    () => sync(),
    (message, aloud, who) => {
      notify(who ? `${who}: ${message}` : message);
      if (aloud) announce(message, who);
    },
    () => !settings.problem(),
    staff,
  );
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
    error,
    invite,
    thinksWith,
    voice,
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
    inspected = "";
  let desks: Desk[] = [],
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
  modal.addEventListener("close", () => {
    if (modal.open || signal.aborted) return;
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
  // The one place to tell the studio anything: hold V and talk, or type.
  const bar = el("div", "b2-bar"),
    caption = el("div", "b2-caption"),
    say = el("input"),
    speaker = button("", () => voice.mute(voice.aloud), "b2-icon");
  const mic = el("button", "b2-mic");
  mic.type = "button";
  // Not `button`, which is off while it works: a second press ends it.
  mic.onclick = () => void talk(() => false).catch(error);
  mic.append(icon("mic"), el("kbd", "", "V"));
  say.maxLength = 4000;
  say.ariaLabel = "Tell the studio";
  say.onkeydown = (e) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      say.blur();
      scene?.walk();
      return;
    }
    if (e.key !== "Enter" || e.isComposing) return;
    e.preventDefault();
    const text = say.value.trim();
    say.value = "";
    say.blur();
    if (text) void order(text).catch(error);
  };
  say.onfocus = () => scene?.syncInput();
  say.onblur = () => scene?.syncInput();
  const line = el("div", "b2-row");
  line.append(mic, say, speaker);
  caption.ariaLive = "polite";
  bar.append(caption, line);
  container.insertBefore(bar, reticle);
  // Who the words are for. The floor manager passes on what is meant for others.
  let looking = "";
  const listener = () => desks.find((d) => d.id === (inspected || looking));
  function showListener() {
    const to = listener()?.name ?? production(directory.active)?.title;
    say.placeholder = to ? `Tell ${to} what you want…` : "Tell the studio what you want…";
  }
  function showVoice() {
    mic.dataset.state = voice.state;
    mic.style.setProperty("--level", voice.level.toFixed(2));
    mic.title =
      voice.state === "listening" ? "Listening. Press again when you are done" : "Talk (hold V, or tap it)";
    mic.ariaLabel = mic.title;
    speaker.replaceChildren(icon(voice.aloud ? "sound" : "quiet"));
    speaker.title = speaker.ariaLabel = voice.aloud ? "Stop speaking aloud" : "Speak aloud";
    if (voice.state === "listening") show("", "Listening…");
    const here = modal.querySelector(".b2-ask button span");
    if (here)
      here.textContent = {
        idle: "Talk",
        starting: "One moment…",
        listening: "Listening…",
        thinking: "Writing it down…",
      }[voice.state];
  }
  let fading = 0;
  function show(you: string, them: string, stay = true) {
    clearTimeout(fading);
    caption.replaceChildren();
    if (you) caption.append(el("p", "b2-you-said", you));
    if (them) caption.append(el("p", "", them));
    caption.hidden = !you && !them;
    if (!stay) fading = window.setTimeout(() => (caption.hidden = true), 6000 + them.length * 60);
  }
  caption.hidden = true;
  showVoice();
  // News from the floor manager.
  function announce(message: string, who?: string) {
    show("", who ? `${who}: ${message}` : message, false);
    voice.say(message, who ? voiceOf(who) : MANAGER);
  }
  function speak(id: string, text: string) {
    const name = desks.find((d) => d.id === id)?.name ?? "";
    const short = text
      .replace(/[*_`#]+/g, "")
      .trim()
      .slice(0, 170);
    voice.say(text, voiceOf(name), () => scene?.say(id, short));
  }
  let ordering = 0;
  async function order(text: string) {
    const turn = ++ordering;
    const to = inspected || looking;
    voice.hush();
    show(text, "…");
    const waiting = window.setTimeout(
      () => turn === ordering && show(text, "The floor manager is on it…"),
      1800,
    );
    try {
      const answer = (await party.ask("direct", { text, room: directory.active, looking: to })) as Answer;
      clearTimeout(waiting);
      if (turn === ordering) show(text, answer.say, false);
      voice.say(answer.say, MANAGER);
      if (!party.owner) await shell.refreshDurableConversations();
      if (answer.go === "main") await enterRoom();
      else if (answer.go && answer.go !== directory.active) await arrive(answer.go);
      if (answer.tools !== undefined) await settings.open("tools", answer.tools);
      if (answer.show) await openGame(answer.show.target, answer.show.what);
      if (answer.talk) await chat(answer.talk.worker, answer.talk.text);
    } catch (e) {
      clearTimeout(waiting);
      const why = e instanceof Error ? e.message : String(e);
      if (turn === ordering) show(text, why, false);
      voice.say(why, MANAGER);
    }
  }
  // Ask somebody at their desk, and hear what they say.
  async function chat(id: string, text: string) {
    await inspect(id);
    const { done } = await dispatch(
      id,
      `${text}\n\n(Answer the director out loud: at most three short, plain sentences, no code and no file names.)`,
    );
    await done;
    const reply = view().activeDurableId === id ? view().messages.at(-1) : undefined;
    if (reply?.role === "assistant" && reply.content.trim()) speak(id, reply.content);
  }
  async function talk(held: () => boolean) {
    if (voice.state === "listening") return voice.stop();
    if (voice.state !== "idle") return;
    const box = modal.open ? modal.querySelector("textarea") : null;
    try {
      const { ready } = await voice.status();
      if (!ready) return voiceSetup();
      const words = await voice.listen(held);
      showVoice();
      if (!words) {
        if (modal.open) throw new Error("I did not hear anything.");
        return show("", "I did not hear anything.", false);
      }
      if (!box?.isConnected) return await order(words);
      show("", "");
      box.value = [box.value.trim(), words].filter(Boolean).join(" ");
      box.focus();
    } catch (e) {
      show("", "");
      if (e instanceof NoMicrophone && e.window && party.owner) return microphoneElsewhere();
      throw e;
    }
  }
  function voiceSetup() {
    if (!party.owner) throw new Error("Voice is not set up yet. Ask the studio's owner, or type.");
    return settings.open("voice");
  }
  function microphoneElsewhere() {
    dialog("Talk in Chrome", "B2   /   Voice");
    modal.append(
      el(
        "p",
        "",
        "The PiG Roam app can't use the microphone. Chrome can. It opens signed in: press Pigrance at the top right there, then hold V and talk. Typing works here as before.",
      ),
      button(
        "Open in Chrome",
        async () => {
          const { ownerLink } = await shell.apiFetch<{ ownerLink?: string }>("/api/signin?reveal=1");
          if (!ownerLink) throw new Error("PiG Roam gave no link to sign in with.");
          await openHere(ownerLink, "Google Chrome");
          modal.close();
        },
        "primary",
      ),
    );
  }

  function control(sign: keyof typeof icons, label: string, key: string, click: () => unknown) {
    const btn = button(label, click);
    btn.title = label + (key ? `  (${key})` : "");
    btn.ariaLabel = label;
    btn.replaceChildren(icon(sign), el("span", "", label));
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
    voice.hush();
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
  // Every game of the studio: the ones with a team, and the ones made before.
  function games() {
    dialog("Games", "B2   /   Everything the studio makes");
    const list = el("div", "b2-games");
    const card = (title: string, state: string, shot: ImageBitmap | undefined, ...actions: HTMLElement[]) => {
      const box = el("section", "b2-game"),
        row = el("div", "b2-row");
      box.append(poster(shot, title), el("strong", "", title), el("small", "", state));
      row.append(...actions);
      box.append(row);
      list.append(box);
    };
    for (const { id, game } of productions().reverse()) {
      const walk = button("Walk in", () => enterRoom(directory.entries.find((r) => r.id === id)));
      const play = button("Play", () => openGame({ id }, "game"), "primary");
      card(game.title, progress(game), gameScreen(id).shot, ...(built(id) ? [play] : []), walk);
    }
    for (const { folder, title } of shelf()) {
      const play = button("Play", () => openGame({ folder }, "game"), "primary");
      const team = button("Give it a team", async () => {
        modal.close();
        await arrive(String(await party.ask("adopt", { folder })));
      });
      card(title, "Made before. No team yet", undefined, play, ...(party.mayAct ? [team] : []));
    }
    if (!list.childElementCount) list.append(el("p", "", "No games yet. What should the first one be?"));
    const row = el("div", "b2-row");
    if (party.mayAct) row.append(button("New game", newGame, "primary"));
    if (directory.active) row.append(button("Main office", () => enterRoom()));
    modal.append(list, row);
  }
  // What people found out, newest first. One press turns an idea into work.
  function ideas() {
    dialog("What we found out", "B2   /   Research");
    const list = el("div", "b2-found");
    for (const { asked } of research()) {
      const box = el("section");
      box.append(el("strong", "", asked.question), el("small", "", `${asked.name}, for ${asked.by}`));
      if (asked.status !== "done")
        box.append(el("p", "", asked.status === "working" ? "Still looking…" : "Found nothing."));
      else box.append(el("p", "", asked.short));
      for (const idea of asked.ideas) {
        const row = el("div", "b2-row"),
          info = el("span");
        info.append(el("strong", "", idea.title), el("small", "", idea.why));
        row.append(info);
        if (idea.link) {
          const a = el("a", "", "See it");
          a.href = idea.link;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          row.append(a);
        }
        const game = [asked.game, directory.active].find((id) => production(id));
        const text = `${idea.title}. ${idea.do}${idea.link ? ` Seen at ${idea.link}` : ""}`;
        if (party.mayAct && idea.do)
          row.append(
            button("Do it", async () => {
              if (game) announce(String(await party.ask("wish", { id: game, text, craft: idea.craft })));
              else {
                modal.close();
                await order(text);
              }
            }),
          );
        box.append(row);
      }
      list.append(box);
    }
    if (!list.childElementCount)
      list.append(
        el(
          "p",
          "",
          "Nobody has looked anything up yet. Ask for something: “find out how other games do boss fights”, or “find us some creepy sounds”.",
        ),
      );
    modal.append(list);
    if (party.mayAct)
      modal.append(
        ...ask("What should somebody find out?", "Find out", (text) => order(`Research this: ${text}`)),
      );
  }
  // Everything somebody did, with files, commands and diffs, in PiG Roam's own view.
  function fullChat() {
    shell.setRoute("coding");
    shell.setActiveSkin(null);
  }
  // For whoever reads code: the folder in an editor, or in the file manager.
  async function openCode(folder: string) {
    const at = quote(`${view().cwd}/${folder}`);
    const editors = ["Visual Studio Code", "Cursor", "Zed"].map(
      (name) => `open -a ${quote(name)} ${at} 2>/dev/null`,
    );
    const start = navigator.platform.startsWith("Mac")
      ? [...editors, `open ${at}`].join(" || ")
      : `xdg-open ${at}`;
    const { exitCode } = await run(shell, view().cwd, start);
    if (exitCode !== 0) throw new Error("The folder did not open.");
  }
  function poster(shot: ImageBitmap | undefined, title: string) {
    const c = el("canvas", "b2-poster");
    c.width = 480;
    c.height = 270;
    const g = c.getContext("2d")!;
    g.fillStyle = "#123b33";
    g.fillRect(0, 0, 480, 270);
    if (shot) g.drawImage(shot, 0, 0, 480, 270);
    else {
      g.fillStyle = "#d5e8cd";
      g.font = "34px Georgia";
      g.textAlign = "center";
      g.fillText(title, 240, 146, 430);
    }
    return c;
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
    modal.append(el("span", "b2-code", "AI models and agents they may use"));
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
        "To let somebody pay with their own key, add it under Settings, AI accounts, as another server with their name, then tick only that provider here. These limits hold in the studio. PiG Roam's own chat page does not know them, so they guide people you trust and do not stop somebody determined.",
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
        "It lets one person in. The first time, their browser says the connection is not private, because this computer made its own certificate. They press Advanced, then Proceed. To take somebody out again, use Share… on the project in PiG Roam.",
      ),
    );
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
    dialog("Send to another room", desk.name);
    const send = (destination?: Room) => {
      seating.release(desk.id);
      directory.assign(desk.id, destination);
      moving = desk.id;
      closeDesk();
      modal.close();
    };
    for (const wing of wings) {
      if (wing.id === (directory.current()?.id ?? "")) continue;
      modal.append(button(wing.name, () => send(wing.plan)));
    }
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
          role: rest.join(" — ") || "Game maker",
          status,
          ...casting(conv.id, state),
          summary: report?.summary || "Ready for work",
          tool: tool ? deeds([tool]) : "",
          tokens: "",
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
        name: harness ? nameOf(harness) : "Open desk",
        role: harness ? "Looking for work" : "Nobody here yet",
        harness: harness || "",
        look: dress(harness || preferred(state), plain),
        status: harness ? "Available" : "Vacant",
        summary: "Press E to hire",
        tool: "",
        tokens: "",
      };
    });
  }
  async function openStudio(cwd: string) {
    if (!cwd) return;
    const ready = await settings.prepare();
    if (!ready || cwd !== view().cwd || !ready.node) return;
    if (ready.studio) {
      await shell.selectProject(ready.studio);
      return sync();
    }
    await store.load();
    sync();
    void voice.status().catch(() => {});
    await Promise.all([settings.discover(), settings.added()]);
  }
  function sync() {
    if (signal.aborted) return;
    const state = view();
    const workspaceChanged = state.cwd !== priorCwd;
    if (workspaceChanged) {
      priorCwd = state.cwd;
      reports.clear();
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
    room.textContent = current?.name ?? "Main office";
    const game = current && production(current.id);
    stage.hidden = !game;
    stage.textContent = game ? progress(game) : "";
    stage.append(el("kbd", "", "O"));
    stage.dataset.status = game?.status ?? "";
    if (modal.open && modal.dataset.game) gamePanel(modal.dataset.game);
    const busy = desks.filter((d) => d.status === "Running").length;
    count.textContent = busy
      ? `${busy} of ${desks.length} working`
      : `${desks.length} ${desks.length === 1 ? "person" : "people"}`;
    const lacking = party.owner ? settings.problem() : "";
    tools.textContent = lacking;
    tools.hidden = !lacking;
    connect.hidden = !party.owner || state.models.length > 0 || performance.now() < settled;
    scene?.people(party.walkers.values());
    for (const b of [recruit, greenlight, bar, batButton, gunButton]) b.hidden = !party.mayAct;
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
        const b = button("", () => (d.status === "Available" ? hire() : inspect(d.id)), "b2-person");
        b.title = `${d.name} · ${d.role} · ${nameOf(d.harness)}`;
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
    scene?.portals(
      [...productions()]
        .sort((a, b) => Number(b.id === current?.id) - Number(a.id === current?.id))
        .slice(0, 3)
        .map(({ id, game }) => ({ path: id, label: game.title, ...gameScreen(id) })),
    );
    showListener();
    if (inspected) updateDrawer(state);
    if (workspaceChanged) void refresh();
    if (state.activeRunId !== followed) {
      followed = state.activeRunId;
      void watchRuns().catch(() => {});
    }
  }
  const built = (id: string) => !!production(id)?.playable;
  function gameScreen(id: string) {
    const p = production(id);
    if (!p) return {};
    const shotPath = p.result?.screenshotPath ?? newestShot(p.crew);
    return {
      action: p.playable ? "Play   →" : progress(p),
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
    for (const { value } of interviews()) for (const c of value.people) if (c.shot) wanted.add(c.shot);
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
  // Serve a game or a recording. A director on another computer names this one as they reach it.
  async function serveGame(target: string, hostname = "127.0.0.1") {
    if (!/^[\w.:-]+$/.test(hostname)) throw new Error("This computer was not found.");
    const { output, exitCode } = await run(
      shell,
      view().cwd,
      `.lumon/bin/studio-play ${quote(target)} ${quote(hostname)}`,
    );
    if (exitCode !== 0) throw new Error("There is nothing to play yet.");
    return output.trim();
  }
  // What to open: a game by its room, one without a team by its folder, or the last video of a worker.
  type Show = { id?: string; folder?: string; worker?: string };
  function showing({ id, folder, worker }: Show, what: string) {
    const p = id ? production(id) : undefined;
    const old =
      shelf().find((g) => g.folder === folder) ??
      interviews()
        .flatMap(({ value }) => value.people)
        .find((c) => c.state === "done" && c.folder === folder);
    const report = reports.get(
      wings
        .flatMap((w) => w.seats)
        .find((d) => d.id === worker)
        ?.name.toLowerCase() ?? "",
    );
    const target = worker
      ? report?.recordingPath
      : what === "game"
        ? (p?.folder ?? old?.folder)
        : p?.result?.recordingPath;
    if (!target)
      throw new Error(what === "game" ? "There is no playable version yet." : "There is no video yet.");
    return target;
  }
  async function openGame(show: Show, what: "game" | "recording") {
    // Open the tab while the click still counts, then send it to the game. Spoken orders and app windows get none.
    const page = window.open("about:blank", "_blank");
    if (page) page.opener = null;
    try {
      const { hostname } = location;
      const url = party.owner
        ? await serveGame(showing(show, what))
        : await party.ask("play", { ...show, what, hostname: hostname.replace(/^\[|\]$/g, "") });
      const to = new URL(String(url));
      if (to.protocol !== "http:" || !(playable(to.href) || to.hostname === hostname))
        throw new Error("The game could not be opened.");
      if (page) page.location.href = to.href;
      else if (party.owner) await openHere(to.href);
      else offer("Your browser wants a click for this.", to.href);
    } catch (e) {
      page?.close();
      throw e;
    }
  }
  // In the browser of this computer.
  async function openHere(url: string, browser = "") {
    const start = navigator.platform.startsWith("Mac")
      ? `open ${browser && `-a ${quote(browser)}`}`
      : "xdg-open";
    const { exitCode } = await run(shell, view().cwd, `${start} ${quote(url)}`);
    if (exitCode !== 0) throw new Error("The browser did not open.");
  }
  function offer(text: string, url: string) {
    dialog("Ready", "B2   /   Play");
    const link = el("a", "b2-play", "Open it");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.onclick = () => modal.close();
    modal.append(el("p", "", text), link);
  }
  // The production's buttons. The owner's window does them, for whoever asked.
  function command(action: "hold" | "resume", id: string) {
    return party.ask(action, { id });
  }
  async function halt(id: string, note: string) {
    const runs = await producer.hold(id, note);
    await Promise.all(runs.map((r) => shell.stopRun(r).catch(() => {})));
    await watchRuns();
  }
  async function undo(id: string) {
    await halt(id, "Going one version back.");
    // Nobody may still be writing.
    for (let i = 0; i < 40 && production(id)!.crew.some((w) => running.has(w.id)); i++) {
      await pause(150);
      await watchRuns();
    }
    await producer.back(view().cwd, id);
    return `${production(id)!.title} is one version back. Say it again to go further.`;
  }
  async function stopEveryone(id: string, by: string) {
    const p = production(id);
    if (!p) return;
    await halt(id, `Stopped by ${by}. Say “keep going” when they may work again.`);
  }
  let panelKey = "";
  function gamePanel(id: string) {
    const p = production(id);
    if (!p) return;
    const busy = p.crew.filter((w) => running.has(w.id));
    const key = JSON.stringify([id, p, busy.map((w) => w.id), p.crew.map((w) => assignment(w.id))]);
    const open = modal.open && modal.dataset.game === id;
    if (open && (key === panelKey || modal.querySelector("textarea")?.value)) return;
    dialog(p.title, progress(p));
    modal.dataset.game = id;
    panelKey = key;
    if (p.note) modal.append(el("div", "b2-warning", p.note));
    const row = el("div", "b2-row");
    const play = button(
      built(id) ? "Play" : "Nothing to play yet",
      () => openGame({ id }, "game"),
      "primary",
    );
    play.disabled = !built(id);
    row.append(play);
    if (p.result?.recordingPath)
      row.append(button("Watch the playtest", () => openGame({ id }, "recording")));
    if (p.status === "paused" && party.mayAct) row.append(button("Keep going", () => command("resume", id)));
    if ((p.status === "working" || busy.length) && party.mayAct)
      row.append(button("Stop everyone", () => command("hold", id)));
    if (p.playable && party.mayAct)
      row.append(button("Undo", async () => announce(String(await party.ask("undo", { id })))));
    if (party.owner) row.append(button("Open the code", () => openCode(p.folder)));
    modal.append(row);
    modal.append(el("span", "b2-code", "The team"));
    const people = el("div", "b2-team");
    for (const w of p.crew) {
      const job = jobOf(p, w.id);
      const chip = button(
        "",
        async () => {
          modal.close();
          await inspect(w.id);
        },
        "b2-person",
      );
      const info = el("span");
      const state = running.has(w.id) ? "Working" : job ? "Starts soon" : "Free";
      info.append(
        el("strong", "", `${w.name}, ${w.role}`),
        el("small", "", job && job.kind !== "part" ? doing(job) : w.does),
        el("small", "", `${state}, on ${nameOf(harnessOf(w))}`),
      );
      chip.dataset.status = running.has(w.id) ? "Running" : "";
      chip.append(photo(casting(w.id, view()).look), info);
      people.append(chip);
    }
    modal.append(people);
    if (party.mayAct)
      modal.append(...ask("What should be different?", "Tell the team", (text) => order(text)));
  }
  // A box to type or talk into, with its button.
  function ask(placeholder: string, label: string, send: (text: string) => Promise<unknown>) {
    const text = el("textarea");
    text.rows = 3;
    text.maxLength = 4000;
    text.placeholder = placeholder;
    text.ariaLabel = placeholder;
    const row = el("div", "b2-row b2-ask");
    const go = button(
      label,
      async () => {
        const said = text.value.trim();
        if (!said) return text.focus();
        text.value = "";
        modal.close();
        await send(said);
      },
      "primary",
    );
    text.onkeydown = (e) => {
      if (e.key !== "Enter" || e.shiftKey || e.isComposing) return;
      e.preventDefault();
      go.click();
    };
    const mic = el("button");
    mic.type = "button";
    // Not `button`, which is off while it works: a second press ends it.
    mic.onclick = () => void talk(() => false).catch(error);
    mic.append(el("span", "", "Talk"));
    mic.title = "Say it instead of typing";
    mic.prepend(icon("mic"));
    row.append(mic, go);
    return [text, row];
  }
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
  // What the teams think with, unless a worker has been given something else.
  function teamModel() {
    const { models, activeModel } = view();
    const kept = store.get("model");
    return (
      (models.find((m) => m.id === kept) ?? models.find((m) => m.id === activeModel) ?? models[0])?.id ?? ""
    );
  }
  // The floor manager only has to understand, and quickly. A small model of the same account does.
  function quickModel(may: (id: string) => boolean) {
    const model = teamModel();
    const small = view().models.find(
      (m) => providerOf(m.id) === providerOf(model) && /haiku|flash|mini|luna|lite/i.test(m.id) && may(m.id),
    );
    return small?.id ?? model;
  }
  async function hireAs(name: string, job: Role, harness: string, look?: Outfit) {
    const id = await employ(name, job.role, teamModel());
    cast(id, { harness, look });
    return id;
  }
  // The agents of a new team: the PiG harnesses whose work needed the least fixing so far, in turns. Others' accounts only when asked for.
  function usual(fields: Field[], but = "") {
    const ready = view().harnesses.filter((h) => h.available !== false && !talksOnly(h.id));
    const pigs = ready.filter((h) => (members().find((m) => m.id === h.id)?.kind ?? "pig") === "pig");
    const ids = pigs.map((h) => h.id);
    const free = ids.filter((id) => id !== but);
    return fields.map((field, i) => pick(field, free.length ? free : ids, teamModel(), i) ?? "pig-lumon");
  }
  async function produce(
    plan: { title: string; pitch: string; roles: (Role & { harness?: string })[]; folder?: string },
    by: string,
  ) {
    const { title, pitch } = plan;
    const { cwd } = view();
    const jobs: (Role & { harness?: string })[] = [lead, ...plan.roles, tester];
    const names = freshNames(jobs.length, takenNames()),
      looks = randomOutfits(jobs.length),
      agents = usual(jobs.map((j) => (j === lead ? "lead" : j === tester ? "qa" : j.craft)));
    const slug =
      title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "game";
    const used = new Set(productions().map(({ game }) => game.folder));
    let folder = plan.folder ?? `games/${slug}`;
    const exists = async (path: string) =>
      used.has(path) || (await run(shell, cwd, `test -e ${quote(path)}`)).exitCode === 0;
    if (!plan.folder) for (let n = 2; await exists(folder); n++) folder = `games/${slug}-${n}`;
    const crew: Crew[] = [];
    for (const [i, job] of jobs.entries()) {
      const harness = job.harness || agents[i];
      const id = await hireAs(names[i], job, harness, looks[i]);
      store.set("seat:" + id, i);
      const part = job === lead ? "lead" : job === tester ? "qa" : "maker";
      const { role, does, craft, file } = job;
      crew.push({ id, name: names[i], part, role, does, craft, file, harness });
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
    const model = teamModel();
    await producer.start(room.id, { title, pitch, folder, model, crew, by }, !!plan.folder);
    await shell.refreshDurableConversations();
    void producer.tick(cwd).catch(error);
    return { id: room.id, crew };
  }
  const shelf = () => {
    const list = store.get("shelf");
    const used = new Set(productions().map(({ game }) => game.folder));
    return (Array.isArray(list) ? (list as { folder: string; title: string }[]) : []).filter(
      (g) => !used.has(g.folder),
    );
  };
  async function adopt(folder: string, by: string) {
    const old = shelf().find((g) => g.folder === folder);
    if (!old) throw new Error("That game is gone.");
    const pitch =
      "This game was made earlier. DESIGN.md and its files say what it is. Keep what is good about it.";
    return (await produce({ title: old.title, pitch, roles: [], folder }, by)).id;
  }
  // Everything only the owner's window can do. Invited directors ask for it by name, so every value
  // here may come from another person's browser and is checked before it is used.
  async function perform(action: string, args: Args, who: string, person?: string): Promise<unknown> {
    // Right after opening, the saved studio is still on its way.
    for (let i = 0; i < 150 && !store.ready; i++) await pause(100);
    if (!store.ready) throw new Error("The studio is still opening. Try again.");
    const mine = !person;
    const permit = (id: string) => {
      if (!id)
        throw new Error(
          mine
            ? "No AI account is connected yet. Open Settings, AI accounts."
            : "You have no models here yet. Ask the studio's owner to allow some.",
        );
      if (person && !mayUse(person, id)) throw new Error(`You can't use ${id} here. Ask the studio's owner.`);
      return id;
    };
    const allowed = (harness: string) => {
      if (person && ownAccount(harness) && !mayUse(person, agentRule(harness)))
        throw new Error(`${harnessName(harness)} is not one of your agents here. Ask the studio's owner.`);
      return harness;
    };
    // Whoever sends a game back to work uses the models and the agents it runs on.
    const permitGame = (id: string) => {
      const p = production(id);
      for (const w of p?.crew ?? []) {
        permit(modelOf(p!, w));
        allowed(harnessOf(w));
      }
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
    const installed = (id: unknown) => {
      if (typeof id !== "string" || !view().harnesses.some((h) => h.id === id && h.available !== false))
        throw new Error(`${harnessName(String(id).slice(0, 80))} can't work here.`);
      return allowed(id);
    };
    const model = (id: unknown) => {
      if (typeof id !== "string" || !view().models.some((m) => m.id === id))
        throw new Error("The studio does not have that model.");
      return permit(id);
    };
    const worker = (id: unknown) => {
      const conv = view().durableConversations.find(
        (c) => c.id === id && !c.archived && (c.project ?? c.cwd) === view().cwd,
      );
      if (!conv) throw new Error("That worker left the studio.");
      return { id: conv.id, name: personOf(conv.title) };
    };
    switch (action) {
      case "direct": {
        const said = words("text", 4200);
        const may = { permit, allowed, permitGame, model, installed };
        const quick = permit(quickModel((id) => !person || mayUse(person, id)));
        const answer = await direct(
          said,
          String(args.room ?? ""),
          String(args.looking ?? ""),
          who,
          mine,
          quick,
          may,
        );
        tell(`said: “${said.slice(0, 120)}”`);
        return answer;
      }
      case "adopt":
        permit(teamModel());
        return adopt(words("folder", 120), who);
      case "say": {
        const w = worker(words("id", 40));
        const prompt = words("text", 9000);
        const uses = permit(assignment(w.id)?.model ?? teamModel());
        await interrupt(w.id);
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
        void producer.tick(view().cwd).catch(error);
        tell(`set ${title} going again`);
        return;
      }
      case "rest":
        return interrupt(worker(words("id", 40)).id);
      case "drop": {
        const { id } = worker(words("id", 40));
        const at = productions().find(({ game }) => jobOf(game, id));
        // Nobody can go on without the first version.
        if (at && jobOf(at.game, id)?.kind === "start") return stopEveryone(at.id, who);
        await producer.drop(id);
        return interrupt(id);
      }
      // Clear enough to go straight to the one it is for.
      case "wish": {
        const { id, title } = game();
        permitGame(id);
        const crew = production(id)!.crew.filter((w) => w.part === "maker" && w.craft === args.craft);
        const w = crew.find((w) => !jobOf(production(id)!, w.id)) ?? crew[0];
        const { names, stop } = await producer.tell(id, words("text", 2000), w ? [w.id] : [], who);
        await Promise.all(stop.map((r) => shell.stopRun(r).catch(() => {})));
        void producer.tick(view().cwd).catch(error);
        tell(`gave ${title} an idea`);
        return `${listed(names)} is on it.`;
      }
      case "undo": {
        const { id, title } = game();
        const what = await undo(id);
        tell(`took back the last change of ${title}`);
        return what;
      }
      case "fire": {
        const { id } = worker(words("id", 40));
        mayFire(id, { permit, allowed });
        return dismiss(id, who, String(args.why ?? "").slice(0, 600));
      }
      case "pick": {
        const id = words("id", 40),
          chosen = String(args.worker ?? "");
        mayPick(chosen, { permit, allowed });
        // "" sends all of them home.
        return choose(id, chosen, who);
      }
      case "forget":
        return forget(words("id", 40));
      case "play": {
        const show = {
          id: String(args.id ?? ""),
          folder: String(args.folder ?? ""),
          worker: String(args.worker ?? ""),
        };
        return serveGame(
          showing(show, args.what === "recording" ? "recording" : "game"),
          words("hostname", 253),
        );
      }
      case "set": {
        const key = words("key", 120),
          value = args.value ?? undefined,
          [, kind, id] = /^(room|seat|cast):([\w-]+)$/.exec(key) ?? [];
        if (kind === "room") {
          // Coworkers move people between rooms. Rooms come and go with their games.
          const now = directory.entries.find((r) => r.id === id);
          if (!now || !validRoom(value)) throw new Error("Check the room.");
          value.members.forEach(worker);
          store.set(key, { ...now, members: value.members });
        } else if (kind === "seat") {
          if (value !== undefined && !(Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 400))
            throw new Error("Check the desk.");
          store.set(key, value);
        } else if (kind === "cast" && value && typeof value === "object" && "harness" in value) {
          const look = "look" in value ? parseOutfit(value.look) : undefined;
          const uses = "model" in value && value.model ? model(value.model) : undefined;
          store.set(key, { harness: installed(value.harness), look, model: uses });
        } else throw new Error("That can't be changed from here.");
        return;
      }
      default:
        throw new Error("This studio does not know that request. Reload both windows.");
    }
  }
  // End what somebody is doing, so that they hear the next message at once.
  async function interrupt(id: string) {
    await producer.rest(id);
    const run = await currentRun(id);
    if (!run) return;
    await shell.stopRun(run);
    for (let i = 0; i < 40 && (await currentRun(id)); i++) await pause(150);
  }
  // Both start work, on what these people run on.
  type Allow = Pick<May, "permit" | "allowed">;
  function mayFire(id: string, { permit, allowed }: Allow) {
    permit(assignment(id)?.model ?? teamModel());
    allowed(casting(id, view()).harness);
  }
  function mayPick(id: string, { permit, allowed }: Allow) {
    const c = interviews()
      .flatMap(({ value }) => value.people)
      .find((c) => c.id === id);
    if (!c) return;
    permit(c.model);
    allowed(c.harness);
  }
  async function goodbye(id: string) {
    directory.assign(id);
    await shell.apiFetch(`/api/durable/conversations/${id}/archive`, {
      method: "POST",
      body: JSON.stringify({ archived: true }),
    });
    await shell.refreshDurableConversations();
  }
  async function dismiss(id: string, by: string, why = "") {
    const conv = view().durableConversations.find((c) => c.id === id);
    const name = personOf(conv?.title);
    if (leaving().some((e) => e.id === id)) throw new Error(`${name} is packing already.`);
    const at = productions().find(({ game }) => game.crew.some((w) => w.id === id));
    const w = at?.game.crew.find((w) => w.id === id);
    const { harness } = casting(id, view());
    const model = assignment(id)?.model ?? at?.game.model ?? teamModel();
    const worked = reports.has(name.toLowerCase());
    let said = `${name} is out.`;
    if (at && w?.part === "maker") await producer.part(at.id, id);
    else if (at && w) {
      // A game can't do without these two, so somebody else takes the desk at once, on another agent.
      const [next] = freshNames(1, takenNames());
      const [agent] = usual([fieldOf(w)], harness);
      const fresh = await hireAs(next, w, agent, randomOutfits(1)[0]);
      directory.assign(
        fresh,
        directory.entries.find((r) => r.id === at.id),
      );
      await producer.swap(at.id, id, { ...w, id: fresh, name: next, harness: agent });
      said += ` ${next} is the new ${w.role.toLowerCase()}.`;
    }
    await interrupt(id);
    directory.assign(id);
    const role = w?.role ?? conv?.title?.split(/ [—-] /)[1] ?? "Game maker";
    const game = at && { id: at.id, title: at.game.title };
    try {
      if (!worked) throw new Error("There is nothing to look back at.");
      await staff.exit({ id, name, role, field: w ? fieldOf(w) : "play" }, game, by, why, harness, model);
      said += ` ${name} writes down what the next one should know.`;
    } catch {
      await goodbye(id);
    }
    // What the director said counts even if nobody has anything to add.
    await shell.refreshDurableConversations();
    void producer.tick(view().cwd).catch(error);
    return said;
  }
  // The end of an interview: one of them starts, or all of them go.
  async function choose(interview: string, chosen: string, by: string) {
    const at = interviews().find((i) => i.id === interview)?.value;
    const c = await staff.decide(view().cwd, interview, chosen);
    if (!at || !c) return "Nobody got the job.";
    const p = production(at.game);
    if (!p) return `${c.name} is your new ${at.job.role.toLowerCase()}.`;
    const used = new Set(p.crew.map((w) => w.file));
    let { file } = at.job;
    for (let n = 2; used.has(file); n++) file = at.job.file.replace(/\.js$/, `-${n}.js`);
    directory.assign(
      c.id,
      directory.entries.find((r) => r.id === at.game),
    );
    await producer.join(at.game, {
      ...at.job,
      file,
      id: c.id,
      name: c.name,
      part: "maker",
      harness: c.harness,
    });
    const text = `${c.name} got the job as ${at.job.role} with a trial that was liked. Put the same quality into the game: ${at.job.does}`;
    await producer.tell(at.game, text, [c.id], by);
    void producer.tick(view().cwd).catch(error);
    return `${c.name} is your new ${at.job.role.toLowerCase()} on ${p.title}, and starts right away.`;
  }

  // What the directors and the floor manager said last, so that "it" and "her" mean something.
  const talked: { director: string; said: string; you: string }[] = [];
  let lastGame = "";
  interface May {
    permit(model: string): string;
    allowed(harness: string): string;
    permitGame(id: string): void;
    model(id: unknown): string;
    installed(id: unknown): string;
  }
  // What the window of whoever spoke does next.
  interface Answer {
    say: string;
    go?: string;
    show?: { target: Show; what: "game" | "recording" };
    talk?: { worker: string; text: string };
    tools?: string;
  }
  async function direct(
    said: string,
    room: string,
    looking: string,
    who: string,
    mine: boolean,
    quick: string,
    may: May,
  ): Promise<Answer> {
    const everybody = wings.flatMap((w) => w.seats).filter((d) => !d.id.startsWith("seat:"));
    const here = production(room) ? room : "";
    if (isStop(said)) {
      const id = here || (production(lastGame)?.status === "working" ? lastGame : "");
      if (production(id)?.status !== "working") return { say: "Nobody is working right now." };
      await stopEveryone(id, who);
      return { say: `Everybody on ${production(id)!.title} has stopped.` };
    }
    const on = goOn(said);
    if (on) {
      const paused = productions().filter(({ game }) => game.status === "paused");
      const named = on.game && paused.find(({ game }) => game.title.toLowerCase() === on.game);
      const one =
        named ||
        (on.game
          ? undefined
          : (paused.find((g) => g.id === (here || lastGame)) ??
            (paused.length === 1 ? paused[0] : undefined)));
      if (one) {
        may.permitGame(one.id);
        await producer.resume(one.id);
        void producer.tick(view().cwd).catch(error);
        return { say: `${one.game.title} goes on.` };
      }
    }
    const all = productions();
    const agents = view().harnesses.filter((h) => h.available !== false && !talksOnly(h.id));
    const usable = (check: () => unknown) => {
      try {
        check();
        return true;
      } catch {
        return false;
      }
    };
    const person = (id: string) => {
      const desk = everybody.find((d) => d.id === id);
      return desk && { name: desk.name, role: desk.role };
    };
    const situation = {
      director: who,
      standing_in: all.find((g) => g.id === room)?.game.title ?? "Main office",
      looking_at: person(looking) ?? null,
      games: [
        ...all.map(({ id, game: p }) => ({
          title: p.title,
          they_stand_here: id === room,
          status: `${progress(p)}${p.note ? `. ${p.note}` : ""}`,
          can_be_played: built(id),
          has_video: !!p.result?.recordingPath,
          ...(id === room || all.length < 3 ? { pitch: p.pitch.slice(0, 700) } : {}),
          last_playtest: p.result ? (p.result.passed ? "passed" : "found problems") : "none yet",
          wanted_but_not_done_yet: p.jobs.filter((j) => j.kind === "wish").map((j) => j.text.slice(0, 300)),
          team: p.crew.map((w) => ({
            name: w.name,
            role: w.role,
            does: w.does,
            agent: nameOf(harnessOf(w)),
            now: running.has(w.id)
              ? `working: ${doing(jobOf(p, w.id) ?? { kind: "wish", text: "talking to a director" }).slice(0, 160)}`
              : jobOf(p, w.id)
                ? "starts soon"
                : "free",
            ...(id === room ? { last_report: reports.get(w.name.toLowerCase())?.summary.slice(0, 260) } : {}),
          })),
        })),
        ...shelf().map((g) => ({ title: g.title, status: "Made before, has no team", can_be_played: true })),
      ],
      people_without_a_game: everybody
        .filter((d) => !all.some(({ game }) => game.crew.some((w) => w.id === d.id)))
        .map((d) => ({ name: d.name, role: d.role, busy: running.has(d.id) })),
      agents: agents.filter((h) => usable(() => may.allowed(h.id))).map((h) => nameOf(h.id)),
      models: view()
        .models.filter((m) => usable(() => may.permit(m.id)))
        .map((m) => m.id),
      research: research()
        .slice(0, 4)
        .map(({ asked: r }) => ({
          asked: r.question,
          by: r.name,
          ...(r.status === "done"
            ? { found: r.short, ideas: r.ideas.map((i, n) => `${n + 1}. ${i.title}: ${i.do}`.slice(0, 500)) }
            : { found: r.status === "working" ? "still looking" : "nothing" }),
        })),
      interviews: interviews().map(({ value }) => ({
        job: value.job.role,
        candidates: value.people.map((c) => ({
          name: c.name,
          agent: nameOf(c.harness),
          showed: c.state === "working" ? "still at it" : c.summary || "nothing",
        })),
      })),
      rules_of_the_studio: lessons()
        .filter(({ value }) => value.rule)
        .map(({ value }) => value.text),
      last_said: talked.slice(-5),
      said,
    };
    const orders = await consult(shell, view().cwd, quick, situation);
    // Somebody called by name is who should answer, whatever the floor manager makes of it.
    const called = /^(?:(?:hey|hi|yo|ok|okay|so)[\s,]+)?(\p{L}+)\b/iu.exec(said)?.[1].toLowerCase();
    const addressed = everybody.find((d) => d.name.toLowerCase() === called);
    if (!orders.actions.length && addressed)
      orders.actions.push({ do: "talk", worker: addressed.name, text: said });
    const facts: string[] = [];
    let failed = false;
    const answer: Answer = { say: "" };
    const find = (name: string) => {
      const wanted = closest(productions(), name, ({ game }) => game.title)?.id;
      if (wanted || name) return wanted ?? "";
      return here || (production(lastGame) ? lastGame : "") || (all.length === 1 ? all[0].id : "");
    };
    // A game without a team gets one when something is wanted of it.
    const need = async (name: string) => {
      const id = find(name);
      if (id) return id;
      const old = closest(shelf(), name, (g) => g.title);
      if (!old) throw new Error(name ? `There is no game called ${name}.` : "Which game do you mean?");
      may.permit(teamModel());
      return adopt(old.folder, who);
    };
    const somebody = (name: string) => {
      // "The artist" is the one of this room.
      const near = everybody.filter((d) => production(here)?.crew.some((w) => w.id === d.id));
      const found = [near, everybody]
        .flatMap((all) => [closest(all, name, (d) => d.name), closest(all, name, (d) => d.role)])
        .find((d) => d);
      if (!found) throw new Error(`Nobody here is called ${name}.`);
      return found;
    };
    const agentFor = (name?: string) => {
      if (!name) return;
      const found = closest(agents, name, (h) => nameOf(h.id));
      if (!found) throw new Error(`There is no agent called ${name} here.`);
      return may.installed(found.id);
    };
    const hear = async (id: string, text: string, ids: string[], big = false) => {
      const { names, waits, stop } = await producer.tell(id, text, ids, who, big);
      await Promise.all(stop.map((r) => shell.stopRun(r).catch(() => {})));
      const they = listed(names);
      facts.push(
        waits
          ? `${they} will do that as soon as there is a first version.`
          : `${they} ${names.length > 1 ? "are" : "is"} on it.`,
      );
      void producer.tick(view().cwd).catch(error);
    };
    // Somebody with nothing to do, from this game first. The studio hires when everybody is busy.
    const asked = new Set<string>();
    const scout = async (names: string[]) => {
      const idle = (d: Desk) =>
        !asked.has(d.id) &&
        !running.has(d.id) &&
        !talksOnly(d.harness) &&
        !interviews().some(({ value }) => value.people.some((c) => c.id === d.id)) &&
        !productions().some(({ game }) => jobOf(game, d.id)) &&
        !research().some((r) => r.asked.status === "working" && r.asked.who === d.id);
      const team = production(here)?.crew ?? [];
      const placed = (d: Desk) => productions().some(({ game }) => game.crew.some((w) => w.id === d.id));
      const found =
        names.map(somebody).find(idle) ??
        everybody.find((d) => idle(d) && team.some((w) => w.id === d.id && w.part === "maker")) ??
        everybody.find((d) => idle(d) && !placed(d));
      if (found) return found;
      const job: Role = { role: "Researcher", does: "Finds things out", craft: "words", file: "notes.js" };
      const [name] = freshNames(1, takenNames());
      const [harness] = usual([job.craft]);
      const id = await hireAs(name, job, harness, randomOutfits(1)[0]);
      await shell.refreshDurableConversations();
      return { id, name, role: job.role, harness };
    };
    for (const a of orders.actions) {
      try {
        switch (a.do) {
          case "new_game": {
            may.permit(teamModel());
            if (settings.stuck()) throw new Error(settings.stuck());
            const roles = a.team.map((t) => ({ ...t, harness: agentFor(t.agent) }));
            const pitch = `${a.pitch}\n\nIn the director's own words: ${said.replace(/^New game idea: /, "")}`;
            const { id, crew } = await produce({ title: a.title, pitch, roles }, who);
            const [first, ...rest] = crew;
            const team = rest
              .filter((w) => w.part === "maker")
              .map((w) => `${w.name}, the ${w.role.toLowerCase()}`);
            facts.push(
              `${a.title} is on. ${first.name} makes a rough first version` +
                (team.length ? `, then everybody builds at once: ${listed(team)}.` : "."),
            );
            lastGame = answer.go = id;
            break;
          }
          case "change": {
            const id = await need(a.game);
            may.permitGame(id);
            const crew = production(id)!.crew;
            const ids = a.who.flatMap(
              (n) => closest(crew, n, (w) => w.name) ?? closest(crew, n, (w) => w.role) ?? [],
            );
            await hear(
              id,
              a.text,
              ids.map((w) => w.id),
              a.big,
            );
            lastGame = id;
            if (!here) answer.go = id;
            break;
          }
          case "talk": {
            const w = somebody(a.worker);
            // Somebody busy answers too, and goes on with the work after it.
            answer.talk = { worker: w.id, text: a.text };
            facts.push(`Here is ${w.name}.`);
            break;
          }
          case "hire": {
            may.permit(teamModel());
            const id = a.game || here ? await need(a.game) : "";
            const [name] = freshNames(1, takenNames());
            const harness = agentFor(a.agent) ?? usual([a.craft])[0];
            const { role, does, craft } = a;
            const used = new Set(production(id)?.crew.map((w) => w.file));
            let file = a.file;
            for (let n = 2; used.has(file); n++) file = a.file.replace(/\.js$/, `-${n}.js`);
            const worker = await hireAs(name, a, harness, randomOutfits(1)[0]);
            if (id) {
              directory.assign(
                worker,
                directory.entries.find((r) => r.id === id),
              );
              await producer.join(id, { id: worker, name, part: "maker", role, does, craft, file, harness });
            }
            await shell.refreshDurableConversations();
            facts.push(`${name} is your new ${role.toLowerCase()}.`);
            if (id)
              await hear(id, `${name} joined as ${role}. Add what they make to the game: ${does}`, [worker]);
            break;
          }
          case "interview": {
            const id = a.game || here ? await need(a.game) : "";
            const wanted = a.candidates.length ? a.candidates : [{}, {}, {}];
            // Different agents, so that there is something to choose between.
            const spread: string[] = [];
            const people = [];
            for (const [i, c] of wanted.entries()) {
              const named = agentFor(c.agent);
              const harness = named ?? usual([a.craft, a.craft, a.craft, a.craft])[i];
              const rest = agents.filter((h) => !ownAccount(h.id) && !spread.includes(h.id));
              const use = !named && !c.model && spread.includes(harness) && rest[0] ? rest[0].id : harness;
              spread.push(use);
              const model = may.permit(
                c.model ? may.model(closest(view().models, c.model, (m) => m.id)?.id) : teamModel(),
              );
              people.push({ harness: may.installed(use), model });
            }
            const names = freshNames(people.length, takenNames()),
              looks = randomOutfits(people.length);
            const all = [];
            for (const [i, c] of people.entries()) {
              const worker = await hireAs(names[i], a, c.harness, looks[i]);
              cast(worker, { model: c.model });
              all.push({ ...c, id: worker, name: names[i] });
            }
            await shell.refreshDurableConversations();
            const { role, does, craft, file } = a;
            await staff.invite({ role, does, craft, file }, id, production(id)?.pitch ?? "", who, all);
            facts.push(`${listed(names)} do a trial right now. I tell you when you can look at it.`);
            break;
          }
          case "pick": {
            const all = interviews().flatMap(({ id, value }) => value.people.map((c) => ({ id, c })));
            const found = closest(all, a.worker, ({ c }) => c.name);
            if (!found) throw new Error(`${a.worker} is not here for an interview.`);
            mayPick(found.c.id, may);
            facts.push(await choose(found.id, found.c.id, who));
            break;
          }
          case "fire": {
            const w = somebody(a.worker);
            mayFire(w.id, may);
            facts.push(await dismiss(w.id, who, a.why));
            break;
          }
          case "remember": {
            const fields: (Field | "all")[] = ["lead", "qa", "art", "sound", "levels", "play", "words"];
            const field = fields.find((f) => f === a.field) ?? "all";
            learn({ text: a.text, field, game: a.game ? find(a.game) : "", from: who, rule: true });
            facts.push("I wrote that down. Everybody it is for reads it before they start.");
            break;
          }
          case "switch": {
            const harness = agentFor(a.agent);
            const model = a.model ? may.model(closest(view().models, a.model, (m) => m.id)?.id) : undefined;
            const everyone = !a.who.length || a.who.some((n) => /^(every|all)/i.test(n));
            const crew = production(here)?.crew;
            const people = everyone
              ? crew
                ? everybody.filter((d) => crew.some((w) => w.id === d.id))
                : everybody
              : a.who.map(somebody);
            for (const d of people) {
              const now = assignment(d.id);
              cast(d.id, { harness: harness ?? now?.harness ?? d.harness, model: model ?? now?.model });
            }
            if (everyone && model && !crew && mine) store.set("model", model);
            const to = [harness && nameOf(harness), model && nameOfModel(model)]
              .filter(Boolean)
              .join(" with ");
            const busy = people.some((d) => running.has(d.id));
            facts.push(
              `${everyone ? "Everybody works" : listed(people.map((d) => d.name)) + (people.length > 1 ? " work" : " works")} on ${to} from ${busy ? "the next task" : "now"} on.`,
            );
            break;
          }
          case "research": {
            const id = a.game ? find(a.game) : here;
            const w = await scout(a.who);
            asked.add(w.id);
            const model = may.permit(assignment(w.id)?.model ?? teamModel());
            await producer.research(view().cwd, a.question, who, w, may.installed(w.harness), model, id);
            facts.push(`${w.name} looks into it and tells you.`);
            break;
          }
          case "undo": {
            const id = find(a.game);
            if (!id) throw new Error("Which game do you mean?");
            facts.push(await undo(id));
            break;
          }
          case "tools":
            if (!mine) throw new Error("Only the studio's owner can bring in new tools.");
            answer.tools = a.search;
            facts.push("I opened the tools page. You decide there what comes in.");
            break;
          case "play":
          case "watch": {
            const id = find(a.game);
            const old = id ? undefined : closest(shelf(), a.game, (g) => g.title);
            const what = a.do === "play" ? "game" : "recording";
            const target = { id, folder: old?.folder };
            showing(target, what);
            answer.show = { target, what };
            facts.push(what === "game" ? "Here it comes." : "Here is the last playtest.");
            if (id) lastGame = id;
            break;
          }
          case "go":
            answer.go = /main|office|lobby/i.test(a.game) ? "main" : await need(a.game);
            facts.push("This way.");
            break;
          case "stop": {
            const id = find(a.game);
            if (!id) throw new Error("Which game do you mean?");
            await stopEveryone(id, who);
            facts.push(`Everybody on ${production(id)!.title} has stopped.`);
            break;
          }
          case "continue": {
            const id = await need(a.game);
            may.permitGame(id);
            if (production(id)?.status !== "paused")
              throw new Error(`${production(id)!.title} is not waiting for anything.`);
            await producer.resume(id);
            facts.push(`${production(id)!.title} goes on.`);
            break;
          }
          case "rename": {
            const id = await need(a.game);
            await producer.rename(id, a.title);
            const r = directory.entries.find((r) => r.id === id);
            if (r) directory.put({ ...r, name: a.title });
            facts.push(`It is called ${a.title} now.`);
          }
        }
      } catch (e) {
        failed = true;
        facts.push(e instanceof Error ? e.message : String(e));
      }
    }
    // It tends to promise what has not happened, so beside an order its own words count only for the making of games.
    const own = !failed && orders.actions.every((a) => a.do === "new_game" || a.do === "change");
    answer.say =
      [...new Set([own && orders.say, ...facts])].filter(Boolean).join(" ") ||
      "I did not catch that. Say it again?";
    talked.push({ director: who, said, you: answer.say });
    if (talked.length > 8) talked.shift();
    return answer;
  }
  const nameOf = (harness: string) =>
    view().harnesses.find((h) => h.id === harness)?.name || harnessName(harness);
  const nameOfModel = (id: string) =>
    (view().models.find((m) => m.id === id)?.name || id).replace(/^[^/]+\//, "");
  // Grouped by provider, so it is plain whose account a choice uses.
  function modelSelect(chosen: string) {
    const select = el("select");
    for (const [provider, models] of Map.groupBy(view().models, (m) => providerOf(m.id))) {
      const group = el("optgroup");
      group.label = provider;
      for (const m of models) group.append(new Option(nameOfModel(m.id), m.id));
      select.append(group);
    }
    select.value = chosen;
    return select;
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
    reports = next;
    sync();
    void loadShots(cwd).catch(() => {});
    // Games that lie in the studio's folder, also those no team here has made.
    const { output } = await run(shell, cwd, "ls -d games/*/index.html 2>/dev/null");
    const found = output.split("\n").flatMap((line) => {
      const folder = /^(games\/([\w-]+))\/index\.html$/.exec(line.trim());
      const title = folder?.[2].replace(/-+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
      return folder && title ? [{ folder: folder[1], title }] : [];
    });
    if (store.ready && cwd === store.cwd) store.set("shelf", found);
  }
  async function inspect(id: string) {
    const wing = wings.find((w) => w.seats.some((d) => d.id === id));
    if (wing && wing.id !== directory.active) await enterRoom(wing.plan);
    voice.hush();
    const n = ++selection;
    selecting = true;
    scene?.syncInput();
    try {
      if (view().activeDurableId !== id) await shell.selectDurableConversation(id);
      if (signal.aborted || n !== selection) return;
      if (view().activeDurableId !== id) throw new Error("Desk unavailable.");
      inspected = id;
      drawerKey = "";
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
  // A coworker's page is not told when a run ends.
  async function finished(id: string) {
    await pause(1500);
    while (!signal.aborted && (await currentRun(id))) await pause(700);
    await shell.selectDurableConversation(id);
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
    if (party.owner) await interrupt(id);
    if (!state.harnesses.some((h) => h.id === desk.harness && h.available !== false))
      throw new Error(
        party.owner || !ownAccount(desk.harness)
          ? `${harnessName(desk.harness)} can't work here. Press Change at the desk, or see Settings, Workers.`
          : `${harnessName(desk.harness)} is not one of your agents here. Ask the studio's owner.`,
      );
    const plan = directory.current();
    const intro = `[Studio: ${plan?.name || "Main office"} · Desk: ${desk.name} · Role: ${desk.role} · Director: ${party.name}]${temper(desk.harness)}`;
    if (!party.owner) {
      // Roam drops the worker's model from a member's message, so the owner's window sends it.
      await party.ask("say", { id, text: `${intro}\n${text}` });
      return { done: finished(id) };
    }
    await freePage();
    const started = runStarted();
    const sent = shell.sendPrompt(`${intro}\n${text}`, {
      harness: desk.harness,
      cwd: state.cwd,
      durableConversationId: id,
      model: (assignment(id)?.model ?? teamModel()) || undefined,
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
      // Only this one stops. The others go on, and so does this one after the explanation.
      if (party.owner) await interrupt(id);
      else await party.ask("rest", { id });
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
      if (reply?.role === "assistant" && reply.content.trim()) speak(id, reply.content);
    } finally {
      intervening.delete(id);
    }
  }
  // Who somebody is and runs on: harness, model and clothes.
  function change(id: string, name: string) {
    dialog(`Change ${name}`, "Who they are");
    const picker = castPicker(id, view());
    const own = assignment(id)?.model ?? "";
    const model = modelSelect(own);
    model.prepend(new Option(`Same as the team (${nameOfModel(teamModel())})`, "", true, !own));
    const row = el("div", "b2-row");
    row.append(
      button(
        "Save",
        () => {
          const { harness, look } = picker.value();
          cast(id, { harness, look, model: model.value || undefined });
          modal.close();
          notify(running.has(id) ? `${name} changes with the next task.` : `${name} has changed.`);
        },
        "primary",
      ),
    );
    modal.append(picker.element, field("Thinks with", model), row);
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
    const report = reports.get(desk.name.toLowerCase());
    const job = productions()
      .flatMap(({ game }) => game.crew)
      .find((w) => w.id === id);
    const thinks = assignment(id)?.model ?? teamModel();
    const key = JSON.stringify([
      id,
      desk.name,
      desk.role,
      desk.look,
      desk.harness,
      thinks,
      report,
      !!desk.shot,
    ]);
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
      const about = el("div", "b2-about");
      if (job) about.append(el("p", "", job.does));
      if (desk.shot) about.append(poster(desk.shot, desk.name));
      if (report) about.append(el("p", "", report.summary));
      if (report?.question) about.append(el("div", "b2-warning", report.question));
      if (report?.recordingPath)
        about.append(button("Watch their last video", () => openGame({ worker: id }, "recording")));
      const row = el("div", "b2-row b2-tabs");
      if (party.mayAct) {
        const stop = button(
          "Stop",
          async () => {
            await party.ask("drop", { id });
            await watchRuns();
          },
          "stop",
        );
        row.append(
          button("Bonk", () => bonk(id)),
          stop,
          button("Change", () => change(id, desk.name)),
          button("Send away", () => reassign(desk)),
          ...(party.owner ? [button("Full chat", fullChat)] : []),
        );
        row.append(
          button("Fire", () => {
            dialog(`Fire ${desk.name}?`, desk.role);
            const why = el("textarea");
            why.rows = 2;
            why.maxLength = 600;
            why.placeholder = "Why? The next one reads this. You can leave it empty.";
            why.ariaLabel = "Why";
            modal.append(
              el(
                "p",
                "",
                `Their work stays in the game. ${desk.name} writes down what the next one should know.${job && job.part !== "maker" ? " Somebody new takes over at once." : ""}`,
              ),
              why,
              button(
                "Fire them",
                async () => {
                  const said = String(await party.ask("fire", { id, why: why.value.trim() }));
                  modal.close();
                  closeDesk();
                  announce(said);
                },
                "primary",
              ),
            );
          }),
        );
      }
      drawer.replaceChildren(header, meta, about, el("div", "b2-history"), row);
    }
    if (drawer.querySelector(".b2-warning:focus-within")) return;
    const body = drawer.querySelector<HTMLElement>(".b2-history")!;
    const scroll = body.scrollTop,
      follow = fresh || scroll + body.clientHeight >= body.scrollHeight - 25;
    drawer.querySelector(".b2-meta")!.textContent = [
      desk.status,
      nameOf(desk.harness),
      nameOfModel(thinks),
    ].join("   /   ");
    const stop = drawer.querySelector<HTMLButtonElement>(".stop");
    if (stop) stop.disabled = !running.has(id);
    body.replaceChildren();
    for (const request of state.pendingRequests.filter((r) => r.runId === running.get(id))) {
      const block = el("div", "b2-warning");
      block.append(el("p", "", request.prompt || request.title || "May I go on?"));
      if (request.kind === "approval")
        for (const [choice, title] of [
          ["once", "Yes"],
          ["session", "Yes, and don't ask again"],
          ["deny", "No"],
        ] as const)
          block.append(button(title, () => shell.respondApproval(request.id, choice)));
      else if (request.kind === "form" || request.kind === "elicitation")
        block.append(button("Skip this", () => shell.respondForm(request.id, {})));
      else {
        for (const option of request.options ?? [])
          block.append(button(option.label, () => shell.respondClarify(request.id, option.id)));
        if (!request.options?.length || request.allowCustom) {
          const answer = el("textarea");
          answer.placeholder = "Your answer";
          answer.value = drafts.get(request.id) || "";
          answer.oninput = () => drafts.set(request.id, answer.value);
          block.append(
            answer,
            button("Answer", async () => {
              await shell.respondClarify(request.id, answer.value);
              drafts.delete(request.id);
            }),
          );
        }
      }
      body.append(block);
    }
    for (const m of state.messages.slice(-18)) {
      const parts = m.parts?.flatMap((part) => (part.kind === "text" ? [part.text.trim()] : [])).join("\n\n");
      const said = plainly(m.role, m.error || parts || m.content);
      const done = deeds(m.toolCalls ?? []);
      if (!said && !done) continue;
      const section = el("section");
      section.append(el("b", "b2-code", m.role === "user" ? party.name : desk.name));
      if (said) section.append(el("p", "", said));
      if (done) section.append(el("small", "", done));
      if (/No models available|No API key/.test(said))
        section.append(
          el("div", "b2-warning", "No AI account was ready. Connect one under Settings, AI accounts."),
        );
      body.append(section);
    }
    if (!body.childElementCount)
      body.append(
        el("p", "b2-empty", running.has(id) ? "Busy with the game." : "Hold V and say what you want."),
      );
    body.scrollTop = follow ? body.scrollHeight : scroll;
  }
  function newGame() {
    dialog("What do we make?", "New game");
    modal.append(
      el(
        "p",
        "",
        "Say it like you would to a friend. The floor manager gives it a name and hires the right people.",
      ),
      ...ask("A game where pigs fight zombies on roller skates…", "Make it", (text) =>
        order(`New game idea: ${text}`),
      ),
    );
    if (party.owner) modal.append(thinksWith());
    modal.querySelector("textarea")?.focus();
  }
  // The one choice about models that matters to a director: what the teams think with.
  function thinksWith() {
    const model = modelSelect(teamModel());
    model.onchange = () => store.set("model", model.value);
    return field("New teams think with", model);
  }
  // Who comes, who shows what they can do, and what the studio has learned about good work.
  function hire() {
    const here = directory.current();
    dialog("Staff", here ? here.name : "Main office");
    const body = el("div", "b2-staff");
    for (const { id, value } of interviews()) {
      body.append(el("span", "b2-code", `Here for ${value.job.role}`));
      const cards = el("div", "b2-games");
      for (const c of value.people) {
        const box = el("section", "b2-game"),
          row = el("div", "b2-row");
        const say = { working: "Working on the trial…", failed: "Had nothing to show.", done: c.summary }[
          c.state
        ];
        box.append(
          poster(picture(c.shot), c.name),
          el("strong", "", c.name),
          el("small", "", `${nameOf(c.harness)}${ownAccount(c.harness) ? "" : `, ${nameOfModel(c.model)}`}`),
          el("p", "", say),
        );
        if (c.state === "done") row.append(button("Try it", () => openGame({ folder: c.folder }, "game")));
        if (c.state === "done" && party.mayAct)
          row.append(
            button(
              "Hire",
              async () => {
                const said = String(await party.ask("pick", { id, worker: c.id }));
                modal.close();
                announce(said);
              },
              "primary",
            ),
          );
        box.append(row);
        cards.append(box);
      }
      body.append(cards);
      if (party.mayAct)
        body.append(
          button("None of them", async () => {
            await party.ask("pick", { id, worker: "" });
            hire();
          }),
        );
    }
    const agents = harnessSelect(
      view().harnesses.filter((h) => h.available !== false && !talksOnly(h.id)),
      "",
    );
    agents.prepend(new Option("Whoever does this best", "", true, true));
    const where = here ? "" : " without a game";
    const [text, row] = ask("Somebody who makes huge boss fights…", "Hire", (text) => {
      const on = agents.value ? ` Put them on the agent "${nameOf(agents.value)}".` : "";
      return order(`Hire one new person${where}: ${text}.${on}`);
    });
    const box = text as HTMLTextAreaElement;
    const trial = button("Interview three", () => {
      if (!box.value.trim()) return box.focus();
      modal.close();
      void order(`Interview three people for this job${where}: ${box.value.trim()}`).catch(error);
    });
    trial.title =
      "Three people do a small piece of the real work at the same time. You play it and pick one.";
    row.insertBefore(trial, row.lastChild);
    if (party.mayAct) body.append(text, row, field("Runs on", agents));
    const rules = lessons();
    if (rules.length) {
      const list = el("details", "b2-list");
      list.open = true;
      list.append(el("summary", "", "What everybody is told before they start"));
      for (const { id, value: l } of rules) {
        const line = el("div", "b2-row"),
          info = el("span");
        const whom = l.game
          ? (production(l.game)?.title ?? "an old game")
          : l.field === "all"
            ? "everybody"
            : crafts[l.field];
        info.append(
          el("strong", "", l.text),
          el("small", "", `${l.rule ? "Rule by" : "Learned by"} ${l.from}, for ${whom}`),
        );
        line.append(info);
        if (party.mayAct)
          line.append(
            button("Forget", async () => {
              await party.ask("forget", { id });
              hire();
            }),
          );
        list.append(line);
      }
      body.append(list);
    }
    const record = marks();
    if (record.length) {
      const list = el("details", "b2-list");
      list.append(
        el("summary", "", "Whose work was right the first time"),
        el(
          "p",
          "",
          "Counted by the studio. New teams are made of those who do best, once there is enough to go by.",
        ),
      );
      for (const r of record.sort((a, b) => b.mark.jobs - a.mark.jobs)) {
        const { jobs, broke, bugs, undone, failed } = r.mark;
        const wrong = [
          broke && `${broke} broke the playtest`,
          bugs && `${bugs} ${bugs === 1 ? "bug" : "bugs"} found`,
          undone && `${undone} taken back`,
          failed && `${failed} never done`,
        ].filter(Boolean);
        const line = el("div", "b2-row"),
          info = el("span");
        info.append(
          el("strong", "", `${nameOf(r.harness)}${r.model ? `, ${nameOfModel(r.model)}` : ""}`),
          el(
            "small",
            "",
            `${crafts[r.field]}: ${jobs} done${wrong.length ? `, ${listed(wrong as string[])}` : ", nothing wrong"}`,
          ),
        );
        line.append(info);
        list.append(line);
      }
      body.append(list);
    }
    modal.append(body);
    if (!interviews().length) box.focus();
  }
  const crafts: Record<Field | "all", string> = {
    all: "everybody",
    lead: "lead engineers",
    qa: "testers",
    art: "artists",
    sound: "sound people",
    levels: "level makers",
    play: "gameplay people",
    words: "writers",
  };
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
        ? "Hands free again."
        : gear === "bat"
          ? "Foam bat ready. Click a worker."
          : "Dart gun ready. Click a worker.",
    );
  }
  const armory = control("hr", "Armory", "", () => {
    dialog("HR equipment", "B2   /   For emergencies");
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
      el("p", "", "Click a worker to hit them. It stops what they are doing and makes them explain."),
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
  const recruit = control("hire", "Staff", "H", () => hire());
  const greenlight = control("game", "New game", "N", newGame);
  greenlight.className = "primary";
  const wall = control("games", "Games", "P", games);
  const found = control("ideas", "Ideas", "R", ideas);
  actions.append(walk, home, wall, found, recruit, greenlight);
  dock.append(batButton, gunButton);
  const hint = el("div", "b2-hint");
  container.append(hint);
  function interact(t: Target, armed: boolean) {
    const plan = directory.current();
    if (t.kind === "meeting") plan && production(plan.id) ? gamePanel(plan.id) : games();
    else if (t.kind === "armory") armory.click();
    else if (armed) void bonk(t.id).catch(error);
    else if (t.kind === "portal") {
      // The wall screen of a game room starts its game.
      if (!production(t.id)) games();
      else if (t.id !== plan?.id) void enterRoom(directory.entries.find((r) => r.id === t.id));
      else if (built(t.id)) void openGame({ id: t.id }, "game").catch(error);
      else gamePanel(t.id);
    } else if (t.id.startsWith("seat:")) hire();
    else void inspect(t.id).catch(error);
  }
  const shortcuts: Record<string, HTMLButtonElement> = {
    KeyH: recruit,
    KeyN: greenlight,
    KeyP: wall,
    KeyR: found,
  };
  // Intercept Escape before native <dialog> closes and leaks the key to scene.ts.
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.code !== "Escape" || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (voice.state === "listening") voice.stop();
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
  const typing = (e: KeyboardEvent) =>
    e.target instanceof HTMLElement && !!e.target.closest("input,textarea,select,[contenteditable=true]");
  // Hold V to talk, or tap it and stop when you are done. Works at a desk and in a dialog too.
  let pressed = 0;
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.code !== "KeyV" || e.metaKey || e.ctrlKey || e.altKey || typing(e) || !party.mayAct) return;
      e.preventDefault();
      if (e.repeat) return;
      pressed = performance.now();
      void talk(() => pressed > 0).catch(error);
    },
    { signal },
  );
  window.addEventListener(
    "keyup",
    (e) => {
      if (e.code !== "KeyV" || !pressed) return;
      const long = performance.now() - pressed > 400;
      pressed = 0;
      if (long) voice.stop();
    },
    { signal },
  );
  window.addEventListener("blur", () => (pressed = 0), { signal });
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || modal.open) return;
      if (typing(e)) return;
      if (e.code === "Enter" && e.target instanceof HTMLButtonElement === false && party.mayAct) {
        e.preventDefault();
        say.focus();
        return;
      }
      if (!drawer.hidden || selecting) return;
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
    hover(text, id) {
      target.textContent = text;
      looking = id;
      showListener();
    },
    paused: () => modal.open || !drawer.hidden || selecting || document.activeElement === say,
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
      if (t) notify(`${t.name} arrived in ${t.destination}.`);
      queueMicrotask(sync);
    },
    locked: (on) => {
      walk.ariaPressed = String(on);
      hint.textContent = on
        ? "Hold V  Talk   ·   Enter  Type   ·   WASD  Walk   ·   E  Look at a desk   ·   Esc  Free the mouse"
        : "Hold V  Talk   ·   Enter  Type   ·   Click the floor to look around";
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
    voice.hush();
    voice.close();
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
