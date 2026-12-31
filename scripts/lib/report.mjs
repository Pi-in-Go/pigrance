import { execFileSync } from "node:child_process";

// File a desk report through the studio's own extension, so every report has one format.
// One command on stdin, then EOF: no model or API key is needed.
export function publish(report) {
  const message = "/studio-publish " + JSON.stringify(report);
  const output = execFileSync(
    "pig-lumon",
    ["--offline", "--no-session", "--mode", "rpc", "--model", "stencil/deepseek/deepseek-v4.1-flash"],
    {
      encoding: "utf8",
      input: JSON.stringify({ id: "report", type: "prompt", message }) + "\n",
      timeout: 15000,
    },
  );
  const response = output
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line))
    .find((m) => m.type === "response" && m.id === "report");
  if (!response?.success || response.data?.disposition !== "handled")
    throw new Error(response?.error || "The studio did not accept this report.");
}
