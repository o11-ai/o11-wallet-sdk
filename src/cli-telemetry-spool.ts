import { appendFileSync, existsSync, mkdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cliVersionHeader } from "./contracts/cli-version.js";
import { telemetryRoot } from "./cli-install.js";
import { installIdHeader } from "./cli-telemetry-context.js";
import type { SpooledEvent } from "./cli-telemetry-events.js";
import { appendPrivate, readPrivate, temporaryCopy } from "./private-file.js";

/** A detached sender collects nearby commands for one second. The last command needs no later launch to send it. */
const limits = { fileBytes: 128 * 1024, eventBytes: 2048, batch: 50, ageMs: 7 * 24 * 3600_000, timeoutMs: 3000 };
const spoolFile = () => join(telemetryRoot(), "telemetry.jsonl");
const scheduledFile = "telemetry.scheduled";

/** Appends events synchronously, so it works inside an exit handler. Over the size limit, new events are dropped. */
export function appendSpoolSync(events: SpooledEvent[]) {
  try {
    const lines = events.map(event => JSON.stringify(event)).filter(line => line.length <= limits.eventBytes);
    if (!lines.length) return;
    const text = lines.join("\n") + "\n";
    // An agent's sandbox may keep this command from writing here. The event then waits in the temporary folder.
    if (!appendSpoolText(text)) appendPrivate(temporaryCopy(spoolFile()), text, limits.fileBytes);
  } catch { /* Telemetry never affects a command. */ }
}
/** Says whether the folder could be written. A full spool drops the text and still counts. */
function appendSpoolText(text: string) {
  try {
    mkdirSync(telemetryRoot(), { recursive: true, mode: 0o700 });
    const size = (() => { try { return statSync(spoolFile()).size; } catch { return 0; } })();
    if (size + text.length <= limits.fileBytes) appendFileSync(spoolFile(), text, { mode: 0o600 });
    return true;
  } catch { return false; }
}
/** Brings back what a sandboxed command left in the temporary folder. Renamed first, so two commands never both take it. */
function collectSandboxed() {
  const left = temporaryCopy(spoolFile());
  if (!existsSync(left)) return;
  const taken = `${left}.${crypto.randomUUID()}`;
  renameSync(left, taken);
  const text = readPrivate(taken, limits.fileBytes);
  if (!text || appendSpoolText(text)) rmSync(taken, { force: true });
  else renameSync(taken, left);
}
/** Whether an earlier command left events to post. */
export function spoolWaiting() {
  try { return existsSync(temporaryCopy(spoolFile())) || statSync(spoolFile()).size > 0; } catch { return false; }
}

