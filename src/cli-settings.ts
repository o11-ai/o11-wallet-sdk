import { readFile } from 'node:fs/promises';
import { settingsOperationSchemas, type SettingsOperation } from './contracts/settings.js';

export const settingsUsage = 'Use o11 settings [security | oauth-apps [PROVIDER]] | name NAME | picture NUMBER | username NAME | email TOPIC on|off | '
  + 'balance-alert on|off --threshold MICROS [--wallet ID] | tool TOOL_ID on|off | tool TOOL_ID --defaults FILE|- | '
  + 'delivery NAME --details FILE|- [--id ID] [--wallet ID] | appeal RESTRICTION_ID MESSAGE | developer on|off | developer-everyone on|off';

/** A JSON file (or - for stdin) read into one field before the input is checked. */
type SettingsCommand = { operation: SettingsOperation; input: Record<string, unknown>; file?: { field: 'defaults' | 'details'; path: string } };

function flags(rest: string[], allowed: string[]) {
  const values: Record<string, string> = {}, positionals: string[] = [];
  for (let index = 0; index < rest.length; index++) {
    const arg = rest[index]!;
    if (!arg.startsWith('--')) { positionals.push(arg); continue; }
    const value = rest[++index];
    if (!allowed.includes(arg) || value === undefined || value.startsWith('--') || arg in values) throw new Error(settingsUsage);
    values[arg] = value;
  }
  return { values, positionals };
}
const onOff = (value: string | undefined) => {
  if (value !== 'on' && value !== 'off') throw new Error(settingsUsage);
  return value === 'on';
};

/** `o11 settings`: read your settings, or change them with Manage settings (settings.ts in tool-contracts). */
export function settingsArguments(args: string[]): SettingsCommand {
  const [action, ...rest] = args;
  const check = (operation: SettingsOperation, input: Record<string, unknown>, file?: SettingsCommand['file']): SettingsCommand => {
    // A file-backed field is checked with the rest once it is read.
    if (!file) settingsOperationSchemas[operation].parse(input);
    return { operation, input, ...(file ? { file } : {}) };
  };
  const none = () => { if (rest.length) throw new Error(settingsUsage); };
  // Only balance-alert, tool and delivery take flags; anywhere else a flag is a mistake, never part of a name or message.
  if (!['balance-alert', 'tool', 'delivery'].includes(action ?? '') && rest.some(arg => arg.startsWith('--'))) throw new Error(settingsUsage);
  switch (action) {
    case undefined: return check('get_settings', {});
    case 'security': none(); return check('security_links', {});
    case 'oauth-apps': if (rest.length > 1) throw new Error(settingsUsage); return check('oauth_apps', rest[0] ? { provider: rest[0] } : {});
    case 'name': if (!rest.length) throw new Error(settingsUsage); return check('update_profile', { name: rest.join(' ') });
    case 'picture': if (rest.length !== 1 || !/^\d{1,4}$/.test(rest[0]!)) throw new Error(settingsUsage); return check('update_profile', { picture: Number(rest[0]) });
    case 'username': if (rest.length !== 1) throw new Error(settingsUsage); return check('update_profile', { username: rest[0] });
    case 'email': if (rest.length !== 2) throw new Error(settingsUsage); return check('update_notifications', { topics: { [rest[0]!]: onOff(rest[1]) } });
    case 'balance-alert': {
      const { values, positionals } = flags(rest, ['--threshold', '--wallet']);
      if (positionals.length !== 1 || !values['--threshold']) throw new Error(settingsUsage);
      return check('update_notifications', { balanceAlert: { enabled: onOff(positionals[0]), thresholdMicros: values['--threshold'],
        ...(values['--wallet'] ? { walletId: values['--wallet'] } : {}) } });
    }
    case 'tool': {
      const { values, positionals } = flags(rest, ['--defaults']);
      const [toolId, state, ...extra] = positionals;
      if (!toolId || extra.length || (state === undefined) === (values['--defaults'] === undefined)) throw new Error(settingsUsage);
      return state !== undefined ? check('update_tool_settings', { toolId, enabled: onOff(state) })
        : check('update_tool_settings', { toolId }, { field: 'defaults', path: values['--defaults']! });
    }
    case 'delivery': {
      const { values, positionals } = flags(rest, ['--details', '--id', '--wallet']);
      if (!positionals.length || !values['--details']) throw new Error(settingsUsage);
      return check('save_delivery_profile', { name: positionals.join(' '), ...(values['--id'] ? { id: values['--id'] } : {}),
        ...(values['--wallet'] ? { walletId: values['--wallet'] } : {}) }, { field: 'details', path: values['--details'] });
    }
    case 'developer': if (rest.length !== 1) throw new Error(settingsUsage); return check('update_developer_mode', { enabled: onOff(rest[0]) });
    case 'developer-everyone': if (rest.length !== 1) throw new Error(settingsUsage); return check('update_developer_mode', { everyone: onOff(rest[0]) });
    case 'appeal': {
      const [id, ...message] = rest;
      if (!id || !message.length) throw new Error(settingsUsage);
      return check('appeal_restriction', { id, message: message.join(' ') });
    }
  }
  throw new Error(settingsUsage);
}

type SettingsClient = { settingsOperation(operation: SettingsOperation, input: Record<string, unknown>): Promise<Record<string, unknown>> };
/** Runs `o11 settings`. A JSON file is read from a path or stdin, never from an argument. */
export async function runSettings(client: SettingsClient, args: string[]) {
  const command = settingsArguments(args);
  const input = { ...command.input };
  if (command.file) {
    const text = command.file.path === '-' ? await Bun.stdin.text() : await readFile(command.file.path, 'utf8');
    const parsed: unknown = JSON.parse(text);
    input[command.file.field] = parsed;
  }
  return client.settingsOperation(command.operation, input);
}
