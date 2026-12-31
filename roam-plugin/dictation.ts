type SpeechAvailability = "unavailable" | "downloadable" | "downloading" | "available";

interface SpeechAvailabilityOptions {
  langs: string[];
  processLocally?: boolean;
  quality?: "command" | "dictation";
}

interface SpeechAlternativeLike {
  readonly transcript: string;
  readonly confidence?: number;
}

interface SpeechResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  readonly [index: number]: SpeechAlternativeLike | undefined;
}

interface SpeechResultListLike {
  readonly length: number;
  readonly [index: number]: SpeechResultLike | undefined;
}

interface SpeechRecognitionEventLike extends Event {
  readonly resultIndex: number;
  readonly results: SpeechResultListLike;
}

interface SpeechRecognitionErrorEventLike extends Event {
  readonly error: string;
  readonly message?: string;
}

interface SpeechRecognitionInstance extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  processLocally?: boolean;
  start(): void;
  stop(): void;
  abort(): void;
}

interface SpeechRecognitionCtor {
  new (): SpeechRecognitionInstance;
  available?(options: SpeechAvailabilityOptions): Promise<SpeechAvailability>;
  install?(options: SpeechAvailabilityOptions): Promise<boolean>;
}

interface WindowWithSpeech {
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
}

interface ActiveSession {
  id: number;
  textarea: HTMLTextAreaElement;
  button: HTMLButtonElement;
  recognition: SpeechRecognitionInstance;
  dialog: HTMLDialogElement | null;
  onDialogClose: () => void;
  prefix: string;
  suffix: string;
  resultOffset: number;
  lastWritten: string;
  local: boolean;
  stopping: boolean;
}

interface ConsentPopover {
  element: HTMLDivElement;
  textarea: HTMLTextAreaElement;
  cleanup: () => void;
}

const MIC_ICON_PATH =
  "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z M19 11a7 7 0 0 1-14 0 M12 18v3 M8.5 21h7";

export const DICTATION_CSS = `
.b2-dict-wrap {
  position: relative;
  display: block;
  width: 100%;
  min-width: 0;
}
.b2-dict-wrap > textarea {
  display: block;
  width: 100%;
  padding-right: 36px;
}
.b2 .b2-dict-btn,
.b2-dict-btn {
  position: absolute;
  top: 6px;
  right: 6px;
  z-index: 1;
  width: 26px;
  height: 26px;
  min-height: 0;
  padding: 0;
  gap: 0;
  border: 1px solid transparent;
  border-radius: 4px;
  background: #faf9f2d9;
  color: var(--muted, #526962);
}
.b2 .b2-dict-btn:hover:not(:disabled),
.b2-dict-btn:hover:not(:disabled) {
  background: #e3ebdf;
  border-color: var(--line, #c5cfc4);
  color: var(--ink, #163c36);
}
.b2 .b2-dict-btn[aria-pressed="true"],
.b2-dict-btn[aria-pressed="true"] {
  background: var(--ink, #163c36);
  border-color: var(--ink, #163c36);
  color: var(--paper, #faf9f2);
  animation: b2-dict-pulse 1.5s ease-in-out infinite;
}
.b2 .b2-dict-btn[aria-pressed="true"]:hover:not(:disabled),
.b2-dict-btn[aria-pressed="true"]:hover:not(:disabled) {
  background: var(--teal, #206055);
  border-color: var(--teal, #206055);
  color: var(--paper, #faf9f2);
}
.b2 .b2-dict-btn[data-state="busy"],
.b2-dict-btn[data-state="busy"] {
  background: #e3ebdf;
  border-color: var(--line, #c5cfc4);
  color: var(--teal, #206055);
  cursor: progress;
}
.b2 .b2-dict-btn[data-state="error"],
.b2-dict-btn[data-state="error"] {
  background: #f6e8c8;
  border-color: #c8a96e;
  color: #7c4212;
}
.b2 .b2-dict-btn svg,
.b2-dict-btn svg {
  width: 15px;
  height: 15px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.75;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.b2-dict-pop {
  position: absolute;
  right: 0;
  bottom: calc(100% + 6px);
  z-index: 6;
  width: min(300px, 100%);
  padding: 10px 11px;
  display: grid;
  gap: 8px;
  background: var(--paper, #faf9f2);
  color: var(--ink, #163c36);
  border: 1px solid var(--line, #c5cfc4);
  border-radius: 6px;
  box-shadow: var(--shadow, 0 2px 5px #10291f14, 0 9px 27px #10291f18);
  font: 12px/1.4 -apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif;
  letter-spacing: normal;
  text-transform: none;
}
.b2-dict-pop[data-placement="below"] {
  top: calc(100% + 6px);
  bottom: auto;
}
.b2-dict-pop p {
  margin: 0;
  font-size: 12px;
  line-height: 1.4;
  color: var(--ink, #163c36);
}
.b2-dict-pop .b2-row {
  justify-content: flex-end;
  gap: 6px;
}
.b2 .b2-dict-pop button,
.b2-dict-pop button {
  min-height: 27px;
  padding: 4px 9px;
  font-size: 12px;
}
@keyframes b2-dict-pulse {
  0%, 100% { box-shadow: 0 0 0 0 #2060554d; }
  50% { box-shadow: 0 0 0 4px #20605500; }
}
@media (prefers-reduced-motion: reduce) {
  .b2 .b2-dict-btn[aria-pressed="true"],
  .b2-dict-btn[aria-pressed="true"] {
    animation: none;
  }
}
`;

