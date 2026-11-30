export function valueAt(value: unknown, path: string): unknown {
  const segments = path
    .replace(/^\$\.?/, "")
    .replace(/\[(\d+)\]/g, ".$1")
    .split(".")
    .filter(Boolean);
  let current: unknown = value;
  for (const key of segments) {
    if (["__proto__", "prototype", "constructor"].includes(key))
      throw new Error("Invalid data path");
    if (!current || typeof current !== "object") return undefined;
    current = Reflect.get(current, key);
  }
  return current;
}
