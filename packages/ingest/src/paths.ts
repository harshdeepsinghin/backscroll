/**
 * Path handling for exports.
 *
 * Real archives arrive in every shape imaginable: a single wrapper folder,
 * backslashes from a Windows re-zip, `__MACOSX` debris, a Facebook+Instagram
 * Accounts Center bundle. Normalising here means adapters only ever see clean,
 * relative, forward-slash paths.
 */

const IGNORED_SEGMENTS = new Set(["__MACOSX", "__MACOSX/", ".DS_Store", "Thumbs.db"]);
const IGNORED_PREFIXES = ["__MACOSX/", ".Trashes/", ".Spotlight-V100/", ".fseventsd/"];

/** Top-level folders that are part of the export proper, not a wrapper. */
const DATASET_ROOTS = new Set([
  "personal_information",
  "your_instagram_activity",
  "connections",
  "ads_information",
  "apps_and_websites_off_of_instagram",
  "logged_information",
  "security_and_login_information",
  "preferences",
  "autofill_information",
  "comments",
  "likes",
  "saved",
  "inbox",
  "messages",
  "media",
  "stories",
  "profile_photos",
  "followers_and_following",
  "other_activity",
  "content",
  "activity",
]);

export function normalizePath(input: string): string {
  let path = input.replace(/\\/g, "/");
  path = path.replace(/^\.\//, "");
  path = path.replace(/\/{2,}/g, "/");
  path = path.replace(/^\//, "");
  return path;
}

export function isIgnoredPath(path: string): boolean {
  const p = normalizePath(path);
  if (!p || p.endsWith("/")) return true;
  const segments = p.split("/");
  if (segments.some((s) => IGNORED_SEGMENTS.has(s))) return true;
  if (IGNORED_PREFIXES.some((prefix) => p.startsWith(prefix))) return true;
  return false;
}

export function isJsonPath(path: string): boolean {
  return /\.json$/i.test(path);
}

export function isHtmlPath(path: string): boolean {
  return /\.html?$/i.test(path);
}

export function isMediaPath(path: string): boolean {
  return /\.(jpe?g|png|gif|webp|heic|mp4|mov|m4v|mp3|m4a|wav|aac|ogg|pdf)$/i.test(path);
}

export function baseName(path: string): string {
  const parts = path.split("/");
  return parts[parts.length - 1] ?? path;
}

export function parentDir(path: string): string {
  const parts = path.split("/");
  parts.pop();
  return parts.join("/");
}

/**
 * Detect and remove a single wrapping folder such as
 * `instagram-username-2026-11-27-abc123/`.
 *
 * We strip only when *every* path shares the same first segment and that
 * segment is not itself a known dataset root. This also handles the
 * `your_instagram_activity/...`-only archives that some Accounts Center
 * exports produce.
 */
export function detectWrapper(paths: string[]): string {
  if (paths.length === 0) return "";
  const firstSegments = new Set<string>();
  for (const path of paths) {
    const [first] = path.split("/");
    if (first === undefined) continue;
    firstSegments.add(first);
    if (firstSegments.size > 1) return "";
  }
  const only = [...firstSegments][0];
  if (!only) return "";
  if (DATASET_ROOTS.has(only.toLowerCase())) return "";
  // A single file at the root, not a folder.
  if (paths.length === 1 && isJsonPath(paths[0] ?? "")) return "";
  return `${only}/`;
}

export function stripWrapper(path: string, prefix: string): string {
  if (prefix && path.startsWith(prefix)) return path.slice(prefix.length);
  return path;
}

/** Extract a plausible export date from the wrapper folder name. */
export function exportDateFromPath(path: string): string | null {
  const match = path.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  return `${match[1]}-${match[2]}-${match[3]}`;
}

/**
 * Group split files (`followers_1.json`, `followers_2.json`, `message_1.json`)
 * under one logical key, so adapters and the coverage UI treat them as one
 * dataset.
 */
export function logicalGroup(path: string): string {
  return path.replace(/_\d+(?=\.[a-z]+$)/i, "");
}
