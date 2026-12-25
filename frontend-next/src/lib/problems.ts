// What the Problems page says about a finding and which way out it offers. Pure: the report comes from the server, which judges;
// here is only grouping, the sentence and the one button. No React, no write.
import type { IntegrityReportFragment } from '@/graphql/views/generated';
import type { ItemPatch, Row } from '@/lib/live-store';

export type Finding = IntegrityReportFragment['findings'][number];

/** A piece of a sentence: text, or an item (without `title`: no item of this ID exists). */
export type Part = string | { id: string; title?: string };

/** A link between two items, as the file of `owner` declares it: `waiting` waits for `blocker`. */
export interface Link {
  owner: string;
  field: 'blockedBy' | 'blocking';
  waiting: string;
  blocker: string;
}

export type Way =
  | { kind: 'copy'; what: 'text' | 'path'; text: string }
  | { kind: 'unlink'; link: Link }
  /** `moves`: the items of the loop that stand under the next one: another parent breaks it too. */
  | { kind: 'loop'; links: Link[]; moves: string[] }
  | { kind: 'tag'; id: string; tag: string }
  | { kind: 'unparent'; id: string }
  | { kind: 'edit'; id: string }
  /** The palette at that step of the item. */
  | { kind: 'step'; step: 'status' | 'type' | 'priority' | 'parent'; id: string };

export interface Problem {
  /** The same finding keeps its key over reports. */
  key: string;
  finding: Finding;
  group: Group;
  sentence: Part[];
  /** A second line under the sentence: the words of the reader of a file. */
  detail?: string;
  /** Missing: no button, such as where the way out is a palette step this build lacks. */
  way?: Way;
}

/** The groups in the order of the page. */
export const GROUPS = ['Files', 'Links', 'Values', 'Project settings', 'Attachments', 'Missing details', 'Links that are not needed', 'Other'] as const;
export type Group = (typeof GROUPS)[number];

/** What the live items and the configuration tell the page. */
export interface Context {
  rows: ReadonlyMap<string, Row>;
  /** Types that take no parent at all. */
  takesNoParent: (type: string) => boolean;
  allowedParents: (type: string) => readonly string[];
}

const SETTINGS = new Set(['default-type', 'default-effort', 'theme', 'default-priority', 'default-tags', 'status-color', 'type-color', 'prefix-consistency']);
const UNKNOWN = new Set(['unknown-status', 'unknown-type', 'unknown-priority']);
const DETAILS = new Set(['required-field', 'commit-not-found', 'commit-unverified', 'parentless']);
const FILES = new Set(['unreadable-file', 'duplicate-id', 'file-id-mismatch']);
const LINKS = new Set(['broken-link', 'self-link', 'cycle']);

function groupOf({ rule, itemIds }: Finding): Group {
  if (FILES.has(rule)) return 'Files';
  if (LINKS.has(rule)) return 'Links';
  if (SETTINGS.has(rule) || (UNKNOWN.has(rule) && itemIds.length === 0)) return 'Project settings';
  if (UNKNOWN.has(rule) || rule === 'invalid-tag' || rule === 'invalid-parent') return 'Values';
  if (rule === 'attachment-orphan') return 'Attachments';
  if (DETAILS.has(rule)) return 'Missing details';
  return rule === 'redundant-edge' ? 'Links that are not needed' : 'Other';
}

export const keyOf = (f: Finding) => JSON.stringify([f.rule, f.itemIds, f.field, f.value, f.file, f.worktree]);

const quote = (part: Part): Part[] => (typeof part === 'string' || part.title === undefined ? [part] : ['“', part, '”']);

/** The link between `blocker` and `waiting`, on the live item whose file declares it; with none, on the waiting one. */
export function linkOf(rows: ReadonlyMap<string, Row>, blocker: string, waiting: string): Link {
  const onBlocker = !rows.get(waiting)?.blockedByIds.includes(blocker) && rows.get(blocker)?.blockingIds.includes(waiting);
  return onBlocker ? { owner: blocker, field: 'blocking', waiting, blocker } : { owner: waiting, field: 'blockedBy', waiting, blocker };
}

/** The change that takes `link` out of the file of its owner, and the one that puts it back. */
export function unlinkPatch({ field, waiting, blocker }: Link): { patch: ItemPatch; back: ItemPatch } {
  return field === 'blockedBy'
    ? { patch: { removeBlockedBy: [blocker] }, back: { addBlockedBy: [blocker] } }
    : { patch: { removeBlocking: [waiting] }, back: { addBlocking: [waiting] } };
}

