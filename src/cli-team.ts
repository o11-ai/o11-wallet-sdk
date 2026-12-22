import { teamOperationSchemas, type TeamOperation } from "./contracts/team.js";

export const teamUsage = 'Use o11 team members | workspace | join-requests | agents [--cursor CURSOR] | request PERMISSION... | '
  + 'invite EMAIL [--role member|admin|owner] | cancel-invite ID | rename NAME | approve REQUEST_ID | deny REQUEST_ID | '
  + 'role MEMBER_ID member|admin|owner | remove MEMBER_ID | revoke-agent CONNECTION_ID | lower-agent [CONNECTION_ID] --off PERMISSION... | '
  + 'pause-agent AGENT_ID | close-agent AGENT_ID --yes';

type TeamCommand = { operation: TeamOperation; input: Record<string, unknown> };
const reads: Record<string, TeamOperation> = { members: "list_members", workspace: "get_workspace", "join-requests": "list_join_requests" };

/** `o11 team`: the workspace's members, invitations, join requests and agent connections (team.ts in tool-contracts). */
export function teamArguments(args: string[]): TeamCommand {
  const [action, ...rest] = args;
  const command = (operation: TeamOperation, input: Record<string, unknown>): TeamCommand =>
    ({ operation, input: teamOperationSchemas[operation].parse(input) as Record<string, unknown> });
  const ids = (count: number) => {
    if (rest.length !== count || rest.some(value => value.startsWith('-'))) throw new Error(teamUsage);
    return rest;
  };
  if (action && reads[action]) { ids(0); return command(reads[action]!, {}); }
  switch (action) {
    case 'agents':
      if (rest.length && (rest.length !== 2 || rest[0] !== '--cursor')) throw new Error(teamUsage);
      return command('list_agent_connections', { cursor: rest[1] });
    case 'request':
      if (!rest.length) throw new Error(teamUsage);
      return command('request_permissions', { permissions: rest });
    case 'invite': {
      const [email, flag, role, ...extra] = rest;
      if (!email || extra.length || flag !== undefined && (flag !== '--role' || !role)) throw new Error(teamUsage);
      return command('invite_member', { email, ...(role ? { role } : {}) });
    }
    case 'cancel-invite': return command('cancel_invitation', { invitationId: ids(1)[0] });
    case 'rename':
      if (!rest.length) throw new Error(teamUsage);
      return command('rename_workspace', { name: rest.join(' ') });
    case 'approve': case 'deny': return command('decide_join_request', { requestId: ids(1)[0], approve: action === 'approve' });
    case 'role': { const [memberId, role] = ids(2); return command('set_member_role', { memberId, role }); }
    case 'remove': return command('remove_member', { memberId: ids(1)[0] });
    case 'revoke-agent': return command('revoke_agent_connection', { connectionId: ids(1)[0] });
    case 'pause-agent': return command('stop_card_agent', { id: ids(1)[0] });
    case 'close-agent': {
      const confirmed = rest.filter(value => value === '--yes').length === 1;
      if (confirmed) rest.splice(rest.indexOf('--yes'), 1);
      const [id] = ids(1);
      if (!confirmed) throw new Error('Closing an agent stops its cards, and only an owner or admin can reopen it in o11. Nothing was sent. Add --yes to close it.');
      return command('stop_card_agent', { id, close: true });
    }
    case 'lower-agent': {
      const connectionId = rest[0] && !rest[0].startsWith('-') ? rest.shift() : undefined;
      const turnOff: string[] = [];
      for (let index = 0; index < rest.length; index += 2) {
        if (rest[index] !== '--off' || !rest[index + 1]) throw new Error(teamUsage);
        turnOff.push(rest[index + 1]!);
      }
      if (!turnOff.length) throw new Error(teamUsage);
      return command('lower_agent_permissions', { ...(connectionId ? { connectionId } : {}), turnOff });
    }
  }
  throw new Error(teamUsage);
}
