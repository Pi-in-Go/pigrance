import { access, constants } from "node:fs/promises";
import { delimiter, join } from "node:path";

export const quote = (text) => "'" + text.replaceAll("'", "'\\''") + "'";
export async function onPath(name) {
  for (const dir of (process.env.PATH ?? "").split(delimiter))
    if (
      dir &&
      (await access(join(dir, name), constants.X_OK).then(
        () => true,
        () => false,
      ))
    )
      return true;
  return false;
}
