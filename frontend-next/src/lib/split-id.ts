/** A last part longer than this is no random ID part: the prefix has no hyphen before it. */
const LONGEST_PART = 8;
/** What is kept of an ID without such a part. */
const KEPT = 6;

/**
 * Where the part of an ID starts that tells the items of a project apart and that a short room keeps: at the last hyphen, or, where no
 * short part follows one, the last characters.
 */
export function idTailStart(id: string): number {
  const hyphen = id.lastIndexOf('-');
  return hyphen > 0 && id.length - hyphen - 1 <= LONGEST_PART ? hyphen : Math.max(0, id.length - KEPT);
}