function isMacOS(): boolean {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const platform = nav.userAgentData?.platform || navigator.platform || navigator.userAgent;
  return /mac/i.test(platform);
}

function appendTranscript(base: string, chunk: string): string {
  if (!chunk) return base;
  if (!base) return chunk;
  const needSpace = !/\s$/.test(base) && !/^[\s.,!?;:)\]}]/.test(chunk);
  return needSpace ? `${base} ${chunk}` : base + chunk;
}

function createMicIcon(): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", MIC_ICON_PATH);
  svg.append(path);
  return svg;
}

function isUsableTextarea(root: HTMLElement, textarea: HTMLTextAreaElement): boolean {
  if (!textarea.isConnected || !root.contains(textarea)) return false;
  if (textarea.disabled || textarea.readOnly) return false;
  if (textarea.closest("[hidden]")) return false;
  const dialog = textarea.closest("dialog");
  if (dialog && !dialog.open) return false;
  return true;
}

function focusPreservingSelection(textarea: HTMLTextAreaElement): void {
  const start = textarea.selectionStart ?? textarea.value.length;
  const end = textarea.selectionEnd ?? textarea.value.length;
  textarea.focus();
  try {
    textarea.setSelectionRange(start, end);
  } catch {
    /* Some browsers restrict setSelectionRange when not focusable. */
  }
}

function joinSegments(prefix: string, spoken: string, suffix: string): { value: string; caret: number } {
  const trimmed = spoken.trim();
  if (!trimmed) {
    return { value: prefix + suffix, caret: prefix.length };
  }
  const needLead = prefix.length > 0 && !/\s$/.test(prefix) && !/^[\s.,!?;:)\]}]/.test(trimmed) ? " " : "";
  const needTrail = suffix.length > 0 && !/^[\s.,!?;:)\]}]/.test(suffix) && !/\s$/.test(trimmed) ? " " : "";
  const inserted = needLead + trimmed + needTrail;
  const caret = prefix.length + needLead.length + trimmed.length;
  return { value: prefix + inserted + suffix, caret };
}

function describeError(code: string, local: boolean, lang: string): string {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return local
        ? "On-device dictation was blocked or unavailable. Use your system dictation shortcut."
        : "Microphone access was denied. Allow microphone access or use system dictation.";
    case "audio-capture":
      return "No microphone was found or the microphone is busy.";
    case "no-speech":
      return "No speech detected.";
    case "network":
      return "Network speech recognition failed. Check your connection or use system dictation.";
    case "language-not-supported":
      return `Speech recognition does not support ${lang}.`;
    case "aborted":
      return "Dictation stopped.";
    default:
      return `Dictation error: ${code}.`;
  }
}

