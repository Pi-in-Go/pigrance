import { access, constants } from "node:fs/promises";
import { delimiter, join } from "node:path";

export const quote = (text) => "'" + text.replaceAll("'", "'\\''") + "'";
const runs = (path) =>
  access(path, constants.X_OK).then(
    () => true,
    () => false,
  );
// Where a program is, or "".
export async function which(name) {
  if (name.includes("/")) return (await runs(name)) ? name : "";
  for (const dir of (process.env.PATH ?? "").split(delimiter))
    if (dir && (await runs(join(dir, name)))) return join(dir, name);
  return "";
}
