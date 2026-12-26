/** An ID as its prefix and what follows the last hyphen, which tells the items of a project apart: a short room cuts the first. */
export function splitId(id: string): [head: string, tail: string] {
  const hyphen = id.lastIndexOf('-');
  return hyphen > 0 ? [id.slice(0, hyphen), id.slice(hyphen)] : [id, ''];
}
