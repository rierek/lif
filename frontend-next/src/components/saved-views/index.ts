// What the first paint is followed by: the sidebar section and the title line, in one chunk. Two chunks would each pay their own
// wrapper and compress alone.
export { SavedViewHeader } from './saved-view-header';
export { SavedViewSection } from './saved-view-section';
export { SavedViewMessage } from './saved-view-message';
export { homeSearch, useOpenView } from './store';
// The command palette lists the views with the look and the numbers of the sidebar, from the same chunk.
export { useViewCounts } from './counts';
export { useViewLook } from './saved-view-list';
