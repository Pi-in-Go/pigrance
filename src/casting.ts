import type { ShellState } from "@pig-roam/app/v1/web";
import { coats, isCoat, isStyle, portrait, type Coat, type Look, type Style } from "./characters";
import { store } from "./store";

// Every harness is one kind of pig, so a glance at a desk says what runs there. The nature goes into
// the worker's messages.
interface Breed {
  coat: Coat;
  style: Style;
  nature: string;
}
// Who can work here, as the owner's window last found them (studio-harnesses). A coworker's window gets the same list.
export interface Member {
  id: string;
  // PiG Roam names the PiG harnesses itself.
  name?: string;
  // A PiG harness, a piglet, or another vendor's agent that runs on an account of its own.
  kind: "pig" | "piglet" | "agent";
  // Added by hand, so it can be removed again.
  added?: boolean;
  // Answers the way PiG Roam asks, and has file and shell tools.
  runs: boolean;
  builds: boolean;
  why?: string;
  model?: string;
  look?: Partial<Breed>;
}
export function crew(): Member[] {
  const list = store.get("crew");
  // Only the owner's window writes it, from the command's own answer.
  return Array.isArray(list) ? list : [];
}
const member = (harness: string) => crew().find((m) => m.id === harness);
export const talksOnly = (harness: string) => member(harness)?.builds === false;
export const unfit = (harness: string) => member(harness)?.runs === false;
export const ownAccount = (harness: string) => member(harness)?.kind === "agent";
export const harnessName = (harness: string) => member(harness)?.name ?? harness;
export function breed(harness: string): Breed {
  const known = member(harness),
    look = known?.look;
  let hash = 2166136261;
  for (const ch of harness) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
  const colors = Object.keys(coats).filter(isCoat);
  return {
    coat: isCoat(look?.coat) ? look.coat : colors[(hash >>> 4) % colors.length],
    style: isStyle(look?.style) ? look.style : known?.kind === "agent" ? "Antenna" : "Beanie",
    nature: typeof look?.nature === "string" ? look.nature : "",
  };
}
const kinds = { pig: "PiG", piglet: "Piglets", agent: "Other agents, on their own accounts" };
// Grouped, so it is plain which ones do not use the model picked beside them.
export function harnessSelect(offered: ShellState["harnesses"], value: string) {
  const select = document.createElement("select");
  for (const [kind, some] of Map.groupBy(offered, (h) => member(h.id)?.kind ?? "pig")) {
    const group = document.createElement("optgroup");
    group.label = kinds[kind];
    for (const h of some) group.append(new Option(h.name || h.id, h.id));
    select.append(group);
  }
  select.value = value;
  return select;
}

const palette = {
  Teal: "#206055",
  Navy: "#2b3e50",
  Charcoal: "#383d3b",
  Espresso: "#5a3d31",
  Burgundy: "#6b2d3c",
  Olive: "#4a593d",
  Ochre: "#99723a",
  Plum: "#4c3b5c",
};
// What tells two workers on one harness apart.
export interface Outfit {
  suit: string;
  glasses: boolean;
}
export function parseOutfit(value: unknown): Outfit | undefined {
  if (
    value &&
    typeof value === "object" &&
    "suit" in value &&
    typeof value.suit === "string" &&
    /^#[0-9a-f]{6}$/i.test(value.suit) &&
    "glasses" in value &&
    typeof value.glasses === "boolean"
  )
    return { suit: value.suit, glasses: value.glasses };
}
export function dress(harness: string, outfit: Outfit): Look {
  const { coat, style } = breed(harness);
  return { coat, style, ...outfit };
}
export const plain: Outfit = { suit: palette.Teal, glasses: false };
// Outfits for people hired together never share a suit.
export function randomOutfits(count: number): Outfit[] {
  const suits: string[] = [];
  while (suits.length < count) suits.push(...Object.values(palette).sort(() => Math.random() - 0.5));
  return Array.from({ length: count }, (_, i) => ({ suit: suits[i], glasses: Math.random() < 0.3 }));
}
// People wear a bowler hat, in any coat they like.
export function randomPerson(): Look {
  const colors = Object.keys(coats).filter(isCoat);
  const coat = colors[Math.floor(Math.random() * colors.length)];
  return { coat, style: "Bowler", ...randomOutfits(1)[0] };
}
export function parsePerson(value: unknown): Look | undefined {
  const outfit = parseOutfit(value);
  if (outfit && value && typeof value === "object" && "coat" in value && isCoat(value.coat))
    return { coat: value.coat, style: "Bowler", ...outfit };
}
export function assignment(id: string): { harness: string; outfit?: Outfit; model?: string } | undefined {
  const record = store.get("cast:" + id);
  if (
    record &&
    typeof record === "object" &&
    "harness" in record &&
    typeof record.harness === "string" &&
    record.harness
  )
    return {
      harness: record.harness,
      outfit: "look" in record ? parseOutfit(record.look) : undefined,
      model: "model" in record && typeof record.model === "string" ? record.model : undefined,
    };
}
// Who somebody is. What is not given stays as it was.
export function cast(id: string, next: { harness?: string; look?: Outfit; model?: string }) {
  const now = assignment(id);
  store.set("cast:" + id, { harness: now?.harness, look: now?.outfit, model: now?.model, ...next });
}
export function preferred(state: ShellState) {
  const installed = state.harnesses.filter((h) => h.available !== false);
  return (
    installed.find((h) => h.id === state.activeHarness)?.id ||
    installed.find((h) => h.id === "pig-lumon")?.id ||
    installed[0]?.id ||
    state.activeHarness ||
    "pig-lumon"
  );
}
export function casting(id: string, state: ShellState) {
  const record = assignment(id);
  const last =
    state.activeDurableId === id
      ? state.messages.findLast((m) => m.role === "assistant" && m.harness)?.harness
      : undefined;
  const harness =
    record?.harness || last || state.sessions.find((s) => s.id === id)?.harness || preferred(state);
  return { harness, look: dress(harness, record?.outfit ?? plain) };
}

