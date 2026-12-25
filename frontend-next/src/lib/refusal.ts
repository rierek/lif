/**
 * A refusal of a write in plain words, for every place of the web UI that shows one; other clients read the server's text. The words of a
 * link name its list, so that a form still puts them under the field (`linkValues`).
 */
export function refusalText(message: string): string {
  const allowed = /^prefix .* is not configured:.*\(allowed: \[(.*)\]\)/.exec(message)?.[1];
  if (allowed !== undefined) return `Not an allowed prefix. Allowed: ${allowed.replaceAll('"', '').replaceAll(' ', ', ')}`;
  const loop = /^(.*?)would create cycle: (?:\[([^\]]*)\]|new item both blocks and is blocked by (\S+))(?: \((.*)\))?$/.exec(message);
  if (!loop) return message;
  const [, refused, path, both, note] = loop;
  const ids = both ?? [...new Set(path!.split(' '))].join(', ');
  const why = note ? ` Note: ${note}.` : '';
  if (refused!.startsWith('setting parent')) return `This parent would make a loop: ${ids}. Choose another parent.${why}`;
  const list = refused!.includes('blocked-by') ? 'Blocked by' : refused!.includes('blocking') ? 'Blocking' : 'Blocked by or Blocking';
  return `This link would make a loop: ${ids}. Remove it from ${list}.${why}`;
}
