import type { ShellState } from "@pig-roam/app/v1/web";
import { coats, portrait, type Coat, type Look, type Style } from "./characters";
import { store } from "./store";

// Every harness is one kind of pig, so a glance at a desk says what runs there. The nature goes into
// the worker's messages. A harness not named here gets a look of its own from its name.
interface Breed {
  coat: Coat;
  style: Style;
  nature: string;
}
const breeds: Record<string, Breed> = {
  "pig-lumon": { coat: "Jade", style: "Classic", nature: "courteous, loyal and dry, a model employee" },
  pig: { coat: "Rose", style: "Patches", nature: "warm, plain-spoken and practical" },
  "pig-codex": { coat: "Graphite", style: "Visor", nature: "terse and exact, shows results before words" },
  "pig-atelier": {
    coat: "Magenta",
    style: "Beret",
    nature: "an artist with strong taste and high standards",
  },
  "pig-hermes": { coat: "Lilac", style: "Wings", nature: "quick, upbeat and talkative, a born messenger" },
  "pig-opencode": { coat: "Honey", style: "Cap", nature: "relaxed and curious, loves to tinker" },
  "pig-dsh": { coat: "Azure", style: "Headset", nature: "methodical and calm, works through checklists" },
  "oh-my-pig": { coat: "Copper", style: "Cap", nature: "a confident power user with a trick for everything" },
  "oh-my-hermes-pig": { coat: "Copper", style: "Wings", nature: "restless and organized, always has a plan" },
  "pig-freehand": { coat: "Cream", style: "Beret", nature: "improvises and thinks out loud" },
  "pig-slate": { coat: "Graphite", style: "Beanie", nature: "quiet and fast, uses few words" },
  "pig-lens": { coat: "Azure", style: "Visor", nature: "a nosy inspector who trusts only evidence" },
  "pig-codewhale": { coat: "Azure", style: "Cap", nature: "patient and thorough, keeps receipts" },
  "pig-atelier-batteries": { coat: "Magenta", style: "Headset", nature: "an artist who brought every tool" },
  "pig-community-packs": {
    coat: "Cream",
    style: "Patches",
    nature: "friendly, borrows good ideas from everyone",
  },
  "pig-tern": { coat: "Lilac", style: "Cap", nature: "tidy and practical, at home in a terminal" },
};
// The owner's window asks each harness what it can do (studio-harnesses) and keeps the ones that fall short.
const listed = (key: string, harness: string) => {
  const ids = store.get(key);
  return Array.isArray(ids) && ids.includes(harness);
};
// Has no file or shell tools, so it can talk but not build.
export const talksOnly = (harness: string) => listed("talkers", harness);
// Did not answer a message the way PiG Roam sends one.
export const unfit = (harness: string) => listed("unfit", harness);
export function breed(harness: string): Breed {
  if (Object.hasOwn(breeds, harness)) return breeds[harness];
  let hash = 2166136261;
  for (const ch of harness) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
  const colors = Object.keys(coats).filter(isCoat);
  return { coat: colors[(hash >>> 4) % colors.length], style: "Beanie", nature: "" };
}
function isCoat(value: unknown): value is Coat {
  return typeof value === "string" && Object.hasOwn(coats, value);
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
export function assignment(id: string): { harness: string; outfit?: Outfit } | undefined {
  const record = store.get("cast:" + id);
  if (
    record &&
    typeof record === "object" &&
    "harness" in record &&
    typeof record.harness === "string" &&
    record.harness
  )
    return { harness: record.harness, outfit: "look" in record ? parseOutfit(record.look) : undefined };
}
export function cast(id: string, harness: string, look?: Outfit) {
  store.set("cast:" + id, { harness, look });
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
    const btn = choice(h.id, () => (harness = h.id));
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
    make("span", "b2-code", "Harness"),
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
      harness +
      (about ? `  ·  ${about}` : "") +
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
    save: (deskId: string) => cast(deskId, harness, outfit),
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
