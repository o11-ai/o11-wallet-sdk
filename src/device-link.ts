// Keep the Codex code on the machine running the authenticated CLI. Neither the URL nor a preview GET contains it.
export function deviceLink(code: string, consumed?: () => Promise<void>) {
  if (!/^[A-Z0-9]{4}-[A-Z0-9]{4,6}$/.test(code)) throw new Error('Invalid device code');
  const nonce = crypto.randomUUID(), secret = crypto.randomUUID();
  const until = Date.now() + 15 * 60_000;
  let used = false;
  const headers = {
    'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'`,
  };
  const server = Bun.serve({ hostname: '127.0.0.1', port: 0, maxRequestBodySize: 128, async fetch(request) {
    const url = new URL(request.url);
    const invalid = () => new Response('Link unavailable. Ask your agent for a new Codex link.', { status: 410, headers });
    if (url.origin !== server.url.origin || url.pathname !== '/connect/codex' || url.search || used || Date.now() >= until) return invalid();
    if (request.method === 'GET') {
      return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Connect Codex to o11</title><style nonce="${nonce}">body{font:17px/1.5 system-ui;max-width:28rem;margin:12vh auto;padding:1rem;color:#202020}h1{font-size:1.6rem}code{font-size:1.8rem}a{color:inherit}</style>
<h1>Connect Codex to o11</h1><p id="status" role="status">Checking this link…</p><div hidden id="next"><code></code>
<p>Enter this code on OpenAI to let o11 use Codex on new VMs. Only continue if you requested this on this computer.</p>
<a rel="noreferrer" href="https://auth.openai.com/codex/device">Continue to OpenAI</a></div>
<script nonce="${nonce}">const key=location.hash.slice(1);history.replaceState(null,'',location.pathname);
const msg=document.querySelector('#status');
async function reveal(){
 if(!key)throw Error();
 const r=await fetch(location.pathname,{method:'POST',body:key,redirect:'error',credentials:'omit'});
 if(!r.ok)throw Error();
 document.querySelector('code').textContent=await r.text();document.querySelector('#next').hidden=false;msg.hidden=true;
}
reveal().catch(()=>{msg.textContent='This link expired or was already opened. Ask your agent for a new link.'})</script></html>`,
        { headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8' } });
    }
    if (request.method !== 'POST' || request.headers.get('origin') !== server.url.origin ||
        await request.text() !== secret || used || Date.now() >= until) return invalid();
    used = true;
    await consumed?.().catch(() => undefined);
    return new Response(code, { headers });
  } });
  return { url: new URL('/connect/codex#' + secret, server.url).href, close: () => server.stop(true) };
}
