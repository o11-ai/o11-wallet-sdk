import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { Args } from "../lib/args.js";
import { OstackError } from "../lib/errors.js";
import { kitSkillMarker, kitSkills, kitSkillStamp } from "../lib/kit-skills.js";
import { adjusted, KIT_MARKER, kitSkillFolders, removeKitSkills, syncKits, type KitResult, type KitTarget } from "../lib/kit-sync.js";
import { print } from "../lib/output.js";
import { remote, type InstalledKit } from "../lib/remote.js";
import { shippedSkills, skillAllowed as allowed } from "../lib/skill-catalog.js";
import { matchesSkill } from "../lib/skill-integrity.js";
import { VERSION } from "../lib/version.js";

/** Where each coding agent reads personal skills from. */
export const SKILL_HOSTS = {
  claude: ".claude/skills",
  codex: ".codex/skills",
  cursor: ".cursor/skills",
  gemini: ".gemini/skills",
} as const;
type Host = keyof typeof SKILL_HOSTS;
const HOSTS = Object.keys(SKILL_HOSTS) as Host[];

/** Marks a skill folder written by this CLI, with the ostack version and content hash it holds. Folders without it are never touched. */
const MARKER = ".o11-ostack";

/**
 * The beta features granted to the signed-in person, or null when that cannot be read (signed out or offline).
 * Null means "unknown": beta skills are then left as they are rather than added or removed.
 */
async function grantedFeatures(strict = false): Promise<string[] | null> {
  try {
    return (await remote().setup()).access ?? (strict ? null : []);
  } catch {
    return null;
  }
}

const hostDir = (host: Host) => join(homedir(), SKILL_HOSTS[host]);

/**
 * A skill's files as one agent should get them. Only Claude Code reads `effort:` in a SKILL.md's front matter (it
 * runs the skill at that reasoning effort), so other agents get the file without it rather than a key their skill
 * loader may refuse; their scheduled tasks set the effort instead (`o11 ostack schedule spec`).
 */
export function forHost(host: Host, files: { path: string; text: string }[]): { path: string; text: string }[] {
  if (host === "claude") return files;
  return files.map((file) => {
    if (!file.path.endsWith("SKILL.md")) return file;
    const end = file.text.indexOf("\n---", 3);
    if (!file.text.startsWith("---\n") || end < 0) return file;
    return { ...file, text: file.text.slice(0, end).replace(/^effort:.*\n?/m, "") + file.text.slice(end) };
  });
}

function installedVersion(dir: string): string | null {
  const marker = join(dir, MARKER);
  return existsSync(marker) ? readFileSync(marker, "utf8").trim() : null;
}

/** The version plus a hash of the skill's files, so a content change in the same release still refreshes installed copies. */
function stamp(files: { path: string; text: string }[]): string {
  const hash = createHash("sha256");
  for (const file of [...files].sort((a, b) => a.path.localeCompare(b.path))) hash.update(`${file.path}\0${file.text}\0`);
  return `${VERSION} ${hash.digest("hex").slice(0, 12)}`;
}

function writeSkill(dir: string, files: { path: string; text: string }[]): void {
  rmSync(dir, { recursive: true, force: true });
  for (const file of files) {
    const target = join(dir, ...file.path.split("/"));
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, file.text);
  }
  writeFileSync(join(dir, MARKER), `${stamp(files)}\n`);
}

type Result = { host: Host; skill: string; status: "installed" | "updated" | "current" | "skipped" | "removed"; path: string; reason?: string };

function installHost(host: Host, onlyRefresh: boolean, granted: string[] | null, strict = false): Result[] {
  const root = hostDir(host);
  const results: Result[] = [];
  const shipped = shippedSkills();
  for (const shippedSkill of shipped) {
    const skill = { ...shippedSkill, files: forHost(host, shippedSkill.files) };
    const dir = join(root, skill.name);
    const link = lstatSafe(dir);
    const version = installedVersion(dir);
    const may = allowed(skill, granted);
    if (may === false) {
      // A beta playbook this person no longer has (or never had): take out the copy this CLI wrote.
      if (version !== null) {
        rmSync(dir, { recursive: true, force: true });
        results.push({ host, skill: skill.name, status: "removed", path: dir, reason: "beta access not granted" });
      }
      continue;
    }
    if ((onlyRefresh || may === null) && version === null) continue;
    if (link && !link.isSymbolicLink() && version === null) {
      results.push({ host, skill: skill.name, status: "skipped", path: dir, reason: "a folder not written by o11 is already there" });
      continue;
    }
    if (version === stamp(skill.files) && (!strict || matchesSkill(dir, skill.files, MARKER, version))) {
      results.push({ host, skill: skill.name, status: "current", path: dir });
      continue;
    }
    // Symlinks from an ostack checkout (0.6 and older) are replaced by copies the CLI keeps up to date.
    if (link?.isSymbolicLink()) rmSync(dir, { force: true });
    mkdirSync(root, { recursive: true });
    writeSkill(dir, skill.files);
    results.push({ host, skill: skill.name, status: link ? "updated" : "installed", path: dir });
  }
  // Skills a release renamed or removed.
  if (existsSync(root)) {
    const names = new Set(shipped.map((skill) => skill.name));
    for (const name of readdirSync(root)) {
      const dir = join(root, name);
      if (!names.has(name) && installedVersion(dir) !== null) {
        rmSync(dir, { recursive: true, force: true });
        results.push({ host, skill: name, status: "removed", path: dir, reason: "no longer shipped" });
      }
    }
  }
  return results;
}