export function castPicker(id: string | null, state: ShellState, initial?: string, start?: Outfit) {
  let harness = id ? casting(id, state).harness : initial || preferred(state);
  let outfit = (id ? assignment(id)?.outfit : start) ?? plain;
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => {
    const node = document.createElement(tag);
    node.className = cls;
    node.textContent = text;
    return node;
  };
  const element = make("div", "cast-picker");
  const heads = make("div", "cast-heads"),
    nature = make("small"),
    suits = make("div", "cast-suits");
  function choice(name: string, pick: () => void) {
    const btn = make("button");
    btn.type = "button";
    btn.title = btn.ariaLabel = name;
    btn.onclick = () => {
      pick();
      render();
    };
    return btn;
  }
  // The pig is the harness: choosing one chooses what runs at the desk.
  const known = state.harnesses.map((h) => ({ id: h.id, name: h.name || h.id, on: h.available !== false }));
  if (!known.some((h) => h.id === harness)) known.push({ id: harness, name: harness, on: false });
  const cards = known.map((h) => {
    const btn = choice(harnessName(h.id), () => (harness = h.id));
    btn.disabled = !h.on;
    btn.append(make("span", "", h.on ? h.name : `${h.name} · not installed`));
    heads.append(btn);
    return { btn, id: h.id };
  });
  const swatches = Object.entries(palette).map(([name, suit]) => {
    const btn = choice(name, () => (outfit = { ...outfit, suit }));
    btn.style.backgroundColor = suit;
    suits.append(btn);
    return { btn, suit };
  });
  const label = make("label", "cast-check"),
    glasses = make("input");
  glasses.type = "checkbox";
  glasses.onchange = () => {
    outfit = { ...outfit, glasses: glasses.checked };
    render();
  };
  label.append(glasses, "Eyeglasses");
  element.append(
    make("span", "b2-code", "Agent"),
    heads,
    nature,
    make("span", "b2-code", "Suit"),
    suits,
    label,
  );
  function render() {
    glasses.checked = outfit.glasses;
    const { nature: about } = breed(harness);
    nature.textContent =
      harnessName(harness) +
      (about ? `  ·  ${about}` : "") +
      (ownAccount(harness) ? "  ·  works on its own account, with its own model" : "") +
      (talksOnly(harness) ? "  ·  can only talk: it has no file or shell tools here" : "");
    for (const { btn, id } of cards) {
      btn.querySelector("canvas")?.remove();
      btn.prepend(portrait(dress(id, outfit), 80));
      btn.ariaPressed = String(id === harness);
    }
    for (const { btn, suit } of swatches) btn.ariaPressed = String(suit === outfit.suit);
  }
  render();
  return {
    element,
    value: () => ({ harness, look: outfit }),
    save: (deskId: string) => cast(deskId, { harness, look: outfit }),
  };
}

export const CAST_CSS = `
.cast-picker {display:grid;gap:8px;min-width:0}
.cast-heads,.cast-suits {display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
.cast-heads button {display:grid;justify-items:center;gap:4px;padding:7px 0;font-size:12px}
.cast-heads canvas {width:54px;max-width:100%;height:auto;image-rendering:pixelated}
.cast-heads button[aria-pressed=true]{background:#dfebe1;box-shadow:inset 0 0 0 1px var(--ink);border-color:var(--ink)}
.cast-suits {grid-template-columns:repeat(8,minmax(0,1fr));padding:3px}
.cast-suits button {height:22px;min-height:0;padding:0;border:none}
.cast-suits button[aria-pressed=true] {outline:2px solid var(--ink);outline-offset:2px}
.b2 label.cast-check {display:flex;align-items:center;font:12px system-ui;letter-spacing:normal;text-transform:none}
.b2 .cast-check input {width:15px;height:15px;margin:0;accent-color:var(--ink)}
`;