/** The links of a loop that its live items declare. */
function loopLinks(rows: ReadonlyMap<string, Row>, ids: readonly string[]): Link[] {
  const links: Link[] = [];
  ids.forEach((blocker, i) => {
    const waiting = ids[(i + 1) % ids.length]!;
    if (rows.get(waiting)?.blockedByIds.includes(blocker) || rows.get(blocker)?.blockingIds.includes(waiting)) links.push(linkOf(rows, blocker, waiting));
  });
  return links;
}

/** The sentence and the way out of one finding. A rule the page does not know shows the server's words. */
export function describe(finding: Finding, context: Context): Problem {
  const { rule, itemIds, field, value, file, text, fixable, conflictLine, worktree } = finding;
  const titles = new Map(finding.items.map((item) => [item.id, item.title]));
  const ref = (id: string): Part => ({ id, title: titles.get(id) });
  const [first, second] = itemIds;
  const x = first === undefined ? [] : quote(ref(first));
  const copy: Way = { kind: 'copy', what: 'text', text };
  const row = first === undefined ? undefined : context.rows.get(first);
  const done = (sentence: Part[], way: Way | null = copy): Problem => ({ key: keyOf(finding), finding, group: groupOf(finding), sentence, way: way ?? undefined });

  /** The way out of a bad parent: another one, or none for a type that takes none. */
  const reparent = (id: string): Way => (row && context.takesNoParent(row.type) ? { kind: 'unparent', id } : { kind: 'step', step: 'parent', id });
  if (rule === 'unreadable-file') {
    const why =
      conflictLine > 0
        ? `: it holds Git conflict markers from line ${conflictLine}. Resolve them in the file, then this entry goes by itself.`
        : '. Repair it in an editor, then this entry goes by itself.';
    const where = worktree ? ` It lies in the worktree ${worktree}.` : '';
    // A file of a worktree may not be linked to the item yet: the server then takes its changes.
    const known: Part[] = first === undefined || worktree ? [] : [' The web UI shows the last known state of ', ...x, '. Changes to it are refused.'];
    const problem = done([`${file} cannot be read${why}${where}`, ...known], { kind: 'copy', what: 'path', text: file });
    return conflictLine > 0 ? problem : { ...problem, detail: finding.reason };
  }
  if (rule === 'broken-link' || rule === 'self-link') {
    const self = rule === 'self-link';
    const target = ref(value || first!);
    const sentence: Part[] =
      field === 'parent'
        ? self
          ? [...x, ' is its own parent.']
          : ['The parent of ', ...x, ', ', target, ', does not exist.']
        : [...x, field === 'blocking' ? ' blocks ' : ' waits for ', ...(self ? ['itself.'] : [target, ', which does not exist.'])];
    if (!fixable) return done([...sentence, ' Its file was renamed by hand, see Files.'], null);
    if (field === 'parent') return done(sentence, reparent(first!));
    const other = value || first!;
    const link: Link = field === 'blocking' ? { owner: first!, field: 'blocking', waiting: other, blocker: first! } : { owner: first!, field: 'blockedBy', waiting: first!, blocker: other };
    return done(sentence, { kind: 'unlink', link });
  }
  if (rule === 'cycle') {
    const names = itemIds.flatMap((id, i): Part[] => [...(i ? [', '] : []), ...quote(ref(id))]);
    const path = finding.via.length ? finding.via : itemIds;
    const links = loopLinks(context.rows, path);
    // The items that stand under the next one of the loop.
    const moves = field.includes('parent') ? path.filter((id, i) => context.rows.get(id)?.parentId === path[(i + 1) % path.length]) : [];
    const way: Way | null = links.length || moves.length ? { kind: 'loop', links, moves } : null;
    if (field === 'parent') return done(['These items are parents of each other: ', ...names, '.'], way);
    const sentence: Part[] = ['These items wait for each other: ', ...names, '.'];
    // A loop through a parent makes sense only with the parent and child that close it: a parent waits for its children.
    const child = field === 'blocking+parent' ? moves[0] : undefined;
    if (child !== undefined) {
      const parent = context.rows.get(child)!.parentId!;
      sentence.push(' ', ...quote(ref(child)), ' stands under ', ...quote(ref(parent)), ', and a parent waits for its children.');
    }
    return done(sentence, way);
  }
  if (rule === 'redundant-edge' && first !== undefined && second !== undefined) {
    const through = finding.via.flatMap((id, i): Part[] => [...(i ? [', '] : []), ...quote(ref(id))]);
    return done([...quote(ref(second)), ' waits for ', ...x, '. This also holds through ', ...through, '.'], {
      kind: 'unlink',
      link: linkOf(context.rows, first, second)
    });
  }
  // It names no item and offers nothing.
  if (rule === 'commit-unverified') return done([text], null);
  // The same rules name a setting of the project (no item): the server's words.
  if (first === undefined) return done([text]);
  if (UNKNOWN.has(rule))
    return done([...x, ` has the ${field} “${value}”, which this project lacks.`], { kind: 'step', step: field as 'status' | 'type' | 'priority', id: first });
  if (rule === 'invalid-tag') return done([...x, ` has the tag “${value}”, which is not allowed.`], { kind: 'tag', id: first, tag: value });
  if (rule === 'invalid-parent') {
    const parent = second === undefined ? undefined : context.rows.get(second);
    const kind = (of: Row | undefined) => (of ? ` (${of.type})` : '');
    return done(
      [...x, `${kind(row)} cannot stand under `, ...quote(ref(second ?? value)), `${kind(parent)}.`],
      reparent(first)
    );
  }
  if (rule === 'required-field') {
    // `field` lists the missing keys, `value` is the status that asks for them.
    const keys = field.split(', ').map((key) => `“${key}”`);
    const named = keys.length === 1 ? `${keys[0]} is` : `${keys.slice(0, -1).join(', ')} and ${keys.at(-1)} are`;
    return done([...x, ` is ${value}, but ${named} missing. Add the ${keys.length === 1 ? 'key' : 'keys'} in Edit.`], { kind: 'edit', id: first });
  }
  if (rule === 'commit-not-found') return done([...x, ` names the commit ${value} in “${field}”, which this repository does not have.`], { kind: 'edit', id: first });
  if (rule === 'parentless') {
    const allowed = row ? context.allowedParents(row.type) : [];
    return done([...x, ` has no parent.${allowed.length ? ` Allowed: ${allowed.join(', ')}.` : ''}`], { kind: 'step', step: 'parent', id: first });
  }
  return done([text]);
}

