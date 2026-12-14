import type { SandboxInput, SandboxResult } from './contracts/sandboxes.js';
import { executeSandboxCommand, sandboxCommandOutput } from './sandbox-execution.js';

type Client = { sandbox(input: SandboxInput): Promise<SandboxResult> };

// Public destinations only. Never pass an OAuth URL, password or device code in an exec command.
export function screenTarget(url: unknown, expect: unknown) {
  if (url === undefined && expect === undefined) return;
  if (typeof url !== 'string' || url.length > 2048 || !URL.canParse(url) ||
      typeof expect !== 'string' || !expect.trim() || expect.length > 100 || /[\x00-\x1f\x7f]/.test(expect))
    throw new Error('Use --url https://site/path with --expect "Visible button or field label"');
  const page = new URL(url);
  if (page.protocol !== 'https:' || page.username || page.password || /[?#\\\s]/.test(url))
    throw new Error('Use a public HTTPS page without credentials, query or fragment');
  return { page: page.href, label: expect.trim() };
}

// The task screen must be visible, stable, enabled and unobstructed. Evaluate in an isolated world.
// Never return the page contents, input values or screenshot to the CLI.
const check = String.raw`(label => {
  const normalize = s => (s || '').trim().replace(/\s+/g,' ').toLowerCase();
  if (document.readyState === 'loading' || document.hidden || !document.hasFocus()) return false;
  if (/just a moment|verify (that )?you are human|access denied|too many requests/i.test(document.title)) return 'challenge';
  for (const frame of document.querySelectorAll('iframe[src*="challenges.cloudflare.com"],iframe[src*="captcha"],#challenge-running')) {
    const r = frame.getBoundingClientRect();
    if (r.width > 2 && r.height > 2 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth &&
        frame.checkVisibility({opacityProperty:true,visibilityProperty:true})) return 'challenge';
  }
  for (const el of document.querySelectorAll('button, a[href], input:not([type=hidden]), textarea, select, [role=button], [role=link]')) {
    if (el.matches(':disabled') || el.closest('[inert],[aria-disabled=true]') ||
        !el.checkVisibility({opacityProperty:true, visibilityProperty:true})) continue;
    const names = [el.innerText, el.getAttribute('aria-label'), el.placeholder,
      ...Array.from(el.labels || [], x => x.innerText)];
    if (el.matches('input[type=submit],input[type=button]')) names.push(el.value);
    if (!names.some(s => normalize(s) === normalize(label))) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.left < 0 || r.top < 0 || r.bottom > innerHeight || r.right > innerWidth) continue;
    if (el.contains(document.elementFromPoint(r.x + r.width/2, r.y + r.height/2))) return true;
  }
  return false;
})`;

// Use a private pipe instead of a debugging port. Keep the pipe open until the person closes
// the window. A failed check closes only the Chrome instance we launched for this request.
const launch = String.raw`
import base64,json,os,shutil,signal,subprocess,sys,tempfile,time
url,label,check=json.loads(base64.b64decode(sys.argv[1]))
os.environ['DISPLAY']=':0'
chrome=shutil.which('google-chrome') or shutil.which('chromium')
if not chrome or not shutil.which('xdotool'): sys.exit(2)
profile=tempfile.mkdtemp(prefix='o11-screen-')
reader,send=os.pipe()
recv,writer=os.pipe()
pid=os.fork()
if not pid:
    os.setsid()
    os.dup2(reader,3,inheritable=True)
    os.set_inheritable(3,True)
    os.dup2(writer,4,inheritable=True)
    null=os.open(os.devnull,os.O_RDWR)
    for i in range(3): os.dup2(null,i)
    os.execv(chrome,[chrome,'--user-data-dir='+profile,'--remote-debugging-pipe','--no-first-run',
        '--disable-sync','--no-default-browser-check','--start-maximized','about:blank'])
os.close(reader);os.close(writer)
seq=0
buffer=b''
def call(method,params={},session=None):
    global seq,buffer
    seq+=1
    msg=dict(id=seq,method=method,params=params)
    if session: msg['sessionId']=session
    os.write(send,json.dumps(msg).encode()+b'\x00')
    while True:
        while b'\x00' not in buffer:
            part=os.read(recv,65536)
            if not part: raise EOFError()
            buffer+=part
        line,buffer=buffer.split(b'\x00',1)
        reply=json.loads(line)
        if reply.get('id')==seq: return reply['result']
def timeout(*args): raise TimeoutError()
signal.signal(signal.SIGALRM,timeout)
signal.alarm(42)
ok=False
reason='browser'
try:
    for _ in range(30):
        target=next((t['targetId'] for t in call('Target.getTargets')['targetInfos'] if t['type']=='page'),None)
        if target: break
        time.sleep(.1)
    if not target: raise TimeoutError()
    session=call('Target.attachToTarget',dict(targetId=target,flatten=True))['sessionId']
    def tab(method,**params):return call(method,params,session)
    tab('Page.bringToFront')
    navigations=focusRepairs=stable=0
    transient={'net::ERR_CONNECTION_RESET','net::ERR_CONNECTION_CLOSED','net::ERR_TIMED_OUT',
        'net::ERR_CONNECTION_TIMED_OUT','net::ERR_NAME_NOT_RESOLVED','net::ERR_NETWORK_CHANGED'}
    while True:
        navigation=tab('Page.navigate',url=url)
        error=navigation.get('errorText')
        if not error: break
        if error not in transient or navigations>=2:
            print('screen-failed address')
            sys.exit(3)
        navigations+=1
        time.sleep(navigations)
    # A freshly started window manager or kiosk can move focus after Chrome opens.
    # Only bring our own verified PID back. Never click, type or navigate a challenge.
    reason='loading'
    challenged=False
    for tick in range(52):
        time.sleep(.5)
        try:
            frame=tab('Page.getFrameTree')['frameTree']['frame']
            if frame.get('unreachableUrl') or frame['url']!=url:
                reason='address'
                stable=0
                continue
            reason='focus'
            def xdo(*args):
                return subprocess.run(['xdotool',*args],capture_output=True,timeout=2).stdout.strip()
            if xdo('getactivewindow','getwindowpid')!=str(pid).encode():
                stable=0
                if tick in (1,5,12,25,40):
                    tab('Page.bringToFront')
                    for window in xdo('search','--onlyvisible','--pid',str(pid)).splitlines():
                        if window.isdigit() and xdo('getwindowpid',window)==str(pid).encode():
                            xdo('windowactivate',window)
                            break
                    focusRepairs+=1
                continue
            reason='control'
            world=tab('Page.createIsolatedWorld',frameId=frame['id'],worldName='o11-screen')
            result=tab('Runtime.evaluate',expression=check+'('+json.dumps(label)+')',contextId=world['executionContextId'])
            if result['result'].get('value')=='challenge':
                challenged=True
                stable=0
                continue
            active=subprocess.check_output(['xdotool','getactivewindow','getwindowpid'],stderr=subprocess.DEVNULL,timeout=2)
            if int(active)==pid and result['result'].get('value') is True:
                stable+=1
                if stable>=2: ok=True;break
            else: stable=0
        except (KeyError,ValueError,subprocess.SubprocessError): stable=0
    if challenged: reason='challenge'
except TimeoutError: reason='timeout'
except Exception: reason='browser'
finally:
    signal.alarm(0)
    if not ok:
        try: os.kill(pid,signal.SIGTERM)
        except ProcessLookupError: pass
        os.waitpid(pid,0)
        shutil.rmtree(profile,ignore_errors=True)
if not ok:
    print('screen-failed',reason)
    sys.exit(3)
if not os.fork():
    os.setsid()
    null=os.open(os.devnull,os.O_RDWR)
    for i in range(3): os.dup2(null,i)
    while os.read(recv,65536): pass
    shutil.rmtree(profile,ignore_errors=True)
    os._exit(0)
print('screen-ready',focusRepairs,navigations,int(tick>=32))
`;

export async function verifyScreen(client: Client, result: SandboxResult, target: NonNullable<ReturnType<typeof screenTarget>>) {
  const machine = result.sandbox;
  if (!machine || machine.provider !== 'e2b') throw new Error('Screen checks need an E2B desktop. No viewer link was shared.');
  const input = Buffer.from(JSON.stringify([target.page, target.label, check])).toString('base64');
  const command = "python3 -I - " + input + " <<'O11_SCREEN'\n" + launch + "\nO11_SCREEN";
  // Only a completed guest check with its own failure marker confirms the new Chrome
  // window was closed. Never relaunch on ambiguous execution, redirects or a challenge.
  let previous: string | undefined;
  for (;;) {
    const proof = await executeSandboxCommand(client, { action: 'exec', id: machine.id, params: { command } }, { timeoutMs: 55_000 });
    const marker = sandboxCommandOutput(proof).stdout.trim();
    const code = Reflect.get(Object(proof.data), 'exitCode');
    const ready = /^screen-ready(?: ([0-5]) ([0-2]) ([01]))?$/.exec(marker);
    const confirmed = ['succeeded','completed'].includes(proof.status ?? '');
    if (confirmed && code === 0 && ready) return {
      focusRepairs: Number(ready[1] ?? 0), navigationRetries: Number(ready[2] ?? 0),
      extendedWait: ready[3] === '1', ...(previous ? { relaunchedAfter: previous } : {}),
    };
    const reason = /^screen-failed (address|challenge|control|loading|focus|timeout|browser)$/.exec(marker)?.[1] ?? 'unconfirmed';
    const expiry = Date.parse(String(Reflect.get(Object(result.data), 'expiresAt')));
    if (confirmed && code === 3 && !previous && ['control','loading','browser','focus'].includes(reason) && expiry > Date.now() + 65_000) {
      previous = reason;
      await new Promise(resolve => setTimeout(resolve, 1000));
      continue;
    }
    throw new Error(`Could not verify the requested page and visible control (${reason}). Check the address, redirects and label before retrying. No viewer link was shared.`);
  }
}
