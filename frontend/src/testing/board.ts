// Sample data of the Board stories. Fixed values only: no random numbers, no clock.
// It uses the statuses, types and priorities of the fake workflow in items.ts. This folder never ships.
import type { ItemRowFragment } from '@/graphql/generated';

type Fixture = Partial<ItemRowFragment> & Pick<ItemRowFragment, 'id' | 'title'>;

let tick = 0;
/** A row with the defaults of a new item; the same shape as `row()` of items.ts. Each row is a few hours newer than the one before. */
function row(f: Fixture): ItemRowFragment {
  tick++;
  const stamp = new Date(Date.UTC(2026, 9, 1, 9 + tick * 5)).toISOString();
  return {
    slug: f.id,
    status: 'todo',
    type: 'task',
    priority: 'normal',
    tags: [],
    createdAt: stamp,
    updatedAt: stamp,
    order: `a${tick}`,
    etag: `etag-${f.id}`,
    parentId: null,
    blockingIds: [],
    blockedByIds: [],
    archived: false,
    ...f
  };
}

/** The type names a story groups by; the story files may not spell a type name out. */
export const boardGroup = { milestone: 'milestone', epic: 'epic', feature: 'feature' } as const;
/** The status names the play functions look for. */
export const boardStatus = { progress: 'in-progress', todo: 'todo', draft: 'draft', completed: 'completed', scrapped: 'scrapped' } as const;

const done = (id: string, parentId: string | null, title: string, extra: Partial<ItemRowFragment> = {}) => row({ id, status: 'completed', parentId, title, ...extra });

/**
 * One milestone, three epics (two in progress at the same time, one draft), four features, and the tasks and bugs below them:
 * 26 completed (more than the 20 a column shows), two blocked, two long titles, three without an epic.
 */
