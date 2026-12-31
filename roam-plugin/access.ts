import { store } from "./store";

// Which models each coworker may use: whole providers as "provider/*", or single models. No rule means all.
// Only the owner can change the rules, and the owner's window checks them before it starts any work.
export const EVERYONE = "everyone";
const prefix = "access:";

export const providerOf = (model: string) => model.split("/")[0];

export function ownRule(person: string): string[] | undefined {
  const rule = store.get(prefix + person);
  return Array.isArray(rule) ? rule.filter((entry) => typeof entry === "string") : undefined;
}
export function setRule(person: string, rule: string[] | undefined) {
  store.set(prefix + person, rule);
}
const ruleFor = (person: string) => ownRule(person) ?? ownRule(EVERYONE);
export const matches = (rule: string[] | undefined, model: string) =>
  !rule || rule.includes(model) || rule.includes(providerOf(model) + "/*");
export const mayUse = (person: string, model: string) => matches(ruleFor(person), model);

export function describe(rule: string[] | undefined) {
  if (!rule) return "All models";
  if (!rule.length) return "No models";
  const whole = rule.filter((entry) => entry.endsWith("/*")).map(providerOf);
  const single = rule.length - whole.length;
  return [
    ...whole.map((p) => `All of ${p}`),
    ...(single ? [`${single} model${single === 1 ? "" : "s"}`] : []),
  ].join(", ");
}
