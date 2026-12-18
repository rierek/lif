// Documentation and test support never ship. vite.config.ts runs this in generateBundle: a module of
// theirs in any chunk fails the build. Like first-load-guard.ts it reads `moduleIds` of each chunk.
import type { ChunkInfo } from './first-load-guard';

// Stories, src/design (docs), src/testing (fakes) and the packages only they use. Matches a module id of
// a plain or a pnpm layout; the unscoped `storybook` package is a folder name, so it needs its own branch.
const notShipped = /\.stories\.|[\\/]src[\\/](?:design|testing)[\\/]|[\\/](?:@storybook|@vitest|@testing-library)[\\/+]|[\\/]node_modules[\\/]storybook[\\/]/;

/** One line per documentation or test module found in any chunk. */
export function shippedNonProduct(chunks: Pick<ChunkInfo, 'fileName' | 'moduleIds'>[]): string[] {
  return chunks.flatMap((c) => c.moduleIds.filter((id) => notShipped.test(id)).map((id) => `${c.fileName} contains ${id}`));
}
