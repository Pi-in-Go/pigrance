import { homedir } from "node:os";
import { join } from "node:path";

// What belongs to this computer and not to one project. Kept out of the plugin's folder, where Roam would take a
// change for a new version of the plugin.
export const state = join(process.env.XDG_STATE_HOME || join(homedir(), ".local/state"), "pigrance");
export const agentDir = process.env.PIG_CODING_AGENT_DIR || join(homedir(), ".pig/agent");
