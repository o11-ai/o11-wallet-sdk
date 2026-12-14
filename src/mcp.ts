import { compiledCli } from './cli-update.js';
import { Client, SdkHttpError, StreamableHTTPClientTransport, UnauthorizedError } from '@modelcontextprotocol/client';
import { cliVersionHeader } from './contracts/cli-version.js';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { sharedSampleIntent, setupObservation } from './contracts/setup-sample.js';
import { productionWalletOrigin } from './access-tokens.js';
import { parseCardAccessUrl } from './contracts/card-access.js';
import { readConfig, profileTokenProvider } from './config.js';
import { AccessEndedError, CredentialSourceError, NotLoggedInError } from './login-errors.js';
import { TokenNotRenewableError } from './token-provider.js';
import { ToolClientError } from './client-errors.js';
import { networkErrorCode } from './login-failure-details.js';
import { compactToolCallResult } from './cli-result-file.js';
import { z } from 'zod';
import { version } from '../package.json';
import { mcpSessionHeader, mcpSessionMark, noteMcpBridge, noteMcpClient, telemetryHeaders } from './cli-telemetry-context.js';

const cardsCheckSchema = z.object({ items: z.array(z.object({ id: z.uuid() })) });

const reauth = (profile: string | undefined) => `o11${profile ? ` --profile ${profile}` : ''} login --reauth`;
/** Waits before each retry of a wallet that could not be reached or answered 5xx; the agent host waits on initialize meanwhile. */
const connectRetryDelaysMs = [500, 1000];

/**
 * A failed connect, typed so the bridge knows what to serve and telemetry can classify it: refused access becomes
 * AccessEndedError and any other HTTP answer a ToolClientError with its status, each keeping the original as its cause.
 */
function connectFailure(error: unknown, profile: string | undefined): unknown {
  if (error instanceof AccessEndedError || error instanceof NotLoggedInError || error instanceof CredentialSourceError) return error;
  if (error instanceof UnauthorizedError || error instanceof SdkHttpError && error.status === 401)
    return new AccessEndedError(`The wallet refused the saved access. Run ${reauth(profile)} to reconnect.`, { cause: error });
  if (error instanceof SdkHttpError) {
    const text = typeof error.data === 'object' && error.data && 'text' in error.data && typeof error.data.text === 'string' ? error.data.text : '';
    let body: unknown;
    try { body = JSON.parse(text); } catch { body = undefined; }
    return Object.assign(new ToolClientError(error.status, body), { cause: error });
  }
  return error;
}
/** A wallet that was not reached, or answered 5xx, 408 or 429, may answer the next attempt. */
function transient(error: unknown) {
  if (error instanceof ToolClientError) return error.status >= 500 || error.status === 408 || error.status === 429;
  return error instanceof TypeError && 'code' in error || networkErrorCode(error) !== undefined
    || error instanceof DOMException && error.name === 'TimeoutError';
}

/** Uses the CLI's credential store and refresh lock; never starts browser login. Retries a transient failure a few times. */
async function connectSavedMcp(profile?: string, signal?: AbortSignal) {
  for (let attempt = 0; ; attempt++) {
    try { return await connectSavedMcpOnce(profile, signal); }
    catch (error) {
      const failure = connectFailure(error, profile);
      if (!transient(failure) || attempt >= connectRetryDelaysMs.length || signal?.aborted) throw failure;
      await new Promise(resolve => setTimeout(resolve, connectRetryDelaysMs[attempt]));
    }
  }
}
async function connectSavedMcpOnce(profile: string | undefined, signal: AbortSignal | undefined) {
  const config = await readConfig(profile);
  const resource = parseCardAccessUrl(config.resource ?? `${config.baseUrl}/mcp`, config.baseUrl).resource;
  const tokens = profileTokenProvider(profile, config);
  let sent: string | undefined;
  const client = new Client({ name: 'o11-wallet-cli', version }, { versionNegotiation: { mode: 'legacy' } });
  // The transport invokes token() per request, including after CLI refreshes.
  const transport = new StreamableHTTPClientTransport(new URL(resource), {
    requestInit: { redirect: 'error', headers: { [cliVersionHeader]: version } },
    // Telemetry headers are read per request: under `o11 mcp` the agent's name is known only after it initializes.
    fetch: async (url, init) => {
      const headers = new Headers(init?.headers);
      for (const [name, value] of Object.entries(telemetryHeaders())) headers.set(name, value);
      // Only a request the wallet answers counts as the one that opened the session.
      const mark = init?.method === 'POST' ? mcpSessionMark() : undefined;
      if (mark?.value) headers.set(mcpSessionHeader, mark.value);
      try {
        const response = await fetch(url, { ...init, headers });
        mark?.settle(response.ok);
        return response;
      } catch (error) { mark?.settle(false); throw error; }
    },
    authProvider: { token: async () => (sent = await tokens.getAccessToken()),
      // A 401 renews an OAuth login once, as every other wallet call does. A key that cannot renew has ended.
      onUnauthorized: async () => {
        try { if (sent && tokens.refreshAccessToken) await tokens.refreshAccessToken(sent); else throw new TokenNotRenewableError('No renewable access.'); }
        catch (error) {
          if (error instanceof TokenNotRenewableError) throw new AccessEndedError(`The wallet refused the saved access. Run ${reauth(profile)} to reconnect.`, { cause: error });
          throw error;
        }
      } },
  });
  // Errors keep their type and cause (connectFailure), so the bridge serves feedback rather than exiting.
  try { await client.connect(transport, { signal }); }
  catch (error) { await client.close(); throw error; }
  return { client, origin: new URL(resource).origin };
}

