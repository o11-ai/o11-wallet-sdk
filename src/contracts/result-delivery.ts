import { hitPathSchema, ownValueAt, validHitPath } from "./call-first.js";
import { z } from "zod";

/** Always applied to the public result of an already authorized receipt. Never a locator for stored data. */
export const resultReadFields = {
  resultPath: hitPathSchema.optional().describe("Read just this field of result, e.g. data.items[3].text. Omit for the whole result."),
  resultFind: z.string().min(1).max(128).optional()
    .describe("Find literal text, ignoring case, in this saved result or resultPath. Use nextOffset with the same search for more."),
  resultOffset: z.number().int().min(0).max(2_147_483_647).optional()
    .describe("Read the saved result from 0 or the previous nextOffset. Concatenate resultPage.json in order and parse once."),
};

export type ResultRead = { resultPath?: string; resultOffset?: number; resultFind?: string };
type Row = Record<string, unknown>;
export const record = (value: unknown): value is Row => !!value && typeof value === "object" && !Array.isArray(value);

// Cap the escaped text as it appears in the protocol, including quotes, newlines and non-ASCII characters.
function prefix(text: string, limit: number) {
  let end = 0, size = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0)!;
    size += code < 32 ? 6 : code === 34 || code === 92 ? 2 : code < 128 ? 1 : code < 2048 ? 2 : code < 65536 ? 3 : 4;
    if (size > limit) break;
    end += ch.length;
  }
  return text.slice(0, end);
}

/** Offsets index a single field's compact JSON, in JS string units. Only the returned cursor should be advanced. */
export function resultPage(result: unknown, { resultPath, resultOffset = 0, resultFind }: ResultRead) {
  const value = resultPath === undefined ? result : ownValueAt(result, resultPath);
  const serialized = JSON.stringify(value);
  if (serialized === undefined) return { error: "No such field in this result. Choose a path from resultPreview or omit resultPath." };
  if (resultOffset >= serialized.length || /[\uDC00-\uDFFF]/.test(serialized.charAt(resultOffset)))
    return { error: "Invalid resultOffset. Start at 0 or use nextOffset from this result and path." };
  if (resultFind !== undefined) {
    // Search the serialized field only. Keep indices in its original UTF-16 units, even for case folds
    // such as dotted I where lowercasing the entire document would shift the offsets.
    const literal = JSON.stringify(resultReadFields.resultFind.unwrap().parse(resultFind)).slice(1, -1);
    const pattern = new RegExp(literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "giu");
    pattern.lastIndex = resultOffset;
    const match = pattern.exec(serialized);
    if (!match) return { resultPath, matches: false, nextOffset: null, totalChars: serialized.length };
    let start = Math.max(0, match.index - 360);
    if (/[\uDC00-\uDFFF]/.test(serialized.charAt(start))) start--;
    const json = prefix(serialized.slice(start), 4_000);
    // Only advertise another read when a later occurrence is missing or split across this boundary.
    pattern.lastIndex = Math.max(pattern.lastIndex, start + json.length - match[0].length + 1);
    const nextOffset = pattern.exec(serialized)?.index ?? null;
    return { resultPath, offset: start, matchOffset: match.index, totalChars: serialized.length, json, nextOffset };
  }
  const json = prefix(serialized.slice(resultOffset), 6_000);
  const end = resultOffset + json.length;
  return { resultPath, offset: resultOffset, totalChars: serialized.length, json, nextOffset: end < serialized.length ? end : null };
}

// Favor short factual fields and row collections over repeated media URLs and raw response mirrors.
// This is a preview only. It never supplies input to a hit test, billing, storage or subsequent page.
function priority(key: string, value: unknown) {
  if (/^(?:raw|images?|thumbnail|avatar|video_url|icon|html|base64|metadata|headers|tracking|debug)/i.test(key)) return 4;
  if (Array.isArray(value)) return 1;
  if (record(value)) return 2;
  return typeof value === "string" && value.length > 350 ? 3 : 0;
}

const encoder = new TextEncoder();
const bytes = (value: unknown) => encoder.encode(JSON.stringify(value)).length;
type ResultList = { path: string; count: number; more?: Record<string, string> };

function rowLabel(row: Row) {
  for (const key of ["title", "name", "headline", "label"]) {
    const value = Object.hasOwn(row, key) ? row[key] : undefined;
    const label = typeof value === "string" ? value.trim() : "";
    if (label) return label;
  }
}

// Keep the full preview prefix. Give agents a way to pick an unseen row before requesting its evidence.
// Limit both the number of rows visited and the extra bytes in an escaped MCP text block.
function indexRows(result: unknown, preview: unknown, lists: ResultList[], budget: number) {
  for (const list of lists) {
    if (budget < 64) return;
    const { path } = list;
    const rows = path ? ownValueAt(result, path) : result;
    const shown = path ? ownValueAt(preview, path) : preview;
    if (!Array.isArray(rows) || !Array.isArray(shown)) continue;
    for (let i = shown.length; i < Math.min(rows.length, shown.length + 32); i++) {
      const row = rows[i];
      if (!record(row)) continue;
      const label = rowLabel(row);
      if (!label) continue;
      const key = `${path}[${i}]`;
      const text = prefix(label, 96);
      const title = text.length === label.length ? text : text + "…";
      const cost = bytes(JSON.stringify({ [key]: title })) + (list.more ? 0 : 16);
      if (cost > budget) return;
      (list.more ??= {})[key] = title;
      budget -= cost;
    }
  }
}

export function previewResult(result: unknown, budget = 4_096, indexBudget = 2_000) {
  const lists: ResultList[] = [];
  function take(value: unknown, path: string, space: number, depth: number): unknown {
    if (typeof value === "string") {
      const part = prefix(value, Math.min(space - 5, 600));
      return part.length === value.length ? value : part + "…";
    }
    if (!value || typeof value !== "object") return value;
    if (Array.isArray(value)) {
      if (lists.length < 4 && path.length <= 160 && (path ? validHitPath(path) && ownValueAt(result, path) === value : value === result))
        lists.push({ path, count: value.length });
      if (depth >= 7) return `[${value.length} items]`;
      const shown: unknown[] = [];
      let left = space - 2;
      const count = Math.min(6, value.length, Math.max(1, Math.floor(left / 400)));
      for (let i = 0; i < count && left > 16; i++) {
        const next = take(value[i], `${path}[${i}]`, Math.floor(left / (count - i)) - 1, depth + 1);
        left -= bytes(next) + 1;
        if (left >= 0) shown.push(next);
      }
      return shown;
    }
    const row = value as Row, keys = Object.keys(row);
    if (depth >= 7 || keys.length > 256) return `[${keys.length} fields]`;
    const shown: Row = Object.create(null);
    let left = space - 2;
    for (const key of keys.sort((a, b) => priority(a, row[a]) - priority(b, row[b]))) {
      if (left < 16) break;
      if (key.length > 160) continue;
      const allowance = left - bytes(key) - 2;
      if (allowance < 10) continue;
      const child = take(row[key], path ? path + "." + key : key, allowance, depth + 1);
      const size = bytes(child);
      if (size <= allowance) { shown[key] = child; left = allowance - size; }
    }
    return shown;
  }
  const resultPreview = take(result, "", budget, 0);
  indexRows(result, resultPreview, lists, indexBudget);
  return { resultPreview, resultLists: lists };
}
