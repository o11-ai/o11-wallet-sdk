import { aiLoginProviderSchema, aiLoginStatusSchema, type AiLoginProvider } from './contracts/sandboxes.js';
import { z } from 'zod';
import { startLogin, type Started } from './ai-login-capture.js';
import type { AiLoginDeps } from './cli-ai-login.js';

// Only provider-owned approval pages. A CLI, plugin or terminal banner must never be able to name a wallet redirect.
export function approvalUrl(provider: AiLoginProvider, started: Started): string | undefined {
  if (/[\s\\<>\x00-\x1f\x7f]/.test(started.url) || !URL.canParse(started.url)) return;
  const url = new URL(started.url);
  if (url.username || url.password || url.hash || url.protocol !== 'https:' || url.port) return;
  if (provider === 'codex') {
    if (url.origin !== 'https://auth.openai.com' || url.pathname !== '/codex/device' || url.search
        || !/^[A-Z0-9]{4}-[A-Z0-9]{4,6}$/.test(started.code ?? '')) return;
  } else {
    if (!['claude.ai', 'claude.com', 'console.anthropic.com', 'platform.claude.com'].includes(url.hostname)
        || !['/oauth/authorize', '/cai/oauth/authorize'].includes(url.pathname)
        || !url.searchParams.get('state') || !url.searchParams.get('client_id')) return;
    for (const key of url.searchParams.keys()) if (/^(access_token|refresh_token|api_key|token|password)$/i.test(key)) return;
  }
  return url.href;
}

const names = { claude: 'Claude', codex: 'Codex' };
const statuses = z.object({ logins: z.array(aiLoginStatusSchema) });
export function linkProviders(args: string[]): AiLoginProvider[] {
  if (!args.length) return ['claude', 'codex'];
  const provider = aiLoginProviderSchema.safeParse(args[0]);
  if (args.length !== 1 || !provider.success) throw new Error('Use o11 login links [claude|codex] [--local]');
  return [provider.data];
}

/** Prepare both choices under the same signed-in profile, without opening tabs, creating a VM or issuing a wallet session. */
export async function loginLinks(requested: AiLoginProvider[], deps: AiLoginDeps, local = false, start = startLogin) {
  const cli = deps.sources.profile ? 'o11 --profile ' + deps.sources.profile : 'o11';
  const reply = await deps.client.sandbox({ action: 'ai-login-status', params: {} });
  const { logins } = statuses.parse(reply.data);
  const links = await Promise.all(requested.map(async provider => {
    const matches = logins.filter(value => value.provider === provider);
    const status = matches.length === 1 ? matches[0] : undefined;
    const unavailable = { provider, status: 'unavailable' as const, retry: cli + ' login links ' + provider + (local ? ' --local' : '') };
    if (!status) return unavailable;
    if (status.connected && !status.needsSignIn) return { provider, status: 'connected' as const };
    try {
      const started = await start(provider, deps.sources, { browser: false, spawnHelper: () => deps.spawnHelper([provider, '--serve', ...(local && provider === 'codex' ? ['--local-link'] : [])]) });
      if (!('url' in started)) return unavailable;
      let url = approvalUrl(provider, started);
      if (!url) return unavailable;
      if (local && provider === 'codex' && started.localUrl && /^http:\/\/127\.0\.0\.1:\d+\/connect\/codex#[a-f0-9-]{36}$/.test(started.localUrl)) url = started.localUrl;
      return { provider, status: 'approval_required' as const, label: 'Connect ' + names[provider], url,
        ...(provider === 'codex' && url === 'https://auth.openai.com/codex/device' ? { privateCodeCommand: cli + ' login codex' } : {}),
        wait: cli + ' login ' + provider + ' --wait', verify: cli + ' login ' + provider + ' --status' };
    } catch {
      // Terminal errors can contain provider output. Keep the other provider's result and omit all raw text.
      return unavailable;
    }
  }));
  return { links, instructions: 'Use only approval_required links privately. Keep the same profile. Approve at the provider and check status before reporting success. Never forward codes or ask for credentials in chat.' };
}
