import { billingReadOperations } from './contracts/billing.js';
import { reportOperationSchemas } from './contracts/reports.js';
import { settingsOperationSchemas, settingsWriteOperations } from './contracts/settings.js';
import { teamReadOperations } from './contracts/team.js';

/**
 * Operations that change nothing, so --dry-run still sends them. An operation missing here is treated as a change and
 * is never sent, so a new one is safe before it is added.
 */
const readOperations = new Set<string>([
  ...billingReadOperations, ...teamReadOperations,
  ...Object.keys(settingsOperationSchemas).filter(name => !settingsWriteOperations.has(name)),
  ...Object.keys(reportOperationSchemas).filter(name => name.startsWith('get_') || name.startsWith('list_')),
  'connection_permissions', 'api_keys', 'card_usage', 'cards', 'connections', 'get_configuration', 'balance', 'topup_limits', 'topup_status',
  'search_products', 'get_purchase_price', 'get_purchase', 'list_purchases', 'search_listings', 'list_reviews',
  'find_tools', 'search_tools', 'inspect', 'providers', 'quote', 'get_invocation', 'list_invocations', 'get_run',
  'resources', 'list_resources', 'get_resource', 'list_resource_events', 'resource_events', 'list_items', 'get_item', 'list_item_events',
]);
export const changesSomething = (operation: string) => !readOperations.has(operation);

/** Key fields and files never print, whatever the operation calls them. */
const hidden = /credential|secret|password|token|apikey|api_key/i;
const shown = (value: unknown): unknown => typeof value === 'string' && value.length > 2000 ? `[${value.length} characters]` : Array.isArray(value) ? value.map(shown)
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, hidden.test(key) ? '[hidden]' : shown(entry)])) : value;

export type DryRunPreview = { dryRun: true; sent: false; operation: string; input: unknown; next: string };
/** Thrown in place of the first change a --dry-run command would send. The input already passed the CLI's own checks. */
export class DryRunStop extends Error {
  readonly preview: DryRunPreview;
  constructor(operation: string, input: unknown) {
    super('Dry run: nothing was sent.');
    this.name = 'DryRunStop';
    this.preview = { dryRun: true, sent: false, operation, input: shown(input),
      next: 'Nothing changed. o11 checks permissions and limits when it is sent. Run it again without --dry-run to send it.' };
  }
}

/** Commands wrap failures with their retry IDs, so the stop is found through `cause`. */
export function dryRunStop(error: unknown): DryRunStop | undefined {
  for (let current = error, depth = 0; current instanceof Error && depth < 5; current = current.cause, depth++)
    if (current instanceof DryRunStop) return current;
  return undefined;
}

/** Commands that take --dry-run. Selling and reports read their own arguments. */
const dryRunCommands = new Set(['create-card', 'update-card', 'create-api-key', 'revoke-api-key', 'create-backend-key', 'topup', 'accounts', 'settings',
  'billing', 'team', 'purchases', 'items', 'resources', 'release', 'retry', 'configure-service', 'cancel', 'rate', 'review', 'report-info', 'request-tool', 'retry-file', 'kit', 'ostack']);
const paidCommands = new Set(['call', 'first', 'batch', 'invoke', 'avatar']);
const reportCommands = new Set(['report', 'feedback']);
/** Sandbox actions whose words can be a command or a prompt, where --dry-run may belong to that text. */
const sandboxText = new Set(['exec', 'user-exec', 'agent', 'prompt', 'steer', 'run', 'claude', 'codex', 'ssh']);

/** Takes --dry-run out of a command's own arguments, or refuses where it could not be honored. */
export function takeDryRun(command: string | undefined, args: string[]): { args: string[]; dryRun: boolean } {
  const end = args.indexOf('--'), own = end < 0 ? args : args.slice(0, end);
  if (!command || !own.includes('--dry-run')) return { args, dryRun: false };
  if (paidCommands.has(command))
    throw new Error(`${command} has no --dry-run. Nothing was sent. Use o11 quote TOOL_ID with the same input for its price and checks without running it.`);
  if (reportCommands.has(command))
    throw new Error(`${command} has no --dry-run. Nothing was sent. Leave the flag out to file it, or put the text in quotes to mention the flag.`);
  if (command === 'sandbox' && !sandboxText.has(own[0] ?? ''))
    throw new Error('sandbox has no --dry-run. Nothing was sent. Use o11 sandbox sizes for prices.');
  // `kit setup import --dry-run` is that command's own flag.
  if (!dryRunCommands.has(command) || (command === 'kit' || command === 'ostack') && own[0] === 'setup' && own[1] === 'import') return { args, dryRun: false };
  return { args: [...own.filter(value => value !== '--dry-run'), ...(end < 0 ? [] : args.slice(end))], dryRun: true };
}
