import { publicOperationSchemas, serviceOperationSchemas } from './contracts/public-api.js';

/**
 * `o11 items`: what this card owns (inboxes, numbers, sandboxes, subscriptions, orders), with its notes. The same
 * item tools an MCP agent has; `resources`, `events`, `release`, `retry` and `configure-service` keep working.
 */
type ItemOperation = 'list_items' | 'get_item' | 'list_item_events' | 'end_item' | 'retry_item' | 'configure_item' | 'add_note';
type Flags = Map<string, string | true>;
type Action = { operation: ItemOperation; usage: string; id: boolean; text?: true; build: (flags: Flags, text: string) => Record<string, unknown> };
const count = (value: string | true | undefined) => value === undefined ? undefined : Number(value);

const actions: Record<string, Action> = {
  list: { operation: 'list_items', usage: 'list [--provider P] [--type TYPE] [--state active|ending|ended|attention] [--limit 1-100] [--cursor CURSOR]', id: false,
    build: flags => ({ provider: flags.get('--provider'), itemType: flags.get('--type'), state: flags.get('--state'), limit: count(flags.get('--limit')), cursor: flags.get('--cursor') }) },
  get: { operation: 'get_item', usage: 'get ID', id: true, build: () => ({}) },
  events: { operation: 'list_item_events', usage: 'events ID [--limit 1-100] [--cursor CURSOR]', id: true,
    build: flags => ({ limit: count(flags.get('--limit')), cursor: flags.get('--cursor') }) },
  note: { operation: 'add_note', usage: 'note ID TEXT [--pinned]', id: true, text: true, build: (flags, text) => ({ text, pinned: flags.has('--pinned') }) },
  configure: { operation: 'configure_item', usage: 'configure ID --auto-renew on|off --max-period-micros MICROS [--incoming-micros MICROS]', id: true,
    build: flags => ({ autoRenew: flags.get('--auto-renew') === 'on' ? true : flags.get('--auto-renew') === 'off' ? false : undefined,
      maxPeriodChargeMicros: flags.get('--max-period-micros'), inboundInvocationLimitMicros: flags.get('--incoming-micros') }) },
  retry: { operation: 'retry_item', usage: 'retry ID', id: true, build: () => ({}) },
  end: { operation: 'end_item', usage: 'end ID --confirm', id: true, build: () => ({}) },
};
const switches = new Set(['--pinned', '--confirm']);

export const itemsHelp = `${Object.values(actions).map(action => `  ${action.usage}`).join('\n')}
  list also filters by --type with --provider. get shows notes, pinned first; everyone in the workspace can read them.
  end stops renewals and can stop the provider's service. Add --dry-run to a change to see it without sending it.`;

export function itemsArguments(args: readonly string[]): { operation: ItemOperation; input: Record<string, unknown> } {
  const name = args[0] ?? 'list', action = Object.hasOwn(actions, name) ? actions[name]! : undefined;
  if (!action) throw new Error(`Use o11 items ${Object.keys(actions).join('|')}`);
  const wrong = () => new Error(`Use o11 items ${action.usage}`);
  const allowed = new Set(action.usage.match(/--[a-z-]+/g)), flags: Flags = new Map(), words: string[] = [];
  for (let index = 1; index < args.length; index++) {
    const arg = args[index]!;
    if (!arg.startsWith('--')) { words.push(arg); continue; }
    if (!allowed.has(arg) || flags.has(arg)) throw wrong();
    if (switches.has(arg)) { flags.set(arg, true); continue; }
    const value = args[++index];
    if (value === undefined || value.startsWith('--')) throw wrong();
    flags.set(arg, value);
  }
  const [id, ...text] = action.id ? words : [undefined, ...words];
  if (action.id && !id || (action.text ? !text.length : text.length)) throw wrong();
  if (name === 'end' && !flags.has('--confirm')) throw new Error('Ending an item can stop the service for good. Ask the person first, then use o11 items end ID --confirm.');
  const input = Object.fromEntries(Object.entries({ ...(id ? { id } : {}), ...action.build(flags, text.join(' ')) }).filter(([, value]) => value !== undefined));
  serviceOperationSchemas[action.operation].parse(input);
  return { operation: action.operation, input };
}

/** `o11 retry-file CALL_ID FILE_ID`: the file's id is result.media[].id in `o11 status`, where retryable is true. */
export function retryFileArguments(args: string[]) {
  const [id, mediaId, ...extra] = args;
  const input = publicOperationSchemas.retry_file.safeParse({ id, mediaId });
  if (extra.length || !input.success) throw new Error('Use o11 retry-file CALL_ID FILE_ID. o11 status CALL_ID lists files in result.media with their id and retryable.');
  return input.data;
}
/** `o11 request-tool NAME`: asks o11 to add a tool the catalog lacks, as the catalog's own request form does. */
export function requestToolArguments(args: readonly string[]) {
  const usage = () => new Error('Use o11 request-tool NAME [--website URL] [--use-case TEXT]');
  const words: string[] = [], values: { website?: string; useCase?: string } = {};
  for (let index = 0; index < args.length; index++) {
    const arg = args[index]!;
    if (!arg.startsWith('--')) { words.push(arg); continue; }
    const name = arg === '--website' ? 'website' : arg === '--use-case' ? 'useCase' : undefined, value = args[++index];
    if (!name || values[name] !== undefined || !value || value.startsWith('--')) throw usage();
    values[name] = value;
  }
  if (!words.length) throw usage();
  return { name: words.join(' '), ...values };
}