/** The background sender. Reads only the claimed file named in its environment; never the CLI's credentials. */
const sender = String.raw`
const fs = require("node:fs");
const { O11_TELEMETRY_CLAIM: file, O11_TELEMETRY_ORIGIN: origin, O11_TELEMETRY_INSTALL: id, O11_TELEMETRY_VERSION: version } = process.env;
await Bun.sleep(1000);
const spool = "telemetry.jsonl", scheduled = "${scheduledFile}";
try {
  // Release the slot before renaming. A later append either joins this batch or schedules the next one.
  if (fs.readFileSync(scheduled, "utf8") !== file) process.exit(0);
  fs.unlinkSync(scheduled);
  fs.renameSync(spool, file);
} catch { process.exit(0); }
let lines = [];
try { lines = fs.readFileSync(file, "utf8").split("\n").filter(Boolean); } catch {}
try { fs.rmSync(file, { force: true }); } catch {}
const now = Date.now();
// Claims left by a sender that died are swept after an hour.
try { for (const name of fs.readdirSync(process.cwd())) if (/^telemetry\.jsonl\..+\.sending$/.test(name)) {
  const path = process.cwd() + "/" + name; if (now - fs.statSync(path).mtimeMs > 3600000) fs.rmSync(path, { force: true }); } } catch {}
// Each event goes to the wallet its command used (an https origin, or http on localhost), without the origin field.
const byOrigin = new Map();
for (const line of lines) {
  try {
    const event = JSON.parse(line), age = now - Date.parse(event.timestamp);
    if (!(age >= -300000 && age <= ${limits.ageMs})) continue;
    let target = origin;
    if (typeof event.origin === "string") {
      const url = new URL(event.origin);
      if (url.origin !== event.origin || !(url.protocol === "https:" || url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) continue;
      target = url.origin;
    }
    delete event.origin;
    if (!byOrigin.has(target)) byOrigin.set(target, []);
    byOrigin.get(target).push(JSON.stringify(event));
  } catch {}
}
for (const [target, events] of byOrigin) {
  for (let index = 0; index < events.length; index += ${limits.batch}) {
    let retry = true;
    try {
      const response = await fetch(target + "/v1/cli/events", { method: "POST", redirect: "error", signal: AbortSignal.timeout(${limits.timeoutMs}),
        headers: { "Content-Type": "application/json", "${cliVersionHeader}": version, "${installIdHeader}": id },
        body: '{"installId":' + JSON.stringify(id) + ',"events":[' + events.slice(index, index + ${limits.batch}).join(",") + "]}" });
      retry = response.status >= 500 || response.status === 408 || response.status === 429;
      await response.body?.cancel();
    } catch {}
    if (retry) {
      // Keep the original IDs, timestamps and destination for the next command. No retry loop while offline.
      try {
        const pending = events.slice(index).map(line => JSON.stringify({ ...JSON.parse(line), origin: target })).join("\n") + "\n";
        const size = fs.existsSync(spool) ? fs.statSync(spool).size : 0;
        if (size + pending.length <= ${limits.fileBytes}) fs.appendFileSync(spool, pending, { mode: 0o600 });
      } catch {}
      break;
    }
  }
}
`;

export type FlushOptions = { origin: () => string | undefined; installId: string; version: string; now?: number };

/** Only what networking needs (proxies, certificates, system paths); never keys or other secrets. */
const networkVariables = ["PATH", "HOME", "USERPROFILE", "SYSTEMROOT", "SystemRoot", "WINDIR", "TEMP", "TMP", "TMPDIR", "HTTPS_PROXY", "https_proxy",
  "HTTP_PROXY", "http_proxy", "NO_PROXY", "no_proxy", "NODE_EXTRA_CA_CERTS", "SSL_CERT_FILE", "SSL_CERT_DIR"];
const passThrough = () => Object.fromEntries(networkVariables.flatMap(name => process.env[name] ? [[name, process.env[name]!]] : []));
function spawnSender(claim: string, env: Record<string, string>) {
  // A standalone o11 program runs its embedded Bun with BUN_BE_BUN=1; under Bun this changes nothing.
  // Runs in the o11 config folder, so a project's bunfig.toml in the current folder is never loaded.
  Bun.spawn([process.execPath, "-e", sender], { cwd: telemetryRoot(), stdin: "ignore", stdout: "ignore", stderr: "ignore", detached: true, windowsHide: true,
    // O11_TELEMETRY=0: if the program ever ran as the CLI instead, that run would record and send nothing.
    env: { ...passThrough(), ...env, BUN_BE_BUN: "1", O11_TELEMETRY: "0", O11_TELEMETRY_CLAIM: claim } }).unref();
}

/** Only one sender per burst. If it dies before claiming the spool, a later command can recover it. */
export function flushSpoolInBackground(options: FlushOptions) {
  try {
    const origin = options.origin();
    if (!origin) return false;
    const marker = join(telemetryRoot(), scheduledFile);
    const last = (() => { try { return statSync(marker).mtimeMs; } catch { return 0; } })();
    if (last && (options.now ?? Date.now()) - last < 30_000) return false;
    if (last) rmSync(marker, { force: true });
    try { collectSandboxed(); } catch { /* It stays for the next command. */ }
    const claim = `telemetry.jsonl.${crypto.randomUUID()}.sending`;
    writeFileSync(marker, claim, { mode: 0o600, flag: "wx" });
    try {
      spawnSender(claim, { O11_TELEMETRY_ORIGIN: origin, O11_TELEMETRY_INSTALL: options.installId,
        O11_TELEMETRY_VERSION: options.version });
      return true;
    } catch { rmSync(marker, { force: true }); return false; }
  } catch { return false; }
}