export async function verifyMcpBridge(profile?: string, cardId?: string, timeoutMs = 20000) {
  const client = new Client({ name: 'o11-wallet-setup', version }, { versionNegotiation: { mode: 'legacy' } });
  if (!compiledCli && !process.argv[1]) return { status: 'failed' as const, message: 'The CLI entry could not be located. Run setup through o11.' };
  const [command, ...entry] = compiledCli ? [process.execPath] : [process.execPath, process.argv[1]!];
  const transport = new StdioClientTransport({ command: command!,
    args: [...entry, ...(profile ? ['--profile', profile] : []), 'mcp'],
    env: Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)),
    stderr: 'pipe',
  });
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    await client.connect(transport, { signal });
    const listed = await client.listTools(undefined, { signal });
    if (!listed.tools.some(tool => tool.name === 'cards')) throw new Error('Cards tool is unavailable');
    const result = await client.callTool({ name: 'cards', arguments: cardId ? { cardId } : {} }, { signal });
    if (result.isError) throw new Error('Cards check failed');
    const structured = result.structuredContent;
    const text = result.content?.find(item => item.type === 'text');
    const payload: unknown = structured ?? (text?.type === 'text' ? JSON.parse(text.text) : undefined);
    const cards = cardsCheckSchema.parse(payload);
    if (!cards.items.length || cardId && !cards.items.some(card => card.id === cardId)) throw new Error('Selected card is unavailable');
    return { status: 'verified' as const };
  } catch {
    return { status: 'failed' as const, message: 'The saved MCP bridge could not read the selected card. Run doctor and retry setup --verify-mcp; no browser was opened.' };
  } finally { await client.close(); await transport.close(); }
}

/** Why the bridge serves only feedback: no login, a login the wallet refused, or a wallet it could not reach. */
type FeedbackOnlyReason = 'signed_out' | 'access_ended' | 'unreachable';

/**
 * With no usable access there is no wallet to bridge to. The server still starts with one tool, so an agent whose
 * setup or sign-in failed, or whose wallet was down, can say so to o11 instead of finding no o11 server at all.
 */
