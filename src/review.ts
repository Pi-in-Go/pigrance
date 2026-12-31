import type { PiGRoamShell } from "@pig-roam/app/v1/web";
import { playable } from "./rooms";

const MAX_MEDIA_BYTES = 32 * 1024 * 1024;

const RASTER_MIMES: Record<string, true> = {
  "image/png": true,
  "image/jpeg": true,
  "image/gif": true,
  "image/webp": true,
  "image/avif": true,
  "image/bmp": true,
  "image/x-icon": true,
};

const VIDEO_MIMES: Record<string, true> = {
  "video/mp4": true,
  "video/quicktime": true,
  "video/webm": true,
  "video/ogg": true,
};

const RASTER_EXTS: Record<string, true> = {
  png: true,
  jpg: true,
  jpeg: true,
  gif: true,
  webp: true,
  avif: true,
  bmp: true,
  ico: true,
};

const VIDEO_EXTS: Record<string, true> = {
  mp4: true,
  m4v: true,
  mov: true,
  webm: true,
  ogv: true,
};

interface ReportEntry {
  status: string;
  summary: string;
  screenshotPath?: string;
  recordingPath?: string;
  playtestUrl?: string;
  question?: string;
  checkPassed?: boolean;
  timestamp: string;
}

interface DeskReport {
  agentName?: string;
  role?: string;
  studio?: string;
  status: string;
  summary: string;
  screenshotPath?: string;
  recordingPath?: string;
  playtestUrl?: string;
  question?: string;
  checkPassed?: boolean;
  updatedAt?: string;
  history: ReportEntry[];
}

interface LoadedMedia {
  blob: Blob;
  blobUrl: string;
  mime: string;
  size: number;
  filename: string;
  dataUrl?: string;
}

interface FilePreviewResponse {
  content: string;
}

interface WorkspaceFilesResponse {
  files?: { path: string; isDir: boolean }[];
}

function slugify(name: string): string {
  const s = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return s || "worker";
}

export function reportFile(name: string): string {
  return `.lumon/reports/${slugify(name)}.json`;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
}

function readOptString(obj: object, key: string): string | undefined {
  if (!(key in obj)) return undefined;
  const v: unknown = Reflect.get(obj, key);
  if (typeof v !== "string") return undefined;
  const trimmed = v.trim();
  return trimmed || undefined;
}

function parseEntry(raw: unknown): ReportEntry | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const summary = "summary" in raw && typeof raw.summary === "string" ? raw.summary : "";
  const status = "status" in raw && typeof raw.status === "string" ? raw.status : "";
  const timestamp = "timestamp" in raw && typeof raw.timestamp === "string" ? raw.timestamp : "";
  if (!summary && !status && !timestamp) return null;
  return {
    status: status || "Unknown",
    summary,
    screenshotPath: readOptString(raw, "screenshotPath"),
    recordingPath: readOptString(raw, "recordingPath"),
    playtestUrl: readOptString(raw, "playtestUrl"),
    question: readOptString(raw, "question"),
    checkPassed: "checkPassed" in raw && typeof raw.checkPassed === "boolean" ? raw.checkPassed : undefined,
    timestamp,
  };
}

function parseReport(raw: unknown): DeskReport | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const status = "status" in raw && typeof raw.status === "string" ? raw.status : "";
  const summary = "summary" in raw && typeof raw.summary === "string" ? raw.summary : "";
  const rawHistory = "history" in raw && Array.isArray(raw.history) ? raw.history : [];
  const history: ReportEntry[] = [];
  for (const item of rawHistory) {
    const entry = parseEntry(item);
    if (entry) history.push(entry);
  }
  if (!status && !summary && history.length === 0) return null;

  return {
    agentName: readOptString(raw, "agentName"),
    role: readOptString(raw, "role"),
    studio: readOptString(raw, "studio"),
    status: status || history[history.length - 1]?.status || "Unknown",
    summary,
    screenshotPath: readOptString(raw, "screenshotPath"),
    recordingPath: readOptString(raw, "recordingPath"),
    playtestUrl: readOptString(raw, "playtestUrl"),
    question: readOptString(raw, "question"),
    checkPassed: "checkPassed" in raw && typeof raw.checkPassed === "boolean" ? raw.checkPassed : undefined,
    updatedAt: readOptString(raw, "updatedAt"),
    history,
  };
}

