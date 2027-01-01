import type { Fields } from "../types";

export const FIELD_NAMES = ["sku", "name", "code", "mrp", "channel", "po", "qty", "monthyear"];

/** {field} is required; {field?} prints nothing when empty. */
export function fill(text: string, fields: Fields): { text: string; missing: string[] } {
  const missing: string[] = [];
  const result = text.replace(/\{([a-z]+)(\?)?\}/gi, (_, name: string, optional?: string) => {
    const value = fields[name.toLowerCase()] ?? "";
    if (!value && !optional) missing.push(name.toLowerCase());
    return value;
  });
  return { text: result, missing: [...new Set(missing)] };
}

export const monthYear = (d = new Date()) => d.toLocaleDateString("en-GB", { month: "short", year: "numeric" });
