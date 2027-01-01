import { store } from "./store";

const names =
  "Ada Alma Anders Arlo Astrid Basil Beck Bea Cato Cleo Clyde Cora Dov Edda Elio Enzo Etta Ezra Faye Fern Finn Flora Gus Greta Hank Hazel Hugo Ida Ines Iris Ivo Jonas June Juno Kai Kit Lars Leo Lena Lotte Mabel Mara Milo Mina Nadia Nell Nico Nora Odell Olive Opal Oscar Otis Pearl Penn Petra Quinn Rafa Remy Rhea Rosa Rufus Sage Sol Stellan Tess Theo Tilda Tove Uma Vera Vic Wes Wilma Wren Xan Yara Zeke Zora".split(
    " ",
  );

// The person walking the floor. Workers know them by this name.
export function director() {
  const name = store.get("director");
  return typeof name === "string" && name ? name : "Hamson";
}

export const personOf = (title?: string) => (title || "Worker").split(/ [—-] /)[0].trim();

// Reports are filed by name, so two workers in one studio never share one.
export function freshNames(count: number, taken: string[]) {
  const used = new Set([director(), ...taken].map(reportFile));
  const free = names.filter((name) => !used.has(reportFile(name)));
  for (let n = 2; free.length < count; n++)
    free.push(...names.map((name) => `${name} ${n}`).filter((name) => !used.has(reportFile(name))));
  return Array.from({ length: count }, () => free.splice(Math.floor(Math.random() * free.length), 1)[0]);
}

// Where a worker's desk reports lie. The same name as in commands/lib/report.mjs.
export function reportFile(name: string) {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `.lumon/reports/${slug || "worker"}.json`;
}