function lstatSafe(path: string) {
  try {
    return lstatSync(path);
  } catch {
    return null;
  }
}

/** After `o11 update`, the first ostack command rewrites skills this CLI installed earlier. Never fails a command. */
export function refreshInstalledSkills(): Result[] {
  try {
    return HOSTS.flatMap((host) => installHost(host, true, null)).filter((result) => result.status !== "current");
  } catch {
    return [];
  }
}

/** Tells the signed-in workspace how many skills were installed: counts and agent names only. Never fails the install. */
async function reportInstall(hosts: Host[], results: Result[]): Promise<void> {
  const count = (status: Result["status"]) => results.filter((result) => result.status === status).length;
  try {
    await remote().reportInstall?.({ version: VERSION, hosts, installed: count("installed"), updated: count("updated"), skipped: count("skipped") });
  } catch {
    /* Signed out or offline: the install itself already succeeded. */
  }
}

function hostsFrom(args: Args): Host[] {
  const value = args.flags.host;
  if (value === undefined) return ["claude"];
  if (value === "auto") return HOSTS.filter((host) => existsSync(dirname(hostDir(host))));
  if (typeof value === "string" && (HOSTS as string[]).includes(value)) return [value as Host];
  throw new OstackError("invalid_flag", `--host must be one of: ${HOSTS.join(", ")}, auto.`);
}

const kitTargets = (hosts: Host[]): KitTarget[] => hosts.map((host) => ({ host, root: hostDir(host), adjust: (files) => forHost(host, files) }));
const shippedNames = () => new Set(shippedSkills().map((skill) => skill.name));

/** The added kits as skill folders, for install: never fails it. Signed out, offline or an older wallet leave kit folders as they are. */
async function kitsForInstall(hosts: Host[]): Promise<{ kits: KitResult[] } | { kits_skipped: string }> {
  try {
    return { kits: await syncKits(kitTargets(hosts), shippedNames()) };
  } catch (error) {
    return { kits_skipped: `${error instanceof Error ? error.message : "Kits could not be read."} Kit skill folders were left as they are; run "o11 ostack skills kits" to retry.` };
  }
}

function needHosts(hosts: Host[]) {
  if (hosts.length === 0) throw new OstackError("no_agent", "No coding agent folder (~/.claude, ~/.codex, ~/.cursor, ~/.gemini) was found. Pass --host.");
}

function incomplete(reason: string): never {
  throw new OstackError("skills_incomplete", reason);
}

export function strictSkills(args: Args): boolean {
  if (typeof args.flags.strict === "string") throw new OstackError("invalid_flag", "--strict takes no value.");
  return args.flags.strict === true;
}

async function requiredKits(): Promise<InstalledKit[]> {
  const client = remote();
  if (!client.installedKits) incomplete("The wallet cannot list installed kits. Update o11 and try again.");
  const kits = await client.installedKits();
  for (const kit of kits) {
    if (!kitSkills(kit).length) incomplete(`No readable skill in kit ${kit.kit}. Check the kit release.`);
  }
  return kits;
}

/** Check the actual files per agent against the same wallet snapshot that drove installation. */
function verify(hosts: Host[], granted: string[], kits: InstalledKit[]) {
  const bundled = shippedSkills().filter((skill) => allowed(skill, granted));
  const added = kits.flatMap(kitSkills);
  const expected = new Set(added.map((skill) => skill.skill));
  for (const target of kitTargets(hosts)) {
    if (kitSkillFolders(target.root).some((folder) => !expected.has(folder.skill))
      || shippedSkills().some((skill) => !allowed(skill, granted) && existsSync(join(target.root, skill.name, MARKER))))
      incomplete(`Run skills install --host ${target.host} --strict to remove obsolete managed skills.`);
    for (const skill of bundled) {
      const files = target.adjust(skill.files);
      if (!matchesSkill(join(target.root, skill.name), files, MARKER, stamp(files)))
        incomplete(`Reinstall ${skill.name} for ${target.host}. Its files are missing or changed.`);
    }
    for (const skill of added) {
      const files = adjusted(target, skill);
      const marker = kitSkillMarker(skill, kitSkillStamp({ ...skill, files }));
      if (!matchesSkill(join(target.root, skill.skill), files, KIT_MARKER, marker))
        incomplete(`Reinstall ${skill.skill} from ${skill.kit} for ${target.host}. Its files are missing or changed.`);
    }
  }
  return { hosts, bundled: bundled.length, added: added.length };
}