export const boardRows: ItemRowFragment[] = [
  row({ id: 'bd-m01', type: 'milestone', status: 'in-progress', priority: 'high', title: 'Release 0.23: the board and the roadmap phases' }),

  // Epic 1: the board itself, in progress.
  row({ id: 'bd-e01', type: 'epic', status: 'in-progress', priority: 'high', parentId: 'bd-m01', title: 'Board view' }),
  row({ id: 'bd-f01', type: 'feature', status: 'in-progress', parentId: 'bd-e01', title: 'Drag and drop between columns' }),
  row({ id: 'bd-f02', type: 'feature', parentId: 'bd-e01', title: 'Moves without a mouse' }),
  done('bd-t01', 'bd-f01', 'Sketch the card layout on paper'),
  done('bd-t02', 'bd-f01', 'Pick the drag library'),
  done('bd-t03', 'bd-f01', 'Highlight the cell under the pointer'),
  done('bd-t04', 'bd-f01', 'Dim the cells that refuse the drop'),
  done('bd-t05', 'bd-f01', 'Cancel a drag with Escape'),
  done('bd-t06', 'bd-f01', 'Show the drop hint line during a drag'),
  done('bd-t46', 'bd-f01', 'Remember which cell the pointer left'),
  row({ id: 'bd-t07', status: 'in-progress', priority: 'high', parentId: 'bd-f01', title: 'Ask for the summary when a card lands in Completed', tags: ['web'] }),
  row({ id: 'bd-t08', status: 'in-progress', parentId: 'bd-f01', title: 'Keep the scroll position of the board while a card moves' }),
  row({ id: 'bd-b01', type: 'bug', status: 'in-progress', priority: 'critical', parentId: 'bd-f01', title: 'A dropped card jumps back to its old column after a reload', tags: ['web'] }),
  row({ id: 'bd-t09', parentId: 'bd-f01', title: 'Order the cards of a column by priority, type and title', blockedByIds: ['bd-t07'] }),
  row({ id: 'bd-t10', status: 'draft', priority: 'low', parentId: 'bd-f01', title: 'Let a card be dragged to another board lane' }),
  done('bd-t11', 'bd-f02', 'List the keys the board answers to'),
  done('bd-t12', 'bd-f02', 'Roving tab stop over the cards'),
  row({ id: 'bd-t13', priority: 'high', parentId: 'bd-f02', title: 'Move the focused card one column with Shift and the arrow keys' }),
  row({ id: 'bd-t14', parentId: 'bd-f02', title: 'Open the status menu of a card with the S key' }),
  row({ id: 'bd-b02', type: 'bug', parentId: 'bd-f02', title: 'The focus ring of a card is clipped by the sticky column header' }),
  row({ id: 'bd-t15', status: 'draft', parentId: 'bd-f02', title: 'Announce a move to screen readers', tags: ['a11y'] }),
  done('bd-t16', 'bd-e01', 'Decide which items the board shows'),
  done('bd-t17', 'bd-e01', 'Write the design brief of the board'),
  done('bd-t18', 'bd-e01', 'Count the cards of a column in its header'),
  done('bd-t19', 'bd-e01', 'Cap the Completed column at 20 cards'),
  done('bd-t47', 'bd-e01', 'Add the Group by control to the view settings'),
  row({ id: 'bd-t20', status: 'in-progress', parentId: 'bd-e01', title: 'Group the board by epic, feature, priority or type, with the lane header showing how far its items are' }),
  row({ id: 'bd-t21', parentId: 'bd-e01', title: 'Show the board in a docked side sheet on a wide screen' }),
  row({ id: 'bd-t22', status: 'draft', priority: 'deferred', parentId: 'bd-e01', title: 'Save the grouping in the address of the page' }),

  // Epic 2: roadmap phases, in progress at the same time.
  row({ id: 'bd-e02', type: 'epic', status: 'in-progress', parentId: 'bd-m01', title: 'Roadmap phases' }),
  row({ id: 'bd-f03', type: 'feature', status: 'in-progress', parentId: 'bd-e02', title: 'Phase lines on the roadmap' }),
  done('bd-t23', 'bd-f03', 'Draw a line per release'),
  done('bd-t24', 'bd-f03', 'Fold a finished phase'),
  done('bd-t25', 'bd-f03', 'Count the open items of a phase'),
  done('bd-t26', 'bd-f03', 'Colour the phase of the release in progress'),
  done('bd-t27', 'bd-f03', 'Keep the phase lines after a reload'),
  done('bd-t48', 'bd-f03', 'Test the phase lines on a phone'),
  row({ id: 'bd-t28', status: 'in-progress', parentId: 'bd-f03', title: 'Move an item to another phase from its menu' }),
  row({ id: 'bd-t29', parentId: 'bd-f03', title: 'Show the dates of a phase when the milestone has them' }),
  row({ id: 'bd-b03', type: 'bug', priority: 'high', parentId: 'bd-f03', title: 'The progress bar of an empty phase shows a full bar', blockedByIds: ['bd-t28'] }),
  row({ id: 'bd-t30', status: 'scrapped', priority: 'low', parentId: 'bd-f03', title: 'Draw the phases as a Gantt chart' }),
  done('bd-t31', 'bd-e02', 'Name the phases of the roadmap'),
  done('bd-t32', 'bd-e02', 'Read the milestone of an item from its parent chain'),
  done('bd-t33', 'bd-e02', 'Hide the types that the roadmap does not list'),
  done('bd-t34', 'bd-e02', 'Show the progress of a container as done over all'),
  done('bd-t35', 'bd-e02', 'Write the convention of the roadmap'),
  row({ id: 'bd-t36', parentId: 'bd-e02', title: 'Compare the roadmap with the terminal view, then list every difference in what a person sees before they open an item' }),
  row({ id: 'bd-t37', status: 'draft', priority: 'low', parentId: 'bd-e02', title: 'Export a phase as Markdown' }),

  // Epic 3: a draft; nothing is under way.
  row({ id: 'bd-e03', type: 'epic', status: 'draft', parentId: 'bd-m01', title: 'Release notes' }),
  row({ id: 'bd-f04', type: 'feature', status: 'draft', parentId: 'bd-e03', title: 'Draft the notes from the completed items' }),
  row({ id: 'bd-t38', status: 'draft', parentId: 'bd-f04', title: 'Group the completed items by type' }),
  row({ id: 'bd-t39', status: 'draft', parentId: 'bd-f04', title: 'Take the summary of an item as its line in the notes' }),
  row({ id: 'bd-t40', status: 'draft', priority: 'low', parentId: 'bd-e03', title: 'Find a place for the notes on the site' }),
  row({ id: 'bd-t41', status: 'scrapped', priority: 'low', parentId: 'bd-e03', title: 'Generate the notes with a language model' }),

  // No epic: under the milestone, or under nothing.
  done('bd-t42', 'bd-m01', 'Bump the version in the documentation'),
  row({ id: 'bd-t44', priority: 'high', parentId: 'bd-m01', title: 'Check the web interface in the dark theme before the release' }),
  row({ id: 'bd-t45', status: 'scrapped', priority: 'low', title: 'Support a user-defined colour for a status' })
];
