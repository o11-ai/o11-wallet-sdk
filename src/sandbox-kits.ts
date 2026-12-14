import { AGENT_ENV, o11InstallScript, sandboxWorkspaceScript } from './ostack/src/index.js';
import type { SandboxInput, SandboxResult } from './contracts/sandboxes.js';
import { executeSandboxCommand, sandboxCommandOutput } from './sandbox-execution.js';
import { desktopRecovery } from './sandbox-recovery.js';
import { sandboxO11LoginWorks } from './sandbox-wallet-login.js';

type Client = { sandbox(input: SandboxInput): Promise<SandboxResult> };
type Agent = 'claude' | 'codex';

export function kitOptions(args: string[]) {
  const [, id, flag, agent, probe] = args;
  if (!id || id.startsWith('-') || flag !== '--agent' || (agent !== 'claude' && agent !== 'codex')
      || (probe !== undefined && probe !== '--probe') || args.length > 5)
    throw new Error('Use o11 sandbox kits NAME --agent claude|codex [--probe]');
  return { id, agent, probe: probe === '--probe' } as const;
}

// A model request is opt-in. No key, prompt from a workspace, model response or provider error leaves the guest.
const probeScript = String.raw`python3 -I - "$agent" <<'O11_PROBE'
import json, subprocess, sys
agent = sys.argv[1]
prompt = 'Reply with only O11_OK. Do not read files or use tools.'
command = (['claude','-p','--safe-mode','--strict-mcp-config','--no-session-persistence','--tools','','--max-turns','1','--output-format','json',prompt]
           if agent == 'claude' else ['codex','exec','--ignore-user-config','--ignore-rules','--sandbox','read-only','--ephemeral',prompt])
try:
    run = subprocess.run(command, capture_output=True, timeout=90)
    text = run.stdout.decode(errors='replace').strip()
    if agent == 'claude':
        try:
            response = json.loads(text)
            text = str(response.get('result','')).strip()
        except (ValueError, AttributeError):
            pass
    if run.returncode == 0 and text == 'O11_OK': sys.exit(0)
    message = (text + ' ' + run.stderr.decode(errors='replace')).lower()
    if any(word in message for word in ('weekly limit','usage limit','rate limit','quota exceeded','429')): sys.exit(48)
    if any(word in message for word in ('not logged in','invalid token','authentication failed','401')): sys.exit(47)
except (subprocess.TimeoutExpired, OSError):
    pass
sys.exit(49)
O11_PROBE`;

export function kitScript(agent: Agent, probe: boolean) {
  return [
    // Keep errexit and descriptor changes inside the child. The outer exec relay must collect its exit code.
    "bash -s <<'O11_KITS'", 'set -eu', 'umask 077', 'export PATH="$HOME/.local/bin:$HOME/.local/share/o11-wallet/bin:$PATH"',
    'exec 3>&1 >/dev/null 2>&1', `agent=${agent}`,
    'command -v "$agent" >/dev/null || exit 41',
    '( set -e\n' + sandboxWorkspaceScript + '\n) || exit 42',
    'cd "$HOME/ostack" || exit 42', 'export OSTACK_WORKSPACE="$HOME/ostack"',
    'tmp=$(mktemp -d) || exit 43', `trap 'rm -rf -- "$tmp"' EXIT`,
    'o11 kit skills install --host "$agent" --strict >"$tmp/install" || exit 43',
    `counts=$(python3 -I -c 'import json,sys
v=json.load(sys.stdin)["verified"]
if v["hosts"] != [sys.argv[1]] or not v["bundled"]: sys.exit(1)
print(v["bundled"],v["added"])' "$agent" <"$tmp/install") || exit 43`,
    'o11 kit doctor --host "$agent" --strict || exit 44',
    'o11 kit schedule cron show --agent "$agent" || exit 45',
    'pgrep -x cron || pgrep -x crond || exit 46',
    AGENT_ENV,
    agent === 'claude' ? 'claude auth status || exit 47' : 'codex login status || exit 47',
    ...(probe ? ['cd "$tmp" && git init -q || exit 49', probeScript] : []),
    'echo "kits-ready $counts" >&3', 'O11_KITS',
  ].join('\n');
}

const failures: Record<number, string> = {
  41: 'agent_missing', 42: 'workspace', 43: 'skill_install', 44: 'doctor', 45: 'cron_preview',
  46: 'cron_stopped', 47: 'agent_login', 48: 'usage_limit', 49: 'model_probe',
};

export async function sandboxKits(client: Client, args: string[], origin: string) {
  const { id, agent, probe } = kitOptions(args);
  const { sandbox } = await client.sandbox({ action: 'info', id, params: {} });
  if (!sandbox || sandbox.provider !== 'e2b' || sandbox.state !== 'running' || ![sandbox.name, sandbox.id].includes(id))
    throw new Error('Choose a running E2B sandbox for kit setup.');
  const machine = sandbox.id;
  const recovery = desktopRecovery(client);
  const failed = (stage: string, requestId?: string) => ({ ok: false, agent, stage, requestId });
  // On an ambiguous sign-in check, leave the existing key alone. Only sandbox login can replace it.
  if (!await sandboxO11LoginWorks(recovery, machine, origin)) return failed('o11_login');
  const setup = await executeSandboxCommand(recovery,
    { action: 'exec', id: machine, params: { command: o11InstallScript(origin) } }, { timeoutMs: 300_000 });
  if (!complete(setup) || exitCode(setup) !== 0) return failed('cli_install', setup.requestId);
  // Do not replay a model call. The operation ID lets the caller look up a lost response.
  const result = await executeSandboxCommand(probe ? client : recovery,
    { action: 'exec', id: machine, params: { command: kitScript(agent, probe) } }, { timeoutMs: 240_000 });
  if (!complete(result)) return failed('unconfirmed', result.requestId);
  const code = exitCode(result);
  if (code !== 0) return failed(failures[code] ?? 'unconfirmed', result.requestId);
  const counts = /^kits-ready ([1-9]\d{0,5}) (\d{1,6})$/.exec(sandboxCommandOutput(result).stdout.trim());
  if (!counts) return failed('unconfirmed', result.requestId);
  return { ok: true, agent, bundled: Number(counts[1]), added: Number(counts[2]), workspace: '~/ostack', skillsVerified: true, loginVerified: true,
    model: probe ? 'verified' : 'untested', cron: 'previewed', requestId: result.requestId };
}

const complete = (result: SandboxResult) => result.status === 'completed' || result.status === 'succeeded';
function exitCode(result: SandboxResult) {
  const value: unknown = Reflect.get(Object(result.data), 'exitCode');
  return typeof value === 'number' ? value : -1;
}