export async function checkSkills(args: Args, granted?: string[]) {
  const hosts = hostsFrom(args);
  needHosts(hosts);
  if (!granted) incomplete("The wallet did not confirm skill access. Check your connection.");
  return verify(hosts, granted, await requiredKits());
}

async function strictInstall(hosts: Host[]) {
  const [granted, added] = await Promise.all([grantedFeatures(true), requiredKits()]);
  if (!granted) incomplete("The wallet did not confirm skill access. Check your connection.");
  for (const host of hosts) {
    for (const name of [...shippedNames(), ...added.flatMap(kitSkills).map((skill) => skill.skill)]) {
      const folder = join(hostDir(host), name);
      if (lstatSafe(folder)?.isSymbolicLink() || [MARKER, KIT_MARKER].some((m) => lstatSafe(join(folder, m))?.isSymbolicLink()))
        incomplete(`Left the link at ${host}/${name} alone. Resolve the conflict before installing.`);
    }
  }
  const results = hosts.flatMap((host) => installHost(host, false, granted, true));
  const kits = await syncKits(kitTargets(hosts), shippedNames(), added, true);
  const issue = [...results, ...kits].find((result) => result.status === "skipped" || result.status === "failed");
  if (issue) incomplete(`Could not install ${issue.skill} for ${issue.host}. Check the folder and retry.`);
  const verified = verify(hosts, granted, added);
  await reportInstall(hosts, results);
  return { results, kits, verified };
}

/**
 * `o11 ostack skills install [--host claude|codex|cursor|gemini|auto]` copies the ostack skills and every kit the
 * workspace added; `skills kits` copies the kits only; `skills status`; `skills uninstall`.
 */
export async function skillsCommand(args: Args): Promise<void> {
  const sub = args.positionals[1] ?? "status";
  if (sub !== "install" && args.flags.strict !== undefined) throw new OstackError("invalid_flag", "Use --strict with skills install.");
  if (sub === "install") {
    const hosts = hostsFrom(args);
    needHosts(hosts);
    if (strictSkills(args)) return print({ version: VERSION, ...await strictInstall(hosts) });
    const granted = await grantedFeatures();
    const results = hosts.flatMap((host) => installHost(host, false, granted));
    await reportInstall(hosts, results);
    return print({ version: VERSION, results, ...await kitsForInstall(hosts), next: 'Agents: read the installed ostack-setup/SKILL.md (path above) and follow it now; this session may not load new skills until it restarts. People: ask your agent to "set up ostack".' });
  }
  if (sub === "kits") {
    const hosts = hostsFrom(args);
    needHosts(hosts);
    const results = await syncKits(kitTargets(hosts), shippedNames());
    return print({ results, next: "Each kit skill is a folder in your agent's skills folder, with the team's and your own files merged in. Run this again after the kit or its files change." });
  }
  if (sub === "status") {
    const names = shippedSkills().map((skill) => skill.name);
    const installed = HOSTS.flatMap((host) => names.map((name) => ({ host, skill: name, path: join(hostDir(host), name), version: installedVersion(join(hostDir(host), name)) })))
      .filter((item) => item.version !== null);
    const kits = HOSTS.flatMap((host) => kitSkillFolders(hostDir(host)).map(({ skill, kit, stamp, path }) => ({ host, skill, kit, release: stamp.split(" ")[1] ?? "", path })));
    return print({ version: VERSION, skills: names, installed, kits });
  }
  if (sub === "uninstall") {
    const removed: string[] = [];
    for (const host of HOSTS) {
      for (const skill of shippedSkills()) {
        const dir = join(hostDir(host), skill.name);
        if (installedVersion(dir) !== null) {
          rmSync(dir, { recursive: true, force: true });
          removed.push(dir);
        }
      }
    }
    removed.push(...removeKitSkills(HOSTS.map(hostDir)));
    return print({ removed, kept: "Workspaces, added kits and the team's setup in the wallet were left alone." });
  }
  throw new OstackError("unknown_command", "Use: o11 ostack skills install|kits [--host claude|codex|cursor|gemini|auto] | status | uninstall.");
}
