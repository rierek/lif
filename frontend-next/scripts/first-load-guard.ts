// The editor and the graph load on demand, never with the first page. A chunk name cannot tell: a
// statically imported editor is merged into another chunk and leaves no chunk of its own. So the check
// reads the modules of every chunk in the static closure of the entry (the `imports` of a chunk are its
// static imports; `dynamicImports` are not followed). `forbiddenModules` of size-baseline.json lists
// the module id patterns. vite.config.ts runs this in generateBundle: a hit fails the build.
export type ChunkInfo = { fileName: string; isEntry: boolean; imports: string[]; moduleIds: string[] };

/** One line per forbidden module found in the static closure of the entry chunks. */
export function forbiddenInFirstLoad(chunks: ChunkInfo[], patterns: RegExp[]): string[] {
  const byName = new Map(chunks.map((c) => [c.fileName, c]));
  const seen = new Set<string>();
  const visit = (name: string) => {
    const chunk = byName.get(name);
    if (!chunk || seen.has(name)) return;
    seen.add(name);
    chunk.imports.forEach(visit);
  };
  chunks.filter((c) => c.isEntry).forEach((c) => visit(c.fileName));
  return [...seen].flatMap((name) =>
    byName
      .get(name)!
      .moduleIds.filter((id) => patterns.some((p) => p.test(id)))
      .map((id) => `${id} is in ${name}, in the static closure of the entry (it must load on demand)`)
  );
}
