import { store } from "./store";

// Which models each coworker may use: whole providers as "provider/*", or single models. No rule for
// somebody means the rule for everyone else. Until the owner has made that one, coworkers can use no model: the
// models run on the owner's accounts. Only the owner can change the rules, and the owner's window checks them before it starts any work.
export const EVERYONE = "everyone";
const prefix = "access:";
// Another vendor's agent works on the owner's account there. A rule names it as if it were a model of this provider.
export const AGENTS = "agent";
export const agentRule = (harness: string) => `${AGENTS}/${harness}`;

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
  Boolean(rule?.includes(model) || rule?.includes(providerOf(model) + "/*"));
export const mayUse = (person: string, model: string) => matches(ruleFor(person), model);

export function describe(rule: string[] | undefined) {
  if (!rule?.length) return "No models";
  const count = (n: number, what: string) => (n ? [`${n} ${what}${n === 1 ? "" : "s"}`] : []);
  const [agents, models] = [true, false].map((own) => rule.filter((e) => (providerOf(e) === AGENTS) === own));
  const whole = models.filter((entry) => entry.endsWith("/*")).map(providerOf);
  return [
    ...whole.map((p) => `All of ${p}`),
    ...count(models.length - whole.length, "model"),
    ...(agents.includes(AGENTS + "/*") ? ["All other agents"] : count(agents.length, "agent")),
  ].join(", ");
}
