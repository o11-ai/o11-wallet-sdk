import { createHash } from "node:crypto";
import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { KitSkillFile } from "./kit-skills.js";

/** A marker identifies the installer. A usable copy also needs the entry point and all its referenced files. */
export function matchesSkill(dir: string, files: KitSkillFile[], marker: string, stamp: string): boolean {
  try {
    if (!lstatSync(dir).isDirectory() || !lstatSync(join(dir, marker)).isFile()
      || readFileSync(join(dir, marker), "utf8").trim() !== stamp) return false;
    if (!files.some((file) => file.path === "SKILL.md" && "text" in file && file.text.trim())) return false;
    return files.every((file) => {
      const parts = file.path.split("/");
      let path = dir;
      for (const part of parts.slice(0, -1)) {
        path = join(path, part);
        if (!lstatSync(path).isDirectory()) return false;
      }
      const target = join(dir, file.path);
      const stat = lstatSync(target);
      if (!stat.isFile()) return false;
      if ("text" in file) return stat.size === Buffer.byteLength(file.text) && readFileSync(target).equals(Buffer.from(file.text));
      return stat.size === file.binary.sizeBytes && createHash("sha256").update(readFileSync(target)).digest("hex") === file.binary.sha256;
    });
  } catch {
    return false;
  }
}
