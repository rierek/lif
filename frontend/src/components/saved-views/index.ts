// What the first paint is followed by: the sidebar section and the title line, in one chunk. Two chunks would each pay their own
// wrapper and compress alone.
export { SavedViewHeader } from './saved-view-header';
export { SavedViewSection } from './saved-view-section';
export { SavedViewMessage } from './saved-view-message';
export { homeSearch, useOpenView } from './store';
// The feed of the integrity report follows the first paint too: a chunk of its own would pay its own wrapper.
export { checkIntegrity, startIntegrityFeed } from '@/lib/integrity-feed';
// The command palette lists the views with the look and the numbers of the sidebar, from the same chunk.
export { useViewCounts } from './counts';
export { useViewLook } from './saved-view-list';
