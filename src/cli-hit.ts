import { hitRuleSchema, type HitRule, ownValueAt } from './contracts/call-first.js';

/** `o11 first` found no hit, or `o11 call --hit` succeeded and missed. 1 is an error; 2 a failed, pending or held call. */
export const noHitExitCode = 3;

const hitUsage = '--hit takes a field path such as people[0].id or [0].name, or JSON such as \'{"path":"data.email","contains":"@"}\'. o11 providers prints a ready rule for each tool.';
/**
 * `--hit people[0].id` (the field has a value), or JSON for a condition or a list of them. A path may start with an
 * index, as [0].email or [0] alone, which would otherwise read as a JSON list. Text that opens like JSON ({, " or a
 * list) must be JSON: taking a mistyped rule as a path would read every result as a miss and pay for the next step.
 */
/** The first problem in a refused rule, in words: the schema's own message with where it is. */
function hitRuleProblem(error: { issues: readonly { message: string; path: readonly PropertyKey[]; code?: string; keys?: readonly string[] }[] }) {
  // A union reports one issue per branch; the most specific one names a key, an unknown key or a path.
  const issues = error.issues.flatMap(issue => "errors" in issue && Array.isArray((issue as { errors?: unknown }).errors)
    ? ((issue as unknown as { errors: (typeof error.issues)[number][][] }).errors.flat()) : [issue]);
  const pick = issues.find(issue => issue.code === "unrecognized_keys") ?? issues.find(issue => /field path|exists: false/.test(issue.message))
    ?? issues.find(issue => issue.path.length) ?? issues[0];
  if (!pick) return "is not a hit rule";
  if (pick.code === "unrecognized_keys") return `has an unknown key ${(pick.keys ?? []).join(", ")}: use path, equals, in, contains, minItems or exists`;
  return `${pick.path.length ? `${pick.path.map(String).join(".")}: ` : ""}${pick.message.replace(/[.\s]+$/, "")}`;
}

export function hitRuleArgument(value: string | undefined): HitRule {
  if (!value || value.startsWith('--')) throw new Error(hitUsage);
  let rule: unknown = value;
  if (/^\s*[\[{"]/.test(value) && !/^\[\d+\](?:$|[.\[])/.test(value)) {
    try { rule = JSON.parse(value); } catch { throw new Error(`--hit is not valid JSON. ${hitUsage}`); }
  }
  const parsed = hitRuleSchema.safeParse(rule);
  // Name what is wrong (an expression for a path, exists:false beside equals, a misspelled key), then the usage.
  if (!parsed.success) throw new Error(`--hit ${hitRuleProblem(parsed.error)}. ${hitUsage}`);
  return parsed.data;
}

/**
 * The value at the rule's path, when the rule is one path or one condition: what a script reads as `.hitValue`.
 * Undefined for a list of conditions, a rule that looks for an absent field, or a value too large to print inline.
 */
export function hitValue(result: unknown, rule: HitRule | undefined): unknown {
  if (rule === undefined || Array.isArray(rule) || typeof rule === 'object' && rule.exists === false) return undefined;
  let value: unknown;
  try { value = ownValueAt(result, typeof rule === 'string' ? rule : rule.path); } catch { return undefined; }
  return value === undefined || value === null || JSON.stringify(value).length > 4_096 ? undefined : value;
}

/** Micros as dollars for a stderr line: $0.0049, $1.25, $0. */
export function usd(micros: string | null | undefined) {
  if (!micros || !/^\d{1,18}$/.test(micros)) return '$0';
  const value = BigInt(micros), cents = value % 10_000n === 0n;
  const fraction = (value % 1_000_000n).toString().padStart(6, '0');
  return `$${value / 1_000_000n}${value === 0n ? '' : `.${cents ? fraction.slice(0, 2) : fraction.replace(/0+$/, '')}`}`;
}
