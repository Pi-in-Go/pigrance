import { mkdir, readFile, rename, writeFile } from "node:fs/promises";

const dir = ".lumon/reports",
  KEEP = 25;
const optional = ["screenshotPath", "recordingPath", "playtestUrl", "question"];
const words = (value) => (typeof value === "string" ? value.trim() : "");
// The same name as reportFile() in src/people.ts gives a desk.
const slug = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "worker";

// File a desk report, which the desk's monitor shows. Earlier ones stay in its history.
export async function publish(report) {
  const agentName = words(report.agentName),
    role = words(report.role),
    summary = words(report.summary);
  if (!agentName || !role || !summary) throw new Error("agentName, role and summary are required.");
  const status = ["working", "blocked", "review", "done"].includes(report.status) ? report.status : "working";
  const now = new Date().toISOString();
  const entry = { status, summary };
  for (const key of optional) if (words(report[key])) entry[key] = words(report[key]);
  if (typeof report.checkPassed === "boolean") entry.checkPassed = report.checkPassed;
  // What a tester found: [{who: "the name of whoever should fix it", text}].
  if (Array.isArray(report.bugs))
    entry.bugs = report.bugs
      .filter((b) => words(b?.text))
      .slice(0, 6)
      .map((b) => ({ who: words(b.who), text: words(b.text).slice(0, 900) }));
  await mkdir(dir, { recursive: true });
  const file = `${dir}/${slug(agentName)}.json`;
  let before = {};
  try {
    before = JSON.parse(await readFile(file, "utf8"));
  } catch {
    // The first report of this desk.
  }
  const next = {
    agentName,
    role,
    studio: words(report.studio) || before.studio,
    ...entry,
    updatedAt: now,
    history: [...(before.history ?? []), { ...entry, timestamp: now }].slice(-KEEP),
  };
  await writeFile(`${file}.${process.pid}`, JSON.stringify(next, null, 2) + "\n");
  await rename(`${file}.${process.pid}`, file);
}
