import { copyFormats } from './interaction-core';
import { liveStore } from './live-store';
import { openParentIds } from './scope';
import { workflowStore } from './workflow';

/** The formats of Copy that fit `ids` now, as the chord and the palette offer them: each with why it is off, if it is. */
export const formatsFor = (ids: readonly string[]) =>
  copyFormats(ids.length, ids.length === 1 && !openParentIds(liveStore.getSnapshot().rows.values(), workflowStore.getSnapshot()).has(ids[0]!));
