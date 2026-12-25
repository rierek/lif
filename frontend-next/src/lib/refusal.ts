/** The field a refusal speaks of; `links` is a link without a direction. */
type RefusedField = 'parent' | 'prefix' | 'blockedBy' | 'blocking' | 'links';

/** How the server texts and the words of `refusalText` start, field by field; the first match counts. */
const FIELDS: readonly (readonly [RegExp, RefusedField])[] = [
  // A refused type change names the item in front of the parent rule.
  [/^((\S+: )?(parent item not found:|\S+ items (cannot have a parent|can only have .+ as parent, not ))|This parent would make a loop:)/, 'parent'],
  [/^(Not an allowed prefix\.|invalid prefix )/, 'prefix'],
  [/^(blocker item not found:|item cannot be blocked by itself|This link would make a loop: .* Remove it from Blocked by\.)/, 'blockedBy'],
  [/^((blocking )?target item not found:|item cannot block itself|This link would make a loop: .* Remove it from Blocking\.)/, 'blocking'],
  [/^(This link would make a loop:|\S+ already blocks \S+)/, 'links']
];

/**
 * The field a form puts the refusal `text` under, or `undefined` for one of no field (a hook, a gate). By the start of the text and not
 * by its words: the note of a loop speaks of parents and of blocking, whatever was refused.
 */
export const refusedField = (text: string): RefusedField | undefined => FIELDS.find(([start]) => start.test(text))?.[1];

/** A refusal of a write in plain words, for every place of the web UI that shows one; other clients read the server's text. */
export function refusalText(message: string): string {
  const allowed = /^prefix .* is not configured:.*\(allowed: \[(.*)\]\)/.exec(message)?.[1];
  if (allowed !== undefined) return `Not an allowed prefix. Allowed: ${allowed.replaceAll('"', '').replaceAll(' ', ', ')}`;
  const loop = /^(.*?)would create cycle: (?:\[([^\]]*)\]|new item both blocks and is blocked by (\S+))(?: \((.*)\))?$/.exec(message);
  if (!loop) return message;
  const [, refused, path, both, note] = loop;
  // `<new item>` is what the server calls the item that is not saved yet: one name, though it has a space.
  const ids = both ?? [...new Set(path!.match(/<new item>|\S+/g))].join(', ').replace('<new item>', 'the new item');
  const why = note ? ` Note: ${note}.` : '';
  if (refused!.startsWith('setting parent')) return `This parent would make a loop: ${ids}. Choose another parent.${why}`;
  const list = refused!.includes('blocked-by') ? 'Blocked by' : refused!.includes('blocking') ? 'Blocking' : 'Blocked by or Blocking';
  return `This link would make a loop: ${ids}. Remove it from ${list}.${why}`;
}

/** The words of a refusal where no list of a form holds the refused link (the bulk bar, the palette): nothing there to remove. */
export const withoutAdvice = (text: string): string => text.replace(/ Remove it from [^.]+\./, '');