/** Every finding of the report in its order. Findings about the same thing get a number each, so each row has a key of its own. */
export function describeAll(findings: readonly Finding[], context: Context): Problem[] {
  const seen = new Map<string, number>();
  return findings.map((finding) => {
    const problem = describe(finding, context);
    const nth = (seen.get(problem.key) ?? 0) + 1;
    seen.set(problem.key, nth);
    return nth === 1 ? problem : { ...problem, key: `${problem.key}${nth}` };
  });
}

/** The findings of one half (errors or warnings) by group, in the order of the page; the server's order within. */
export function grouped(problems: readonly Problem[], warning: boolean): { group: Group; problems: Problem[] }[] {
  const of = new Map<Group, Problem[]>(GROUPS.map((group) => [group, []]));
  for (const problem of problems) if (problem.finding.warning === warning) of.get(problem.group)!.push(problem);
  return GROUPS.flatMap((group) => (of.get(group)!.length ? [{ group, problems: of.get(group)! }] : []));
}

/** The words of the head: "3 errors, 44 warnings", "No errors, 2 warnings", or nothing without findings. */
export function summary(errors: number, warnings: number): string {
  const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  if (!errors && !warnings) return '';
  return [errors ? count(errors, 'error') : 'No errors', ...(warnings ? [count(warnings, 'warning')] : [])].join(', ');
}

/** The sentence as plain text, for the name of a button. */
export const plain = (parts: readonly Part[]) => parts.map((part) => (typeof part === 'string' ? part : (part.title ?? part.id))).join('');

/**
 * Where the focus goes when the row `gone` leaves: the next row left after it in the order the rows showed (`before`), in its group
 * or a later one, else nothing (the page title).
 */
export function nextKey(before: readonly string[], now: ReadonlySet<string>, gone: string): string | undefined {
  const at = before.indexOf(gone);
  return at < 0 ? undefined : before.slice(at + 1).find((key) => now.has(key));
}