function buildSnapshots(report: DeskReport): ReportEntry[] {
  if (report.history.length === 0) {
    return [
      {
        status: report.status,
        summary: report.summary,
        screenshotPath: report.screenshotPath,
        recordingPath: report.recordingPath,
        playtestUrl: report.playtestUrl,
        question: report.question,
        checkPassed: report.checkPassed,
        timestamp: report.updatedAt ?? "",
      },
    ];
  }
  const ordered = [...report.history].reverse();
  const latest = ordered[0];
  if (latest && (!report.updatedAt || !latest.timestamp || latest.timestamp === report.updatedAt)) {
    ordered[0] = {
      ...latest,
      screenshotPath: latest.screenshotPath ?? report.screenshotPath,
      recordingPath: latest.recordingPath ?? report.recordingPath,
      playtestUrl: latest.playtestUrl ?? report.playtestUrl,
      question: latest.question ?? report.question,
      checkPassed: latest.checkPassed ?? report.checkPassed,
    };
  }
  return ordered;
}

function cleanLocalPath(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes("\0") || /[\x00-\x1f\x7f]/.test(trimmed)) return null;
  if (trimmed.startsWith("/") || trimmed.startsWith("\\")) return null;
  if (/^[a-zA-Z]:/.test(trimmed) || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return null;
  if (trimmed.includes("\\")) return null;
  const parts = trimmed.split("/");
  const clean: string[] = [];
  for (const part of parts) {
    if (part === "" || part === ".") continue;
    if (part === ".." || part.toLowerCase() === ".git") return null;
    clean.push(part);
  }
  return clean.length > 0 ? clean.join("/") : null;
}

function fileExt(path: string): string {
  const base = path.split("/").pop() ?? "";
  const dot = base.lastIndexOf(".");
  if (dot <= 0 || dot + 1 >= base.length) return "";
  return base.slice(dot + 1).toLowerCase();
}

function baseName(path: string): string {
  return path.split("/").pop() || "artifact";
}

function isLoopbackHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (h === "localhost" || h === "::1" || h === "[::1]") return true;
  const m = /^127\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (!m) return false;
  return Number(m[1]) <= 255 && Number(m[2]) <= 255 && Number(m[3]) <= 255;
}

function parseLoopbackUrl(raw: string): { url: string } | { error: string } {
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return { error: "Playtest URL is malformed." };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { error: "Playtest URL blocked: only http(s) is allowed." };
  }
  if (parsed.username !== "" || parsed.password !== "") {
    return { error: "Playtest URL blocked: embedded credentials are not allowed." };
  }
  if (!isLoopbackHost(parsed.hostname)) {
    return { error: "Playtest URL blocked: only loopback hosts (localhost, 127.x.x.x, ::1) are allowed." };
  }
  return { url: parsed.href };
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

function formatTime(iso: string): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  return new Date(ms).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function isAbortError(err: unknown, signal: AbortSignal): boolean {
  if (signal.aborted) return true;
  return err instanceof DOMException && err.name === "AbortError";
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function workspaceQuery(cwd: string, relPath: string): string {
  const params = new URLSearchParams();
  if (cwd) params.set("cwd", cwd);
  params.set("path", relPath);
  return params.toString();
}

async function readBoundedBytes(res: Response, maxBytes: number, signal: AbortSignal): Promise<ArrayBuffer> {
  const lenHeader = res.headers.get("content-length");
  if (lenHeader) {
    const declared = Number(lenHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      await res.body?.cancel().catch(() => undefined);
      throw new Error(`File exceeds ${formatBytes(maxBytes)} limit (${formatBytes(declared)}).`);
    }
  }
  if (!res.body) {
    const buf = await res.arrayBuffer();
    if (buf.byteLength > maxBytes) {
      throw new Error(`File exceeds ${formatBytes(maxBytes)} limit.`);
    }
    return buf;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      if (signal.aborted) {
        await reader.cancel().catch(() => undefined);
        throw new DOMException("Aborted", "AbortError");
      }
      const step = await reader.read();
      if (step.done) break;
      total += step.value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new Error(`File exceeds ${formatBytes(maxBytes)} limit.`);
      }
      chunks.push(step.value);
    }
  } finally {
    reader.releaseLock();
  }
  const buf = new ArrayBuffer(total);
  const out = new Uint8Array(buf);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return buf;
}

function blobToDataUrl(blob: Blob, signal: AbortSignal): Promise<string> {
  const { promise, resolve, reject } = Promise.withResolvers<string>();
  if (signal.aborted) {
    reject(new DOMException("Aborted", "AbortError"));
    return promise;
  }
  const reader = new FileReader();
  const onAbort = () => {
    reader.abort();
    reject(new DOMException("Aborted", "AbortError"));
  };
  signal.addEventListener("abort", onAbort, { once: true });
  reader.onload = () => {
    signal.removeEventListener("abort", onAbort);
    if (typeof reader.result === "string") resolve(reader.result);
    else reject(new Error("Failed to encode image preview."));
  };
  reader.onerror = () => {
    signal.removeEventListener("abort", onAbort);
    reject(new Error("Failed to encode image preview."));
  };
  reader.readAsDataURL(blob);
  return promise;
}

