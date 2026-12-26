/**
 * Where the part of an ID starts that tells the items of a project apart: after the longest configured prefix, with its hyphen. An ID of
 * no configured prefix splits at its last hyphen.
 */
export function idTailStart(id: string, prefixes: readonly string[]): number {
  const prefix = prefixes.reduce((best, p) => (p.length > best.length && id.startsWith(p) ? p : best), '');
  if (prefix) return prefix.endsWith('-') ? prefix.length - 1 : prefix.length;
  const hyphen = id.lastIndexOf('-');
  return hyphen > 0 ? hyphen : id.length;
}
