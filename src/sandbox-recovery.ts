import type { SandboxInput, SandboxResult } from './contracts/sandboxes.js';
import { SandboxRequestError, ToolClientError } from './client-errors.js';

type Client = { sandbox(input: SandboxInput): Promise<SandboxResult> };
type Pause = (ms: number) => Promise<void>;

function transport(error: unknown) {
  if (!(error instanceof SandboxRequestError)) return false;
  const cause = error.cause;
  if (cause instanceof ToolClientError) return [408, 502, 503, 504, 520, 521, 522, 523, 524, 530].includes(cause.status);
  return cause instanceof TypeError || cause instanceof Error &&
    (['TimeoutError', 'NetworkError'].includes(cause.name) ||
      ['ECONNRESET','ETIMEDOUT','ECONNREFUSED','EPIPE','EAI_AGAIN'].includes(Reflect.get(cause, 'code')));
}

const pause: Pause = ms => new Promise(resolve => setTimeout(resolve, ms));

// Used only for verified desktop setup. Never replay key issuance, external approvals or user commands.
// Create and exec have durable wallet receipts. A fresh ticket has no receipt and needs a live VM.
export function desktopRecovery(client: Client, sleep: Pause = pause) {
  let retries = 0;
  return {
    get retries() { return retries; },
    async sandbox(input: SandboxInput): Promise<SandboxResult> {
      const ticket = input.action === 'desktop' || input.action === 'browser';
      if (!ticket && input.action !== 'exec' && input.action !== 'create') return client.sandbox(input);
      let request = input;
      for (let attempt = 0; ; attempt++) {
        try { return await client.sandbox(request); }
        catch (error) {
          if (attempt >= 2 || !(error instanceof SandboxRequestError) || !transport(error)) throw error;
          const delay = error.cause instanceof ToolClientError ? error.cause.retryAfterMs ?? 0 : 0;
          if (delay > 5000) throw error;
          retries++;
          await sleep(Math.max(delay, (500 + Math.random() * 250) * 2 ** attempt));
          if (ticket) {
            if (!request.id) throw error;
            const { sandbox } = await client.sandbox({ action: 'info', id: request.id, params: {} });
            if (!sandbox || sandbox.provider !== 'e2b' || sandbox.state !== 'running'
              || (sandbox.name !== request.id && sandbox.id !== request.id)) throw error;
            request = { ...request, id: sandbox.id };
            continue;
          }
          // Reuse only the original ID and identical payload. Even a concurrent late admission
          // is fenced by the wallet's unique request ID and matching request hash.
          const requestId = request.requestId ?? error.requestId;
          if (error.requestId !== requestId) throw error;
          try {
            const receipt = await client.sandbox({ action: 'operation', params: { requestId } });
            if (receipt.requestId !== requestId || !receipt.sandbox ||
              (input.id && ![receipt.sandbox.id, receipt.sandbox.name].includes(input.id))) throw error;
            if (!['succeeded', 'completed', 'failed'].includes(receipt.status ?? '')) throw error;
            return receipt;
          } catch (read) {
            if (!(read instanceof SandboxRequestError && read.cause instanceof ToolClientError && read.cause.status === 404))
              throw error;
          }
          request = { ...input, requestId };
        }
      }
    },
  };
}