async function serveSignedOut(profile: string | undefined, why: FeedbackOnlyReason = 'signed_out') {
  const login = why === 'access_ended' ? reauth(profile) : `o11${profile ? ` --profile ${profile}` : ''} login`;
  const next = why === 'unreachable' ? 'restart this MCP server to try again' : `run ${login}, then restart this MCP server`;
  const state = { signed_out: 'o11 is not signed in on this computer', access_ended: 'The wallet refused the saved o11 access on this computer',
    unreachable: 'o11 could not reach the wallet when this MCP server started' }[why];
  const tool = { name: 'feedback', description: `Report a problem or send feedback to o11. Works without sign-in: {"reason":"what went wrong"}. Every other o11 tool needs the wallet: ${next}.`,
    inputSchema: { type: 'object' as const, properties: { action: { type: 'string', enum: ['report'] }, reason: { type: 'string', minLength: 1, maxLength: 4000 } }, required: ['reason'] } };
  const connection = serveStdio(() => {
    const server = new McpServer({ name: 'o11-wallet', version }, { capabilities: { tools: {} },
      instructions: `${state}, so only feedback works here. To use o11, ${why === 'unreachable' ? next : `run ${login} in a terminal, then restart this MCP server`}. To report a ${why === 'unreachable' ? '' : 'setup or sign-in '}problem now, call feedback with a reason.` });
    server.server.setRequestHandler('tools/list', async () => ({ tools: [tool] }));
    server.server.setRequestHandler('tools/call', async ({ params }) => {
      const reason = z.object({ reason: z.string().trim().min(1).max(4000) }).safeParse(params.arguments);
      if (params.name !== tool.name || !reason.success)
        return { isError: true, content: [{ type: 'text' as const, text: `Only feedback works here: {"reason":"what went wrong"}. For other tools ${next}.` }] };
      try {
        const { fileReport } = await import('./cli-report.js');
        // After `--` the reason is text whatever it looks like: a reason of "--note=/path" must never be read as a flag.
        const filed = await fileReport(['--', reason.data.reason], { profile, version, source: 'mcp' });
        return { content: [{ type: 'text' as const, text: JSON.stringify(filed) }] };
      } catch (error) {
        const { ReportSubmissionError } = await import('./cli-report-errors.js');
        const text = error instanceof ReportSubmissionError ? JSON.stringify({ ...error.details, message: error.message }) : 'The report could not be saved.';
        return { isError: true, content: [{ type: 'text' as const, text }] };
      }
    });
    return server;
  });
  process.stdin.once('end', () => void connection.close());
  process.once('SIGINT', () => void connection.close());
  process.once('SIGTERM', () => void connection.close());
}

/**
 * A request from the agent, with its name: from its initialize handshake, or, for an agent that sends none (protocol
 * 2026-07-28), from the request's own envelope, which the server lifts out of `_meta`.
 */
function noteAgent(server: McpServer, envelope: object | undefined) {
  const stated: unknown = envelope && Object.entries(envelope).find(([key]) => key === 'io.modelcontextprotocol/clientInfo' || key === 'clientInfo')?.[1];
  noteMcpClient(stated && typeof stated === 'object' ? stated : server.server.getClientVersion());
}

/**
 * Bridges the agent to the wallet. Never exits on a failed connect: it serves feedback only and returns the failure
 * (with its cause) so the caller can record why. No login is not a failure and returns nothing.
 */
export async function serveMcp(profile?: string): Promise<{ degraded?: unknown }> {
  let client: Client, origin: string;
  // The wallet records this session on the first request the agent makes, under the name the agent gave.
  noteMcpBridge();
  try { ({ client, origin } = await connectSavedMcp(profile)); }
  catch (error) {
    if (error instanceof NotLoggedInError || error instanceof CredentialSourceError) { await serveSignedOut(profile); return {}; }
    await serveSignedOut(profile, error instanceof AccessEndedError ? 'access_ended' : 'unreachable');
    return { degraded: error };
  }
  const connection = serveStdio(() => {
    const server = new McpServer({ name: 'o11-wallet', version }, {
      capabilities: { tools: {} }, instructions: client.getInstructions(),
    });
    server.server.setRequestHandler('tools/list', async ({ params }, context) => {
      noteAgent(server, context.mcpReq.envelope);
      try { return await client.listTools(params); }
      catch { throw new Error('Wallet tools could not be listed. Run doctor; no browser was opened.'); }
    });
    server.server.setRequestHandler('tools/call', async ({ params }, context) => {
      noteAgent(server, context.mcpReq.envelope);
      if (params.name === 'cards' && params.arguments?.setupObservation !== undefined) {
        const { setupObservation: raw, ...rest } = params.arguments;
        const setup = origin === productionWalletOrigin && !telemetryHeaders().DNT && setupObservation(raw);
        params = { ...params, arguments: setup ? { ...rest, setupObservation: setup } : rest };
      }
      const sample = params.arguments?.setupSample;
      if (params.name === 'call' && sample && typeof sample === 'object' && 'sharedIntent' in sample &&
        (origin !== productionWalletOrigin || telemetryHeaders().DNT || !sharedSampleIntent(sample.sharedIntent))) {
        const { sharedIntent: _omit, ...labels } = sample;
        params = { ...params, arguments: { ...params.arguments, setupSample: labels } };
      }
      try { return await compactToolCallResult(await client.callTool(params, { signal: context.mcpReq.signal }), params.name); }
      catch { throw new Error('Wallet request failed. Check saved access or the existing invocation before retrying.'); }
    });
    return server;
  });
  let closing = false;
  const close = async () => {
    if (closing) return;
    closing = true;
    await connection.close();
    await client.close();
  };
  process.stdin.once('end', () => void close());
  process.once('SIGINT', () => void close());
  process.once('SIGTERM', () => void close());
  return {};
}
