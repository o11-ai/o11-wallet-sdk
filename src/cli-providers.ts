import { providersSchema, type ProvidersResult } from './contracts/call-first.js';

const usage = 'Use o11 providers CAPABILITY [--sort tool|price|hit_rate|speed] or o11 providers --query "WORDS"';

/** `o11 providers people.email.find --sort price`, or `--query "find a work email"` to list matching capabilities. */
export function providersArguments(values: string[]) {
  const input: { capability?: string; query?: string; sort?: string } = {};
  for (let index = 0; index < values.length; index++) {
    const flag = values[index]!;
    const name = flag === '--query' || flag === '-q' ? 'query' : flag === '--sort' ? 'sort' : flag.startsWith('-') ? undefined : 'capability';
    if (!name) throw new Error(`Unknown providers flag: ${flag}. ${usage}`);
    const value = name === 'capability' ? flag : values[++index];
    if (input[name] !== undefined || !value || value.startsWith('--')) throw new Error(usage);
    input[name] = value;
  }
  // A capability lists its provider tools and --query lists capabilities: two different answers, so never both.
  if (input.capability && input.query) throw new Error(`Send a capability or --query, not both: --query finds capability ids, and a capability id lists its tools. ${usage}`);
  const parsed = providersSchema.safeParse(input);
  if (!parsed.success) throw new Error(usage);
  return parsed.data;
}

const percent = (value: number | null | undefined) => value == null ? '-' : `${Math.round(value * 100)}%`;
const number = (value: number | null | undefined, unit = '') => value == null ? '-' : `${Math.round(value * 10) / 10}${unit}`;

/** A row's ready rule as one --hit argument: a bare path, or compact JSON to paste inside single quotes. */
const hitArgument = (row: NonNullable<ProvidersResult['providers']>[number]) =>
  row.hit === undefined ? row.hitPath ?? '-' : typeof row.hit === 'string' ? row.hit : JSON.stringify(row.hit);

/** For a terminal: one row per provider tool. Scripts and agents get the JSON. */
export function providersTable(result: ProvidersResult) {
  const rows = result.providers?.length
    ? [['TOOL', 'PRICE', 'BILLS MISS', 'HIT RATE', 'MEDIAN', 'CALLS', 'LAST OK', 'AVAILABLE', 'ACCEPTS', 'HIT RULE'],
      ...result.providers.map(row => [row.toolId, row.billing ?? row.priceText ?? '-', row.billsMiss === undefined ? '-' : row.billsMiss === null ? 'unknown' : row.billsMiss ? 'yes' : 'no',
        percent(row.hitRate), number(row.medianSeconds, ' s'), number(row.calls), number(row.daysSinceLastSuccess, ' d ago'),
        row.available ? 'yes' : `no${row.unavailableReason ? ` (${row.unavailableReason})` : ''}`, [...row.accepts ?? [], ...Object.entries(row.fixed ?? {}).map(([name, value]) => `${name}=${JSON.stringify(value)}`)].join(', ') || '-', hitArgument(row)])]
    : [['CAPABILITY', 'PROVIDERS', 'DESCRIPTION'],
      ...(result.capabilities ?? []).map(row => [row.capability, String(row.providers), row.description ?? ''])];
  const widths = rows[0]!.map((_, column) => Math.max(...rows.map(row => row[column]!.length)));
  return [...(result.capability ? [result.capability] : []),
    ...rows.map(row => row.map((cell, column) => column === row.length - 1 ? cell : cell.padEnd(widths[column]!)).join('  ')),
    ...(result.providers ?? []).flatMap(row => row.priceNotice ? [`${row.toolId}: ${row.priceNotice}`] : []),
    ...(result.providers ?? []).flatMap(row => row.hitNote ? [`${row.toolId}: ${row.hitNote}`] : []),
    ...(result.note ? [result.note] : [])].join('\n');
}
