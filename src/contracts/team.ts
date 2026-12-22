import { z } from "zod";

/**
 * Team and workspace admin for agents, with no browser. Reads need only a connection of the workspace; changes need
 * the connection's Manage team permission and the person's own workspace role (owner or admin, as on the web).
 * Delegated keys get none of these. Raising a connection's own permissions is always a link a person approves.
 */
export const workspaceRoles = ["member", "admin", "owner"] as const;
export type WorkspaceRole = typeof workspaceRoles[number];

/** Connection permissions an agent can ask for (request_permissions) or turn off (lower_agent_permissions), with their web labels. */
export const connectionPermissionLabels = {
  runTools: "Run tools", createCards: "Create cards", manageCreatedCards: "Manage cards it creates",
  manageExistingCards: "Manage existing cards", manageApiKeys: "Manage API keys", manageAccounts: "Manage accounts",
  manageTeam: "Manage team", manageBilling: "Manage billing", manageSelling: "Manage selling", manageSettings: "Manage settings",
  signInCli: "Sign in the o11 CLI",
} as const;
export type ConnectionPermission = keyof typeof connectionPermissionLabels;
export const connectionPermissions = Object.keys(connectionPermissionLabels) as [ConnectionPermission, ...ConnectionPermission[]];
const permissionList = z.array(z.enum(connectionPermissions)).min(1);

/** The web page where a person approves added permissions for one connection: the connection's Edit access sheet. */
export function permissionRequestPath(connectionId: string, permissions: readonly ConnectionPermission[]) {
  return `/connect/keys?${new URLSearchParams({ edit: connectionId, add: permissions.join(",") })}`;
}
/** The permissions a permission request link names; unknown names are ignored. */
export function requestedPermissions(value: string | undefined): ConnectionPermission[] {
  const names = new Set(value?.split(",") ?? []);
  return connectionPermissions.filter(name => names.has(name));
}

// Ids come from list_members and list_agent_connections; the tool descriptions say so once.
const memberId = z.string().min(1).max(200);
const connectionId = z.uuid();
// Checked here rather than listed as z.email()'s long pattern.
const email = z.string().trim().max(254).refine(value => z.email().safeParse(value).success, "Enter an email address");
export const teamOperationSchemas = {
  list_members: z.strictObject({}),
  list_join_requests: z.strictObject({}),
  get_workspace: z.strictObject({}),
  list_agent_connections: z.strictObject({ cursor: z.string().max(200).optional() }),
  request_permissions: z.strictObject({ permissions: permissionList }),
  invite_member: z.strictObject({ email, role: z.enum(workspaceRoles).default("member") }),
  cancel_invitation: z.strictObject({ invitationId: z.string().min(1).max(200) }),
  rename_workspace: z.strictObject({ name: z.string().trim().min(1).max(100) }),
  decide_join_request: z.strictObject({ requestId: z.uuid(), approve: z.boolean() }),
  set_member_role: z.strictObject({ memberId, role: z.enum(workspaceRoles) }),
  remove_member: z.strictObject({ memberId }),
  revoke_agent_connection: z.strictObject({ connectionId }),
  lower_agent_permissions: z.strictObject({ connectionId: connectionId.optional(), turnOff: permissionList }),
  // Only stops one: resuming, reopening and reassigning give access back, so a person does them on the web.
  stop_card_agent: z.strictObject({ id: z.uuid(), close: z.boolean().optional() }),
};
export type TeamOperation = keyof typeof teamOperationSchemas;
/** Operations that only read. */
export const teamReadOperations = new Set<TeamOperation>(["list_members", "list_join_requests", "get_workspace", "list_agent_connections", "request_permissions"]);
/** Changes that remove access or stop work. */
export const teamDestructiveOperations = new Set<TeamOperation>(["set_member_role", "remove_member", "revoke_agent_connection", "lower_agent_permissions", "stop_card_agent"]);

const needs = "Needs Manage team and an owner or admin role.";
export const teamOperationDescriptions: Record<TeamOperation, string> = {
  list_members: "Workspace members with roles, and pending invitations.",
  list_join_requests: "Pending requests to join the workspace. Owners and admins only.",
  get_workspace: "This workspace: name, id, your role and, for owners and admins, its domain access rules.",
  list_agent_connections: "Agent connections in this workspace you can see, without secrets, and on the first page cardAgents: agents that hold spending cards, with status. Follow cursor.",
  request_permissions: "Ask the person for more permissions for this connection. Returns a link they open to approve; nothing changes until they do.",
  invite_member: `Email an invitation; the invitee accepts from the email. Only an owner invites owners. ${needs}`,
  cancel_invitation: `Cancel a pending invitation. ${needs}`,
  rename_workspace: `Rename the workspace. ${needs}`,
  decide_join_request: `Approve or deny a join request. ${needs}`,
  set_member_role: `Change a member's role; a member who loses admin loses the cards it gave them. Only an owner changes owners. ${needs}`,
  remove_member: `Remove a member: their cards pause and their agent connections end. Only when asked. ${needs}`,
  revoke_agent_connection: "End an agent connection and its keys. Only when asked. Any connection but this one needs Manage team.",
  lower_agent_permissions: "Turn off permissions of an agent connection. Any connection but this one needs Manage team. Raising them is request_permissions.",
  stop_card_agent: "Pause an agent from cardAgents (list_agent_connections), or close it with close true (owners and admins); its cards stop working. Only when asked. A person resumes or reassigns it in o11. Needs Manage team.",
};
