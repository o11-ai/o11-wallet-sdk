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
signal.alarm(28)
ok=False
try:
    target=next(t for t in call('Target.getTargets')['targetInfos'] if t['type']=='page')['targetId']
    session=call('Target.attachToTarget',dict(targetId=target,flatten=True))['sessionId']
    def tab(method,**params):return call(method,params,session)
    tab('Page.bringToFront')
    if 'errorText' in tab('Page.navigate',url=url): raise ValueError()
    stable=0
    for _ in range(32):
        time.sleep(.5)
        try:
            frame=tab('Page.getFrameTree')['frameTree']['frame']
            if frame.get('unreachableUrl') or frame['url']!=url: stable=0;continue
            world=tab('Page.createIsolatedWorld',frameId=frame['id'],worldName='o11-screen')
            result=tab('Runtime.evaluate',expression=check+'('+json.dumps(label)+')',contextId=world['executionContextId'])
            active=subprocess.check_output(['xdotool','getactivewindow','getwindowpid'],stderr=subprocess.DEVNULL,timeout=2)
            if int(active)==pid and result['result'].get('value') is True:
                stable+=1
                if stable>=2: ok=True;break
            else: stable=0
        except (KeyError,ValueError,subprocess.SubprocessError): stable=0
except Exception: pass
finally:
    signal.alarm(0)
    if not ok:
        try: os.kill(pid,signal.SIGTERM)
        except ProcessLookupError: pass
        os.waitpid(pid,0)
        shutil.rmtree(profile,ignore_errors=True)
if not ok: sys.exit(3)
if not os.fork():
    os.setsid()
    null=os.open(os.devnull,os.O_RDWR)
    for i in range(3): os.dup2(null,i)
    while os.read(recv,65536): pass
    shutil.rmtree(profile,ignore_errors=True)
    os._exit(0)
print('screen-ready')
`;

export async function verifyScreen(client: Client, result: SandboxResult, target: NonNullable<ReturnType<typeof screenTarget>>) {
  const machine = result.sandbox;
  if (!machine || machine.provider !== 'e2b') throw new Error('Screen checks need an E2B desktop. No viewer link was shared.');
  const input = Buffer.from(JSON.stringify([target.page, target.label, check])).toString('base64');
  const command = "python3 -I - " + input + " <<'O11_SCREEN'\n" + launch + "\nO11_SCREEN";
  const proof = await executeSandboxCommand(client, { action: 'exec', id: machine.id, params: { command } }, { timeoutMs: 40_000 });
  if (Reflect.get(Object(proof.data), 'exitCode') !== 0 || sandboxCommandOutput(proof).stdout.trim() !== 'screen-ready')
    throw new Error('Could not verify the requested page and visible control. Check the address, redirects and label before retrying. No viewer link was shared.');
}
