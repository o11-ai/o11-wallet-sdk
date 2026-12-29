/**
 * Dashboard actions the o11 CLI never does itself, each with why, the exact page and the command that reads the result.
 * The rules live in the wallet backend (modules/access, billing-agent, team, settings-agent): an agent never raises its
 * own limits, grants itself permissions, handles a payment card or secret, or changes how a person signs in.
 * apps/o11-wallet-backend/test/dashboard-cli-parity.test.ts fails when a dashboard action is neither here nor a command.
 */
export type BrowserOnlyAction = {
  title: string;
  why: string;
  /** The page, with {id} where the optional ID goes. */
  path: string;
  /** Used without an ID, when `path` needs one. */
  index?: string;
  /** What ID the link takes. */
  id?: string;
  /** Reads the state the page changes; null when a connection cannot see it. */
  read: string | null;
  /** The command that makes this link itself, when one exists. */
  command?: string;
};

export const browserOnlyActions = {
  'connection-permissions': { title: 'Create a connection, or raise its permissions, wallets or card limits', id: 'CONNECTION_ID',
    why: 'An agent must not grant itself permissions or spending.', path: '/connect/keys?edit={id}', index: '/connect/keys',
    read: 'o11 permissions', command: 'o11 team request PERMISSION' },
  'connection-keys': { title: "Show or replace a connection's key", why: 'The page shows a secret to the signed-in person only.', path: '/connect/keys', read: 'o11 team agents' },
  'backend-keys': { title: "Show or change a backend key's secret or limits", why: 'The page shows a secret and sets spending limits. o11 create-backend-key makes one within your limits.', path: '/developers', read: 'o11 permissions' },
  'payment-method': { title: 'Add a saved payment card', why: 'Card details go only to Stripe.', path: '/billing', read: 'o11 billing methods', command: 'o11 billing add-method' },
  'card-limits': { title: "Raise a card's limit or loosen its controls", why: 'An agent changes a card only within what the person already approved.', path: '/wallet', read: 'o11 cards',
    command: 'o11 billing request-increase USD' },
  allowances: { title: 'Create a shared allowance, raise or resume one, or choose who may use it', id: 'WALLET_ID',
    why: 'These add spending or access, so a person decides. o11 billing lower-allowance lowers, pauses or closes one.', path: '/wallet?walletId={id}&budgets=true', index: '/wallet?budgets=true', read: 'o11 billing allowances' },
  approvals: { title: 'Approve or refuse a call held for approval', why: 'The approval exists so a person decides, not the agent that asked.', path: '/wallet', read: 'o11 history --state awaiting_approval' },
  agents: { title: 'Resume, reopen or reassign an agent that holds cards', why: 'These give an agent spending or access back, so a person decides. o11 team pause-agent and close-agent stop one.', path: '/wallet', read: 'o11 team agents' },
  'sign-in': { title: 'Change the password, email or sign-in methods, or delete the account', why: 'o11 never changes how a person signs in for an agent.', path: '/forgot-password', read: 'o11 settings', command: 'o11 settings security' },
  'oauth-app': { title: "Add your own OAuth app for a provider", why: 'It needs the app\'s client secret, which only the person enters.', path: '/wallet/marketplace/accounts', read: 'o11 settings oauth-apps' },
  'account-secrets': { title: 'Sign in to a provider or type its key', why: 'The person signs in or pastes the key on the page, so it never passes through an agent.', path: '/wallet/marketplace/accounts', read: 'o11 connections',
    command: 'o11 accounts connect PROVIDER' },
  'domain-access': { title: 'Let a company email domain join, or prove a domain', why: 'It opens the workspace to new people and needs a verified company email or a DNS record.', path: '/wallet/preferences/team', read: 'o11 team workspace' },
  workspaces: { title: 'Create, switch or ask to join a workspace', why: 'A sign-in and its card belong to one workspace, so no key can reach another. Sign in once per workspace with o11 --profile NAME login, then pick it with --profile NAME.', path: '/wallet/preferences/team', read: 'o11 team workspace' },
  invitations: { title: 'Accept an invitation to a workspace or a card', why: 'Only the invited person can accept, signed in as themselves.', path: '/invitations', read: 'o11 team members' },
  'recover-call': { title: 'Resume a call whose result is unknown', why: 'Resuming can send again: a call that moves between providers or runs in several steps continues from its last saved step. A person checks with the provider first. o11 already finishes by itself the calls it can finish without sending.', path: '/wallet/marketplace/activity', read: 'o11 status CALL_ID', command: 'o11 report --invocation CALL_ID "what happened"' },
} satisfies Record<string, BrowserOnlyAction>;
export type BrowserOnlyId = keyof typeof browserOnlyActions;
const isAction = (value: string): value is BrowserOnlyId => Object.hasOwn(browserOnlyActions, value);

/** `o11 links [ACTION] [ID]`: where the person does what the CLI does not. */
export function browserLinks(origin: string, args: readonly string[]) {
  const [name, id, ...extra] = args;
  if (name !== undefined && !isAction(name)) throw new Error(`Use o11 links [${Object.keys(browserOnlyActions).join('|')}] [ID]`);
  const link = (action: BrowserOnlyId, value?: string) => {
    const { title, why, path, index, read, command } = browserOnlyActions[action] as BrowserOnlyAction;
    const page = value === undefined ? index ?? path : path.replace('{id}', encodeURIComponent(value));
    return { action, title, why, url: new URL(page, origin).href, ...(command ? { command } : {}), ...(read ? { read } : {}) };
  };
  if (name === undefined) return { links: (Object.keys(browserOnlyActions) as BrowserOnlyId[]).map(action => link(action)), next: 'Send the person the url. After they finish, run read to see the change.' };
  const takes = (browserOnlyActions[name] as BrowserOnlyAction).id;
  if (extra.length || id !== undefined && (!takes || !/^[0-9a-f-]{36}$/i.test(id))) throw new Error(`Use o11 links ${name}${takes ? ` [${takes}]` : ''}`);
  return { ...link(name, id), next: 'Send the person the url. After they finish, run read to see the change.' };
}