async function fetchMedia(
  shell: PiGRoamShell,
  cwd: string,
  rawPath: string,
  kind: "image" | "video",
  signal: AbortSignal,
): Promise<LoadedMedia> {
  const cleaned = cleanLocalPath(rawPath);
  if (!cleaned) {
    throw new Error("Rejected non-local or unsafe artifact path.");
  }
  if (shell.getState().isOwner === false) {
    throw new Error("Workspace media downloads require owner authorization.");
  }
  const url = `/api/workspace/file/download?${workspaceQuery(cwd, cleaned)}`;
  const res = await shell.fetchResponse(url, { signal });
  if (!res.ok) {
    await res.body?.cancel().catch(() => undefined);
    if (res.status === 401 || res.status === 403) {
      throw new Error("Not authorized to download workspace media.");
    }
    if (res.status === 404) {
      throw new Error(`Artifact not found: ${cleaned}`);
    }
    if (res.status === 413) {
      throw new Error(`Artifact exceeds the ${formatBytes(MAX_MEDIA_BYTES)} download limit.`);
    }
    throw new Error(`Download failed (HTTP ${res.status}).`);
  }

  const mime = (res.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  const allowed = kind === "image" ? RASTER_MIMES : VIDEO_MIMES;
  if (!Object.hasOwn(allowed, mime)) {
    await res.body?.cancel().catch(() => undefined);
    const expected = kind === "image" ? "raster image" : "video";
    throw new Error(`Rejected ${expected} MIME type "${mime || "unknown"}" for ${baseName(cleaned)}.`);
  }

  const bytes = await readBoundedBytes(res, MAX_MEDIA_BYTES, signal);
  const blob = new Blob([bytes], { type: mime });
  const dataUrl = kind === "image" ? await blobToDataUrl(blob, signal) : undefined;
  if (signal.aborted) {
    throw new DOMException("Aborted", "AbortError");
  }
  const blobUrl = URL.createObjectURL(blob);
  return {
    blob,
    blobUrl,
    mime,
    size: blob.size,
    filename: baseName(cleaned),
    dataUrl,
  };
}

export function review(
  shell: PiGRoamShell,
  cwd: string,
  name: string,
  reply: (text: string) => Promise<void>,
  signal: AbortSignal,
): HTMLElement {
  const root = el("div", "b2-review");
  const reportPath = reportFile(name);
  const activeUrls = new Set<string>();

  let snapshots: ReportEntry[] = [];
  let selectedIndex = 0;
  let manualShot = "";
  let manualRec = "";
  let workspaceShots: string[] = [];
  let workspaceRecs: string[] = [];
  let reportSeq = 0;
  let shotSeq = 0;
  let recSeq = 0;
  let currentShotUrl = "";
  let currentRecUrl = "";
  let sending = false;

  function revokeUrl(url: string): void {
    if (!url) return;
    if (activeUrls.delete(url)) URL.revokeObjectURL(url);
  }

  function cleanupAllUrls(): void {
    for (const url of activeUrls) URL.revokeObjectURL(url);
    activeUrls.clear();
    currentShotUrl = "";
    currentRecUrl = "";
  }

  signal.addEventListener("abort", cleanupAllUrls, { once: true });

  // Top status bar
  const bar = el("div", "b2-row b2-review-bar");
  const metaWrap = el("div", "b2-row b2-review-meta");
  const statusPill = el("span", "b2-review-pill", "Loading");
  const checkPill = el("span", "b2-review-pill");
  checkPill.hidden = true;
  const timeEl = el("small", "b2-review-time");
  const pathCode = el("span", "b2-code", reportPath);
  metaWrap.append(statusPill, checkPill, timeEl);

  const barActions = el("div", "b2-row b2-review-actions");
  const playtestSlot = el("div", "b2-row");
  const refreshBtn = el("button", "", "Refresh");
  refreshBtn.type = "button";
  barActions.append(playtestSlot, refreshBtn);
  bar.append(metaWrap, barActions);

  const banner = el("div", "b2-review-banner");
  banner.hidden = true;

  // Main 2-column grid: artifacts (left) + details/history/reply (right)
  const grid = el("div", "b2-review-grid");

  // Left: Artifacts
  const mediaCol = el("div", "b2-review-media");
  const shotCard = el("section", "b2-review-card");
  const shotHead = el("div", "b2-row b2-review-card-head");
  const shotTitle = el("span", "b2-code", "Screenshot");
  const shotPathEl = el("small", "b2-review-path");
  shotHead.append(shotTitle, shotPathEl);
  const shotBody = el("div", "b2-review-card-body");
  shotCard.append(shotHead, shotBody);

  const recCard = el("section", "b2-review-card");
  const recHead = el("div", "b2-row b2-review-card-head");
  const recTitle = el("span", "b2-code", "Recording");
  const recPathEl = el("small", "b2-review-path");
  recHead.append(recTitle, recPathEl);
  const recBody = el("div", "b2-review-card-body");
  recCard.append(recHead, recBody);

  const pickerCard = el("section", "b2-review-card b2-review-picker");
  pickerCard.hidden = true;
  const pickerHead = el("span", "b2-code", "Manual workspace artifact");
  const pickerFields = el("div", "b2-review-picker-fields");
  const shotSelect = el("select");
  const shotLabel = el("label", "", "Screenshot file");
  shotLabel.append(shotSelect);
  const recSelect = el("select");
  const recLabel = el("label", "", "Recording file");
  recLabel.append(recSelect);
  pickerFields.append(shotLabel, recLabel);
  pickerCard.append(pickerHead, pickerFields);

  mediaCol.append(shotCard, recCard, pickerCard);

  // Right: Summary, Question, History, Reply
  const infoCol = el("div", "b2-review-info");

  const summaryBox = el("section", "b2-review-card");
  summaryBox.append(el("span", "b2-code", "Report summary"));
  const summaryText = el("p", "b2-review-summary", "Loading report…");
  const questionBox = el("div", "b2-warning b2-review-question");
  questionBox.hidden = true;
  const questionHead = el("span", "b2-code", "Question for you");
  const questionText = el("p");
  questionBox.append(questionHead, questionText);
  summaryBox.append(summaryText, questionBox);

  const historyBox = el("section", "b2-review-card b2-review-history-card");
  const historyHead = el("div", "b2-row b2-review-card-head");
  const historyLabel = el("span", "b2-code", "History");
  const historyCount = el("small");
  historyHead.append(historyLabel, historyCount);
  const historyList = el("div", "b2-review-history");
  historyBox.append(historyHead, historyList);

  const replyForm = el("form", "b2-review-reply");
  const replyLabel = el("label", "", "Answer / Request changes");
  const replyInput = el("textarea");
  replyInput.rows = 3;
  replyInput.placeholder = "Ask for changes or answer the worker's question…";
  replyLabel.append(replyInput);

  const replyRow = el("div", "b2-row b2-review-reply-row");
  const replyFeedback = el("small", "b2-review-feedback");
  const sendBtn = el("button", "primary", "Send reply");
  sendBtn.type = "submit";
  replyRow.append(replyFeedback, sendBtn);
  replyForm.append(replyLabel, replyRow);

  infoCol.append(summaryBox, historyBox, replyForm);
  grid.append(mediaCol, infoCol);
  root.append(pathCode, bar, banner, grid);

  function setBanner(text: string, tone: "info" | "warn" | "error" = "info"): void {
    if (!text) {
      banner.hidden = true;
      banner.textContent = "";
      banner.removeAttribute("data-tone");
      return;
    }
    banner.hidden = false;
    banner.dataset.tone = tone;
    banner.textContent = text;
  }

  function renderPlaytest(rawUrl: string | undefined): void {
    playtestSlot.replaceChildren();
    if (!rawUrl) return;
    const checked = parseLoopbackUrl(rawUrl);
    if ("error" in checked) {
      const warn = el("small", "b2-review-blocked", checked.error);
      playtestSlot.append(warn);
      return;
    }
    const link = el("a", "b2-review-link primary", "Open playtest");
    link.href = checked.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.title = checked.url;
    playtestSlot.append(link);
  }

  async function loadScreenshot(path: string): Promise<void> {
    const seq = ++shotSeq;
    revokeUrl(currentShotUrl);
    currentShotUrl = "";
    shotPathEl.textContent = path || "";

    if (!path) {
      shotBody.replaceChildren(el("div", "b2-review-placeholder", "No screenshot attached."));
      return;
    }

    shotBody.replaceChildren(el("div", "b2-review-placeholder", "Loading screenshot…"));
    try {
      const media = await fetchMedia(shell, cwd, path, "image", signal);
      if (signal.aborted || seq !== shotSeq) {
        URL.revokeObjectURL(media.blobUrl);
        return;
      }
      activeUrls.add(media.blobUrl);
      currentShotUrl = media.blobUrl;

      const wrap = el("div", "b2-review-shot-wrap");
      const img = el("img", "b2-review-img");
      img.alt = `Screenshot ${media.filename}`;
      if (media.dataUrl) img.src = media.dataUrl;
      const decodeNote = el("div", "b2-review-error");
      decodeNote.hidden = true;
      img.onerror = () => {
        img.hidden = true;
        decodeNote.hidden = false;
        decodeNote.textContent = "Inline preview unavailable; use Open or Download below.";
      };

      const foot = el("div", "b2-row b2-review-media-foot");
      const meta = el("small", "", `${media.mime} · ${formatBytes(media.size)}`);
      const openLink = el("a", "b2-review-link", "Open image");
      openLink.href = media.blobUrl;
      openLink.target = "_blank";
      openLink.rel = "noopener noreferrer";
      const dlLink = el("a", "b2-review-link", "Download");
      dlLink.href = media.blobUrl;
      dlLink.download = media.filename;
      foot.append(meta, openLink, dlLink);

      wrap.append(img, decodeNote, foot);
      shotBody.replaceChildren(wrap);
    } catch (err) {
      if (isAbortError(err, signal) || seq !== shotSeq) return;
      shotBody.replaceChildren(el("div", "b2-review-error", errorMessage(err)));
    }
  }

  async function loadRecording(path: string): Promise<void> {
    const seq = ++recSeq;
    revokeUrl(currentRecUrl);
    currentRecUrl = "";
    recPathEl.textContent = path || "";

    if (!path) {
      recBody.replaceChildren(el("div", "b2-review-placeholder", "No recording attached."));
      return;
    }

    recBody.replaceChildren(el("div", "b2-review-placeholder", "Loading recording…"));
    try {
      const media = await fetchMedia(shell, cwd, path, "video", signal);
      if (signal.aborted || seq !== recSeq) {
        URL.revokeObjectURL(media.blobUrl);
        return;
      }
      activeUrls.add(media.blobUrl);
      currentRecUrl = media.blobUrl;

      const wrap = el("div", "b2-review-rec-wrap");
      const info = el("div", "b2-review-rec-info");
      info.append(
        el("strong", "", media.filename),
        el("small", "", `${media.mime} · ${formatBytes(media.size)} · Plays in a new tab`),
      );
      const actions = el("div", "b2-row b2-review-media-foot");
      const openLink = el("a", "b2-review-link primary", "Open recording");
      openLink.href = "#";
      openLink.target = "_blank";
      openLink.rel = "noopener noreferrer";
      // Roam's content policy blocks video, also in a blob tab. Serve this file from its own local address.
      let starting = false;
      openLink.addEventListener("click", async (e) => {
        if (openLink.protocol === "http:" && openLink.port !== location.port) return;
        e.preventDefault();
        if (starting) return;
        starting = true;
        openLink.textContent = "Opening…";
        try {
          const quoted = "'" + path.replaceAll("'", "'\\''") + "'";
          const result = await shell.runShellCommand(`.lumon/bin/studio-play ${quoted}`, { cwd });
          const url = playable(result.output.trim());
          if (result.exitCode !== 0 || !url)
            throw new Error(result.output || "Could not open the recording.");
          openLink.href = url;
          openLink.click();
        } catch (err) {
          info.append(el("div", "b2-review-error", errorMessage(err)));
        } finally {
          starting = false;
          openLink.textContent = "Open recording";
        }
      });
      const dlLink = el("a", "b2-review-link", "Download");
      dlLink.href = media.blobUrl;
      dlLink.download = media.filename;
      actions.append(openLink, dlLink);

      wrap.append(info, actions);
      recBody.replaceChildren(wrap);
    } catch (err) {
      if (isAbortError(err, signal) || seq !== recSeq) return;
      recBody.replaceChildren(el("div", "b2-review-error", errorMessage(err)));
    }
  }

  function populateSelect(
    select: HTMLSelectElement,
    files: string[],
    currentManual: string,
    reportDefault: string,
  ): void {
    select.replaceChildren();
    const def = el(
      "option",
      "",
      reportDefault ? `Report default (${baseName(reportDefault)})` : "None selected",
    );
    def.value = "";
    select.append(def);
    for (const file of files) {
      const opt = el("option", "", file);
      opt.value = file;
      select.append(opt);
    }
    select.value = files.includes(currentManual) ? currentManual : "";
  }

  function renderPicker(): void {
    const hasFiles = workspaceShots.length > 0 || workspaceRecs.length > 0;
    pickerCard.hidden = !hasFiles;
    if (!hasFiles) return;
    const entry = snapshots[selectedIndex];
    shotLabel.hidden = workspaceShots.length === 0;
    recLabel.hidden = workspaceRecs.length === 0;
    populateSelect(shotSelect, workspaceShots, manualShot, entry?.screenshotPath ?? "");
    populateSelect(recSelect, workspaceRecs, manualRec, entry?.recordingPath ?? "");
  }

  function renderHistory(): void {
    historyList.replaceChildren();
    historyCount.textContent =
      snapshots.length > 0 ? `${snapshots.length} ${snapshots.length === 1 ? "entry" : "entries"}` : "";
    if (snapshots.length === 0) {
      historyList.append(el("div", "b2-review-placeholder", "No report history yet."));
      return;
    }
    for (let i = 0; i < snapshots.length; i += 1) {
      const item = snapshots[i];
      if (!item) continue;
      const btn = el("button", "b2-review-history-item");
      btn.type = "button";
      btn.ariaPressed = String(i === selectedIndex);
      const top = el("div", "b2-row b2-review-history-top");
      top.append(el("strong", "", item.status));
      if (item.checkPassed === true) top.append(el("span", "b2-review-tag ok", "Pass"));
      else if (item.checkPassed === false) top.append(el("span", "b2-review-tag fail", "Fail"));
      if (item.screenshotPath) top.append(el("span", "b2-review-tag", "Img"));
      if (item.recordingPath) top.append(el("span", "b2-review-tag", "Vid"));
      if (item.playtestUrl) top.append(el("span", "b2-review-tag", "Play"));
      if (item.question) top.append(el("span", "b2-review-tag warn", "Question"));
      if (item.timestamp) top.append(el("small", "b2-review-time", formatTime(item.timestamp)));
      const snippet = el("span", "b2-review-history-summary", item.summary || "(No summary)");
      btn.append(top, snippet);
      btn.onclick = () => {
        if (selectedIndex === i) return;
        selectedIndex = i;
        manualShot = "";
        manualRec = "";
        renderSelected();
      };
      historyList.append(btn);
    }
  }

  function renderSelected(): void {
    const entry = snapshots[selectedIndex];
    if (!entry) {
      statusPill.textContent = "No report";
      statusPill.removeAttribute("data-state");
      checkPill.hidden = true;
      timeEl.textContent = "";
      summaryText.textContent =
        "No report entry available. You can still inspect workspace media below or send instructions.";
      questionBox.hidden = true;
      replyInput.placeholder = "Send feedback or ask for a screenshot, recording, or playtest link…";
      renderPlaytest(undefined);
    } else {
      statusPill.textContent = entry.status;
      statusPill.dataset.state = entry.status.toLowerCase();
      if (typeof entry.checkPassed === "boolean") {
        checkPill.hidden = false;
        checkPill.textContent = entry.checkPassed ? "Check passed" : "Check failed";
        checkPill.dataset.state = entry.checkPassed ? "pass" : "fail";
      } else {
        checkPill.hidden = true;
      }
      timeEl.textContent = formatTime(entry.timestamp);
      summaryText.textContent = entry.summary || "No summary provided.";
      if (entry.question) {
        questionBox.hidden = false;
        questionText.textContent = entry.question;
        replyInput.placeholder = "Answer the worker's question or request changes…";
      } else {
        questionBox.hidden = true;
        replyInput.placeholder = "Ask for changes or send follow-up notes…";
      }
      renderPlaytest(entry.playtestUrl);
    }

    renderHistory();
    renderPicker();
    void loadScreenshot(manualShot || entry?.screenshotPath || "");
    void loadRecording(manualRec || entry?.recordingPath || "");
  }

  async function refreshWorkspaceFiles(): Promise<void> {
    let files: string[] = [];
    try {
      const q = cwd ? `?cwd=${encodeURIComponent(cwd)}` : "";
      const data = await shell.apiFetch<WorkspaceFilesResponse>(`/api/workspace/files${q}`, { signal });
      if (Array.isArray(data?.files)) {
        files = data.files.filter((f) => !f.isDir).map((f) => f.path);
      }
    } catch {
      // The report still names its own media.
    }
    if (signal.aborted) return;

    const shots: string[] = [];
    const recs: string[] = [];
    for (const raw of files) {
      const cleaned = cleanLocalPath(raw);
      if (!cleaned) continue;
      const ext = fileExt(cleaned);
      if (Object.hasOwn(RASTER_EXTS, ext)) shots.push(cleaned);
      else if (Object.hasOwn(VIDEO_EXTS, ext)) recs.push(cleaned);
    }
    workspaceShots = shots;
    workspaceRecs = recs;
    if (manualShot && !workspaceShots.includes(manualShot)) manualShot = "";
    if (manualRec && !workspaceRecs.includes(manualRec)) manualRec = "";
    renderPicker();
  }

  async function refreshReport(): Promise<void> {
    const seq = ++reportSeq;
    refreshBtn.disabled = true;
    setBanner("");

    const filesTask = refreshWorkspaceFiles();

    try {
      const url = `/api/workspace/file?${workspaceQuery(cwd, reportPath)}`;
      const preview = await shell.apiFetch<FilePreviewResponse>(url, { signal });
      if (signal.aborted || seq !== reportSeq) return;
      if (!preview || typeof preview.content !== "string") {
        throw new Error("Report response did not include file content.");
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(preview.content);
      } catch {
        throw new Error(`Report file ${reportPath} contains invalid JSON.`);
      }
      const report = parseReport(parsed);
      if (!report) {
        throw new Error(`Report file ${reportPath} has an unexpected schema.`);
      }
      snapshots = buildSnapshots(report);
      if (selectedIndex >= snapshots.length) selectedIndex = 0;
      setBanner("");
    } catch (err) {
      if (isAbortError(err, signal) || seq !== reportSeq) return;
      snapshots = [];
      selectedIndex = 0;
      const msg = errorMessage(err);
      if (/404|not found/i.test(msg)) {
        setBanner(
          `No report found yet at ${reportPath}. Choose a workspace artifact below or ask the worker for a report.`,
          "info",
        );
      } else {
        setBanner(`Could not read ${reportPath}: ${msg}`, "error");
      }
    } finally {
      await filesTask;
      if (!signal.aborted && seq === reportSeq) {
        refreshBtn.disabled = false;
        renderSelected();
      }
    }
  }

  shotSelect.onchange = () => {
    manualShot = shotSelect.value;
    void loadScreenshot(manualShot || snapshots[selectedIndex]?.screenshotPath || "");
  };

  recSelect.onchange = () => {
    manualRec = recSelect.value;
    void loadRecording(manualRec || snapshots[selectedIndex]?.recordingPath || "");
  };

  refreshBtn.onclick = () => {
    void refreshReport();
  };

  async function submitReply(): Promise<void> {
    if (sending || signal.aborted) return;
    const text = replyInput.value.trim();
    if (!text) {
      replyFeedback.textContent = "Enter a message before sending.";
      replyInput.focus();
      return;
    }
    sending = true;
    sendBtn.disabled = true;
    replyInput.disabled = true;
    replyFeedback.textContent = "Sending…";
    try {
      await reply(text);
      if (signal.aborted) return;
      replyInput.value = "";
      replyFeedback.textContent = "Sent.";
    } catch (err) {
      if (signal.aborted) return;
      replyFeedback.textContent = `Failed to send: ${errorMessage(err)}`;
    } finally {
      sending = false;
      if (!signal.aborted) {
        sendBtn.disabled = false;
        replyInput.disabled = false;
      }
    }
  }

  replyForm.onsubmit = (ev) => {
    ev.preventDefault();
    void submitReply();
  };

  replyInput.addEventListener(
    "keydown",
    (ev) => {
      if ((ev.metaKey || ev.ctrlKey) && ev.key === "Enter") {
        ev.preventDefault();
        void submitReply();
      }
    },
    { signal },
  );

  if (!signal.aborted) {
    void refreshReport();
  }

  return root;
}

export const REVIEW_CSS = `
.b2-review {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  color: #163c36;
}
.b2-review-bar {
  justify-content: space-between;
  padding-bottom: 10px;
  border-bottom: 1px solid #c5cfc4;
}
.b2-review-meta,
.b2-review-actions {
  gap: 8px;
}
.b2-review-pill {
  display: inline-flex;
  align-items: center;
  padding: 3px 9px;
  border-radius: 999px;
  border: 1px solid #c5cfc4;
  background: #eff3eb;
  color: #163c36;
  font: 600 11px/1.2 ui-monospace, monospace;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.b2-review-pill[data-state="pass"] {
  background: #dcece2;
  border-color: #9ec5af;
  color: #0e5942;
}
.b2-review-pill[data-state="fail"],
.b2-review-pill[data-state="blocked"],
.b2-review-pill[data-state="error"] {
  background: #f5dfda;
  border-color: #d9a79d;
  color: #7c261c;
}
.b2-review-time {
  color: #526962;
  font-size: 11px;
}
.b2-review-banner {
  padding: 9px 12px;
  border-radius: 6px;
  border: 1px solid #c5cfc4;
  background: #eff3eb;
  color: #163c36;
  font-size: 13px;
  line-height: 1.45;
  overflow-wrap: anywhere;
}
.b2-review-banner[data-tone="error"] {
  background: #f5dfda;
  border-color: #d9a79d;
  color: #7c261c;
}
.b2-review-banner[data-tone="warn"] {
  background: #f6e8c8;
  border-color: #d8be85;
  color: #6b420b;
}
.b2-review-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(260px, 1fr);
  gap: 14px;
  align-items: start;
}
.b2-review-media,
.b2-review-info {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.b2-review-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border: 1px solid #c5cfc4;
  border-radius: 8px;
  background: #fffef9;
  min-width: 0;
}
.b2-review-card-head {
  justify-content: space-between;
  min-width: 0;
}
.b2-review-path {
  color: #526962;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 70%;
}
.b2-review-card-body {
  min-width: 0;
}
.b2-review-placeholder {
  padding: 16px 12px;
  border: 1px dashed #c5cfc4;
  border-radius: 6px;
  background: #faf9f2;
  color: #526962;
  font-size: 13px;
  text-align: center;
}
.b2-review-error {
  padding: 10px 12px;
  border: 1px solid #d9a79d;
  border-radius: 6px;
  background: #f5dfda;
  color: #7c261c;
  font-size: 13px;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
.b2-review-blocked {
  color: #7c261c;
  font-size: 12px;
  white-space: normal;
}
.b2-review-shot-wrap,
.b2-review-rec-wrap {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.b2-review-img {
  display: block;
  width: 100%;
  max-height: 46vh;
  object-fit: contain;
  border-radius: 6px;
  border: 1px solid #d5ddd2;
  background: #eef1e9;
}
.b2-review-rec-info {
  display: grid;
  gap: 3px;
  padding: 10px 12px;
  border-radius: 6px;
  background: #faf9f2;
  border: 1px solid #d5ddd2;
}
.b2-review-rec-info strong {
  font-size: 13px;
  overflow-wrap: anywhere;
}
.b2-review-rec-info small {
  white-space: normal;
  color: #526962;
}
.b2-review-media-foot {
  justify-content: flex-end;
  gap: 8px;
}
.b2-review-media-foot > small {
  margin-right: auto;
  color: #526962;
}
.b2-review-link {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  gap: 6px;
  min-height: 32px;
  padding: 6px 11px;
  border: 1px solid #c5cfc4;
  border-radius: 5px;
  background: #faf9f2;
  color: #163c36;
  font-size: 12px;
  font-weight: 550;
  line-height: 1.15;
  text-decoration: none;
  white-space: nowrap;
  transition: background 0.14s, color 0.14s;
}
.b2-review-link:hover {
  background: #e3ebdf;
  color: #123a33;
}
.b2-review-link.primary {
  background: #163c36;
  border-color: #163c36;
  color: #fffef2;
}
.b2-review-link.primary:hover {
  background: #206055;
  border-color: #206055;
  color: #fffef2;
}
.b2-review-link:focus-visible {
  outline: 2px solid #378178;
  outline-offset: 2px;
}
.b2-review-picker-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.b2-review-summary {
  font-size: 13px;
  line-height: 1.5;
  color: #163c36;
}
.b2-review-question {
  display: grid;
  gap: 4px;
  margin-bottom: 0;
  border: 1px solid #d8be85;
  border-radius: 6px;
  padding: 10px 12px;
  background: #f6e8c8;
}
.b2-review-question p {
  font-size: 13px;
  color: #163c36;
}
.b2-review-history {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 220px;
  overflow-y: auto;
  scrollbar-width: thin;
}
.b2 button.b2-review-history-item {
  display: flex;
  flex-shrink: 0;
  flex-direction: column;
  align-items: stretch;
  gap: 4px;
  width: 100%;
  padding: 8px 10px;
  text-align: left;
  white-space: normal;
  background: #faf9f2;
  border: 1px solid #d5ddd2;
  border-radius: 6px;
}
.b2-review-history-item[aria-pressed="true"] {
  background: #dce9df;
  border-color: #163c36;
}
.b2-review-history-top {
  gap: 6px;
  width: 100%;
}
.b2-review-history-top > small {
  margin-left: auto;
}
.b2-review-history-summary {
  overflow-wrap: anywhere;
  font-size: 12px;
  font-weight: 400;
  color: #35504a;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.b2-review-tag {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 4px;
  background: #e7ece3;
  color: #163c36;
  font: 600 10px/1.3 ui-monospace, monospace;
  text-transform: uppercase;
}
.b2-review-tag.ok {
  background: #dcece2;
  color: #0e5942;
}
.b2-review-tag.fail {
  background: #f5dfda;
  color: #7c261c;
}
.b2-review-tag.warn {
  background: #f6e8c8;
  color: #6b420b;
}
.b2-review-reply {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.b2-review-reply textarea {
  min-height: 76px;
}
.b2-review-reply-row {
  justify-content: space-between;
}
.b2-review-feedback {
  color: #526962;
  white-space: normal;
}
@media (max-width: 780px) {
  .b2-review-grid,
  .b2-review-picker-fields {
    grid-template-columns: minmax(0, 1fr);
  }
}
`;
