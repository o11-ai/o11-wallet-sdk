import { onboardingStarterPrompts, onboardingCompletionInstructions } from './contracts/onboarding.js';
import type { ToolClient } from './client.js';
import { productionWalletOrigin } from './access-tokens.js';

/** A clean install can explain its next step without starting a login or choosing a different profile. */
export function signedOutSetup(cli: string, profile?: string, cardId?: string, verifyMcp = false) {
  const verifyCommand = `${cli} setup${verifyMcp ? ' --verify-mcp' : ''}${cardId ? ' --card ' + cardId : ''}`;
  const status = { schemaVersion: 1, status: 'action_required', connected: false, ready: false,
    ...(profile ? { profile } : {}), verifyCommand };
  if (!profile && (process.env.O11_TOOLS_URL || process.env.O11_API_KEY)) {
    return { ...status, nextAction: 'check_environment',
      message: `Set both O11_TOOLS_URL and O11_API_KEY, or unset both. Then run ${verifyCommand}.` };
  }
  const login = `${cli} login --server ${productionWalletOrigin}`;
  const nextCommand = `${login} --email EMAIL`;
  const codeCommand = `${login} --code-stdin`;
  const keyCommand = `${login} --key-stdin`;
  return { ...status, nextAction: 'sign_in', nextCommand, codeCommand, keyCommand,
    message: `Sign in to o11. Replace EMAIL with your address. If you use another wallet, use its origin in every login command.\n` +
      `${nextCommand}\nPass the six-digit code on stdin to ${codeCommand}\n` +
      `If you already have a setup key, skip email and pass the key on stdin to ${keyCommand}\n` +
      `Check access with ${verifyCommand}.` };
}

export type BridgeCheck = { status: 'verified' | 'failed' | 'skipped'; message?: string };
/** Read-only checks. Host-session availability and successful provider execution need separate evidence. */
export async function setupStatus(client: Pick<ToolClient, 'doctor' | 'connectionPermissions'>, verifyBridge?: (cardId?: string) => Promise<BridgeCheck>) {
  const cli = await client.doctor();
  const permissions = await client.connectionPermissions();
  const mcpBridge: BridgeCheck = verifyBridge ? await verifyBridge('cardId' in cli ? cli.cardId : undefined) : { status: 'skipped' };
  const cliReady = 'ready' in cli && cli.ready === true && permissions.permissions.runTools;
  const blocked = !permissions.permissions.runTools || ('ready' in cli && cli.ready === false && (!('readinessKnown' in cli) || cli.readinessKnown !== false)) || 'chooseCard' in cli;
  // The status names everything this run verified: a requested bridge check that failed is not a ready setup.
  const status = blocked ? 'action_required' : !cliReady ? 'verification_incomplete'
    : mcpBridge.status === 'failed' ? 'mcp_bridge_failed' : mcpBridge.status === 'verified' ? 'cli_and_mcp_bridge_ready' : 'cli_ready';
  const ready = status === 'cli_ready' || status === 'cli_and_mcp_bridge_ready';
  return {
    schemaVersion: 1 as const, status, ready,
    checks: { cli, permissions, mcpBridge,
      currentAgentMcp: { status: 'unverified' as const, reason: 'host_session_check_required' as const,
        message: 'If using MCP, call a read-only wallet tool in the current agent session. CLI access is already checked separately.' },
      firstTask: { status: 'not_started' as const } },
    nextAction: !permissions.permissions.runTools ? 'review_connection_permissions' : blocked ? ('chooseCard' in cli ? 'choose_card' : 'review_wallet_controls')
      : !cliReady ? 'verify_cli_readiness' : status === 'mcp_bridge_failed' ? 'repair_mcp_bridge' : 'choose_task',
    instructions: onboardingCompletionInstructions,
    ...(ready ? { starterPrompts: onboardingStarterPrompts } : {}),
  };
}
