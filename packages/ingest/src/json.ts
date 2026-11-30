import { repairDeep } from "./text.ts";

export class JsonParseError extends Error {
  constructor(message: string, readonly path?: string) {
    super(path ? `${message} (${path})` : message);
    this.name = "JsonParseError";
  }
}

/**
 * Parse export JSON.
 *
 * Handles a BOM, leading whitespace and the occasional NUL byte that re-zipped
 * archives pick up. Throws a JsonParseError with a short excerpt rather than a
 * raw SyntaxError, because the coverage UI shows it verbatim.
 */
export function parseJson(text: string, path?: string): unknown {
  let body = text;
  if (body.charCodeAt(0) === 0xfeff) body = body.slice(1);
  body = body.replace(/^\u0000+/, "").trim();
  if (body === "") throw new JsonParseError("Empty file", path);
  try {
    return JSON.parse(body) as unknown;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const excerpt = body.slice(0, 120).replace(/\s+/g, " ");
    throw new JsonParseError(`${message} — starts with: ${excerpt}`, path);
  }
}

export function parseAndRepair(text: string, path?: string): unknown {
  return repairDeep(parseJson(text, path));
}

/** Instagram writes one-element arrays as bare objects in a few files. */
export function asArray(value: unknown): unknown[] {
  if (value === null || value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