function systemDictationHint(): string {
  if (isMacOS()) {
    return "Field focused. Press your configured macOS Dictation shortcut (System Settings → Keyboard → Dictation).";
  }
  return "Field focused. Press your system dictation shortcut to dictate into this field.";
}

async function queryLocalAvailability(
  ctor: SpeechRecognitionCtor,
  lang: string,
): Promise<SpeechAvailability> {
  if (typeof ctor.available !== "function") return "unavailable";
  try {
    return await ctor.available({ langs: [lang], processLocally: true, quality: "dictation" });
  } catch {
    try {
      return await ctor.available({ langs: [lang], processLocally: true });
    } catch {
      return "unavailable";
    }
  }
}

async function installLocalModel(ctor: SpeechRecognitionCtor, lang: string): Promise<boolean> {
  if (typeof ctor.install !== "function") return false;
  try {
    return await ctor.install({ langs: [lang], processLocally: true, quality: "dictation" });
  } catch {
    try {
      return await ctor.install({ langs: [lang], processLocally: true });
    } catch {
      return false;
    }
  }
}

export function installDictation(
  root: HTMLElement,
  signal: AbortSignal,
  notify: (message: string) => void,
): void {
  if (signal.aborted) return;

  const wraps = new Map<HTMLTextAreaElement, { wrap: HTMLSpanElement; button: HTMLButtonElement }>();
  let active: ActiveSession | null = null;
  let popover: ConsentPopover | null = null;
  let networkConsent = false;
  let nextSessionId = 1;
  let busySessionId = 0;
  let busyButton: HTMLButtonElement | null = null;

  function setButtonState(
    button: HTMLButtonElement,
    state: "idle" | "listening" | "busy" | "error",
    textarea: HTMLTextAreaElement,
  ): void {
    button.dataset.state = state;
    button.ariaPressed = state === "listening" ? "true" : "false";
    button.disabled = state === "busy" || textarea.disabled || textarea.readOnly;
    if (state === "listening") {
      button.ariaLabel = "Stop dictation";
      button.title = "Stop dictation";
    } else if (state === "busy") {
      button.ariaLabel = "Preparing on-device dictation";
      button.title = "Preparing on-device dictation…";
    } else {
      button.ariaLabel = "Dictate";
      button.title = "Dictate";
    }
  }

  function closePopover(): void {
    if (!popover) return;
    const current = popover;
    popover = null;
    current.cleanup();
    current.element.remove();
  }

  function stopActive(mode: "stop" | "abort", silent = false): void {
    busySessionId = 0;
    if (busyButton) {
      const entry = findByButton(busyButton);
      if (entry) setButtonState(entry.button, "idle", entry.textarea);
      busyButton = null;
    }
    if (!active) return;
    const session = active;
    active = null;
    session.stopping = true;
    session.dialog?.removeEventListener("close", session.onDialogClose);
    setButtonState(session.button, "idle", session.textarea);
    try {
      if (mode === "abort") session.recognition.abort();
      else session.recognition.stop();
    } catch {
      /* Recognition may already have ended. */
    }
    if (!silent) notify("Dictation stopped.");
  }

  function findByButton(
    button: HTMLButtonElement,
  ): { textarea: HTMLTextAreaElement; button: HTMLButtonElement } | null {
    for (const [textarea, entry] of wraps) {
      if (entry.button === button) return { textarea, button: entry.button };
    }
    return null;
  }

  function guideSystemDictation(textarea: HTMLTextAreaElement): void {
    closePopover();
    if (!isUsableTextarea(root, textarea)) return;
    focusPreservingSelection(textarea);
    notify(systemDictationHint());
  }

  function startRecognition(
    textarea: HTMLTextAreaElement,
    button: HTMLButtonElement,
    ctor: SpeechRecognitionCtor,
    local: boolean,
    lang: string,
  ): boolean {
    if (signal.aborted || !isUsableTextarea(root, textarea)) return false;
    closePopover();
    stopActive("abort", true);

    focusPreservingSelection(textarea);

    let recognition: SpeechRecognitionInstance;
    try {
      recognition = new ctor();
    } catch {
      guideSystemDictation(textarea);
      return false;
    }

    recognition.lang = lang;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    if (local || "processLocally" in recognition) {
      recognition.processLocally = local;
    }

    const start = textarea.selectionStart ?? textarea.value.length;
    const end = textarea.selectionEnd ?? textarea.value.length;
    const dialog = textarea.closest("dialog");
    const id = nextSessionId++;
    const session: ActiveSession = {
      id,
      textarea,
      button,
      recognition,
      dialog,
      onDialogClose: () => {
        if (active?.id === id) stopActive("abort", true);
      },
      prefix: textarea.value.slice(0, start),
      suffix: textarea.value.slice(end),
      resultOffset: 0,
      lastWritten: textarea.value,
      local,
      stopping: false,
    };

    dialog?.addEventListener("close", session.onDialogClose);

    recognition.addEventListener("result", (ev) => {
      if (active?.id !== id || signal.aborted) return;
      if (!isUsableTextarea(root, textarea)) {
        stopActive("abort", true);
        return;
      }
      const event = ev as SpeechRecognitionEventLike;
      if (textarea.value !== session.lastWritten) {
        const curStart = textarea.selectionStart ?? textarea.value.length;
        const curEnd = textarea.selectionEnd ?? textarea.value.length;
        session.prefix = textarea.value.slice(0, curStart);
        session.suffix = textarea.value.slice(curEnd);
        session.resultOffset = event.resultIndex;
      }

      let finalized = "";
      let interim = "";
      let latestFinalEnd = session.resultOffset;
      for (let i = session.resultOffset; i < event.results.length; i++) {
        const res = event.results[i];
        const alt = res?.[0];
        if (!res || !alt) continue;
        if (res.isFinal) {
          finalized = appendTranscript(finalized, alt.transcript);
          latestFinalEnd = i + 1;
        } else {
          interim = appendTranscript(interim, alt.transcript);
        }
      }

      const combined = appendTranscript(finalized, interim);
      if (!combined.trim()) return;

      const { value, caret } = joinSegments(session.prefix, combined, session.suffix);
      textarea.value = value;
      session.lastWritten = value;

      if (finalized && !interim) {
        const committed = joinSegments(session.prefix, finalized, session.suffix);
        session.prefix = committed.value.slice(0, committed.caret);
        session.suffix = committed.value.slice(committed.caret);
        session.resultOffset = latestFinalEnd;
      }

      try {
        textarea.setSelectionRange(caret, caret);
      } catch {
        /* Ignore selection errors if field lost focus. */
      }
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    });

    recognition.addEventListener("nomatch", () => {
      if (active?.id !== id || signal.aborted) return;
      notify("Could not recognize speech.");
    });

    recognition.addEventListener("error", (ev) => {
      if (active?.id !== id || session.stopping || signal.aborted) return;
      const errEvent = ev as SpeechRecognitionErrorEventLike;
      const code = errEvent.error || "unknown";
      active = null;
      session.stopping = true;
      session.dialog?.removeEventListener("close", session.onDialogClose);
      setButtonState(button, code === "aborted" ? "idle" : "error", textarea);
      notify(describeError(code, local, lang));
    });

    recognition.addEventListener("end", () => {
      if (active?.id !== id) return;
      active = null;
      session.dialog?.removeEventListener("close", session.onDialogClose);
      setButtonState(button, "idle", textarea);
    });

    active = session;
    setButtonState(button, "listening", textarea);
    try {
      recognition.start();
    } catch {
      active = null;
      session.dialog?.removeEventListener("close", session.onDialogClose);
      setButtonState(button, "error", textarea);
      notify("Could not start browser dictation. Use your system dictation shortcut.");
      return false;
    }

    notify(local ? "Listening on device… Click mic to stop." : "Listening (network)… Click mic to stop.");
    return true;
  }

  function openNetworkConsent(
    textarea: HTMLTextAreaElement,
    button: HTMLButtonElement,
    ctor: SpeechRecognitionCtor,
    lang: string,
  ): void {
    closePopover();
    const entry = wraps.get(textarea);
    if (!entry || !isUsableTextarea(root, textarea)) return;

    focusPreservingSelection(textarea);

    const pop = document.createElement("div");
    pop.className = "b2-dict-pop";
    pop.role = "dialog";
    pop.ariaLabel = "Dictation options";
    if (textarea.getBoundingClientRect().top < 150) {
      pop.dataset.placement = "below";
    }

    const text = document.createElement("p");
    text.textContent = isMacOS()
      ? "On-device browser dictation is unavailable. Use your macOS Dictation shortcut, or allow browser network recognition (sends audio to your browser's speech service)."
      : "On-device browser dictation is unavailable. Use your system dictation shortcut, or allow browser network recognition (sends audio to your browser's speech service).";

    const row = document.createElement("div");
    row.className = "b2-row";

    const sysBtn = document.createElement("button");
    sysBtn.type = "button";
    sysBtn.textContent = isMacOS() ? "macOS Dictation" : "System dictation";
    sysBtn.addEventListener("click", () => {
      guideSystemDictation(textarea);
    });

    const netBtn = document.createElement("button");
    netBtn.type = "button";
    netBtn.className = "primary";
    netBtn.textContent = "Allow network";
    netBtn.addEventListener("click", () => {
      networkConsent = true;
      closePopover();
      startRecognition(textarea, button, ctor, false, lang);
    });

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.textContent = "Cancel";
    cancelBtn.addEventListener("click", () => {
      closePopover();
      if (isUsableTextarea(root, textarea)) focusPreservingSelection(textarea);
    });

    row.append(cancelBtn, sysBtn, netBtn);
    pop.append(text, row);
    entry.wrap.append(pop);

    const onPointerDown = (e: Event) => {
      if (e.target instanceof Node && (pop.contains(e.target) || button.contains(e.target))) return;
      closePopover();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      closePopover();
      if (isUsableTextarea(root, textarea)) focusPreservingSelection(textarea);
    };
    const dialog = textarea.closest("dialog");
    const onDialogClose = () => closePopover();
    const onInput = () => closePopover();

    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    textarea.addEventListener("input", onInput);
    dialog?.addEventListener("close", onDialogClose);

    popover = {
      element: pop,
      textarea,
      cleanup: () => {
        document.removeEventListener("pointerdown", onPointerDown, true);
        document.removeEventListener("keydown", onKeyDown, true);
        textarea.removeEventListener("input", onInput);
        dialog?.removeEventListener("close", onDialogClose);
      },
    };
    notify(systemDictationHint());
  }

  async function handleMicClick(textarea: HTMLTextAreaElement, button: HTMLButtonElement): Promise<void> {
    if (signal.aborted || !isUsableTextarea(root, textarea)) return;

    if (active?.textarea === textarea) {
      stopActive("stop");
      return;
    }

    if (popover?.textarea === textarea) {
      closePopover();
      focusPreservingSelection(textarea);
      return;
    }

    closePopover();
    if (active) stopActive("abort", true);

    const win = window as unknown as WindowWithSpeech;
    const ctor = win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
    if (!ctor) {
      guideSystemDictation(textarea);
      return;
    }

    const lang =
      (textarea.lang || document.documentElement.lang || navigator.language || "en-US").trim() || "en-US";

    if (typeof ctor.available === "function" && "processLocally" in ctor.prototype) {
      const requestId = nextSessionId++;
      busySessionId = requestId;
      busyButton = button;
      setButtonState(button, "busy", textarea);

      const availability = await queryLocalAvailability(ctor, lang);
      if (signal.aborted || busySessionId !== requestId) return;
      busySessionId = 0;
      busyButton = null;

      if (!isUsableTextarea(root, textarea)) {
        setButtonState(button, "idle", textarea);
        return;
      }

      if (availability === "available") {
        startRecognition(textarea, button, ctor, true, lang);
        return;
      }

      if (
        (availability === "downloadable" || availability === "downloading") &&
        typeof ctor.install === "function"
      ) {
        const installId = nextSessionId++;
        busySessionId = installId;
        busyButton = button;
        setButtonState(button, "busy", textarea);
        notify(`Downloading on-device speech model for ${lang}…`);

        const installed = await installLocalModel(ctor, lang);
        if (signal.aborted || busySessionId !== installId) return;
        busySessionId = 0;
        busyButton = null;
        setButtonState(button, "idle", textarea);

        if (!isUsableTextarea(root, textarea)) return;

        if (installed) {
          if (!startRecognition(textarea, button, ctor, true, lang)) {
            notify(`On-device speech model for ${lang} is ready. Click mic to dictate.`);
          }
          return;
        }
      } else {
        setButtonState(button, "idle", textarea);
      }
    }

    if (networkConsent) {
      startRecognition(textarea, button, ctor, false, lang);
      return;
    }

    openNetworkConsent(textarea, button, ctor, lang);
  }

  function enhanceTextarea(textarea: HTMLTextAreaElement): void {
    if (wraps.has(textarea)) return;
    const parent = textarea.parentNode;
    if (!parent) return;

    const wrap = document.createElement("span");
    wrap.className = "b2-dict-wrap";

    const button = document.createElement("button");
    button.type = "button";
    button.className = "b2-dict-btn";
    button.append(createMicIcon());
    setButtonState(button, "idle", textarea);

    button.addEventListener("mousedown", (e) => {
      e.preventDefault();
    });
    button.addEventListener("click", () => {
      void handleMicClick(textarea, button);
    });

    parent.insertBefore(wrap, textarea);
    wrap.append(textarea, button);
    wraps.set(textarea, { wrap, button });
  }

  function syncTree(): void {
    for (const [textarea, entry] of Array.from(wraps.entries())) {
      if (!textarea.isConnected || !root.contains(textarea)) {
        if (active?.textarea === textarea) stopActive("abort", true);
        if (popover?.textarea === textarea) closePopover();
        if (entry.wrap.isConnected && !entry.wrap.contains(textarea)) {
          entry.wrap.remove();
        }
        wraps.delete(textarea);
      } else if (active?.textarea !== textarea && busyButton !== entry.button) {
        const disable = textarea.disabled || textarea.readOnly;
        if (entry.button.disabled !== disable) entry.button.disabled = disable;
      }
    }

    if (active && !isUsableTextarea(root, active.textarea)) {
      stopActive("abort", true);
    }
    if (popover && !isUsableTextarea(root, popover.textarea)) {
      closePopover();
    }

    const found = root.querySelectorAll("textarea");
    for (const node of found) {
      if (node instanceof HTMLTextAreaElement) {
        enhanceTextarea(node);
      }
    }
  }

  const observer = new MutationObserver((changes) => {
    if (signal.aborted) return;
    for (const change of changes) {
      if (change.type === "attributes" && change.target instanceof HTMLButtonElement) continue;
      if (
        change.type === "childList" &&
        change.addedNodes[0]?.nodeType === Node.TEXT_NODE &&
        !change.removedNodes.length
      )
        continue;
      syncTree();
      break;
    }
  });

  syncTree();
  observer.observe(root, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["open", "hidden", "disabled", "readonly"],
  });

  signal.addEventListener(
    "abort",
    () => {
      observer.disconnect();
      closePopover();
      stopActive("abort", true);
      for (const [textarea, entry] of wraps) {
        if (entry.wrap.parentNode && textarea.parentNode === entry.wrap) {
          entry.wrap.parentNode.insertBefore(textarea, entry.wrap);
        }
        entry.wrap.remove();
      }
      wraps.clear();
    },
    { once: true },
  );
}
