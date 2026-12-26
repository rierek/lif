// The editor and the graph load on demand, never with the first page. A chunk name cannot tell: a
// statically imported editor is merged into another chunk and leaves no chunk of its own. So the check
// reads the modules of every chunk in the static closure of the entry (the `imports` of a chunk are its
// static imports; `dynamicImports` are not followed). `forbiddenModules` of size-baseline.json lists
// the module id patterns. vite.config.ts runs this in generateBundle: a hit fails the build.
export type ChunkInfo = { fileName: string; isEntry: boolean; imports: string[]; moduleIds: string[] };

/** The patterns write paths with `/`; a module id from Windows may use `\`, which would pass every one of them. */
const matches = (pattern: RegExp, id: string) => pattern.test(id.replaceAll('\\', '/'));

/** One line per forbidden module found in the static closure of the `roots`, `of` naming them. */
function forbiddenInClosure(chunks: ChunkInfo[], roots: ChunkInfo[], patterns: RegExp[], of: string): string[] {
  const byName = new Map(chunks.map((c) => [c.fileName, c]));
  const seen = new Set<string>();
  const visit = (name: string) => {
    const chunk = byName.get(name);
    if (!chunk || seen.has(name)) return;
    seen.add(name);
    chunk.imports.forEach(visit);
  };
  roots.forEach((c) => visit(c.fileName));
  return [...seen].flatMap((name) =>
    byName
      .get(name)!
      .moduleIds.filter((id) => patterns.some((p) => matches(p, id)))
      .map((id) => `${id} is in ${name}, in the static closure of ${of} (it must load on demand)`)
  );
}

/** What loads with the first page: the closure of the entry chunks. */
export const forbiddenInFirstLoad = (chunks: ChunkInfo[], patterns: RegExp[]) =>
  forbiddenInClosure(chunks, chunks.filter((c) => c.isEntry), patterns, 'the entry');

/**
 * What loads with a lazy part, the chunks that hold `part`: a view a phone shows must not bring what only the desktop draws with.
 * A part no chunk holds is a finding too: the check must not pass empty.
 */
export function forbiddenWithPart(chunks: ChunkInfo[], part: RegExp, patterns: RegExp[]): string[] {
  const roots = chunks.filter((c) => c.moduleIds.some((id) => matches(part, id)));
  return roots.length ? forbiddenInClosure(chunks, roots, patterns, String(part)) : [`no chunk holds ${part}: its closure cannot be checked`];
}
