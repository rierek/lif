import { Check } from 'lucide-react';
import { useMemo } from 'react';
import type { DataViewState } from '@/components/data-view/data-view';
import { isFiltered } from '@/components/find/facet-state';
import { FoundNothing } from '@/components/find/found-nothing';
import { ItemRoadmap } from '@/components/roadmap/item-roadmap';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Icon } from '@/components/ui/icon';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { buildModel, flatten, roadmapNames, type RoadmapRow } from '@/lib/roadmap';
import { useFold } from '@/lib/use-fold';
import type { Found } from '@/lib/use-find';
import { useSnapshot } from '@/lib/use-items';
import type { PageSettings } from '@/lib/view-url';
import { useWorkflow } from '@/lib/workflow';

interface RoadmapViewProps {
  state: DataViewState;
  onChange: (next: DataViewState, replace?: boolean) => void;
  /** What the page found for the search and filters. */
  found: Found['rows'];
  /** The page settings: Hide done and fold completed runs are the ones this view reads. */
  settings: PageSettings;
  onSettings: (next: Partial<PageSettings>) => void;
  /** The open item, and how a row opens it and the sheet closes. */
  itemId: string | null;
  onOpen: (id: string) => void;
  onClose: () => void;
  /** The `?` key asks for the help. */
  onHelp: () => void;
}

/**
 * The Roadmap view of the items page: the release lines and their work as a tree, under the toolbar of the page. The toolbar,
 * with the View settings (hide done, fold done runs) and the help, is the page's, so it shows while this view loads. The view
 * loads on its first use, so it stays out of the first load of the page.
 */
export default function RoadmapView({ state, onChange: change, found, settings, onSettings: setSettings, itemId, onOpen, onClose, onHelp }: RoadmapViewProps) {
  const { hideDone, fold } = settings;
  const { rows: all } = useSnapshot();
  const workflow = useWorkflow();
  const names = roadmapNames(workflow);
  const model = useMemo(() => buildModel(all.values(), workflow), [all, workflow]);

  const filtering = isFiltered(state);
  const matched = useMemo(() => new Set(found.map((row) => row.id)), [found]);
  const folds = useFold(model.expanded, filtering);
  const rows = useMemo(
    () => flatten(model, workflow, { filtering, matched, hideDone, fold, sort: state.sort }, folds.expanded),
    [model, workflow, filtering, matched, hideDone, fold, state.sort, folds.expanded]
  );

  const escape = () => {
    if (state.search !== '') change({ ...state, search: '' });
    else if (itemId) onClose();
    else return false;
    return true;
  };

  const allDone = !model.open.length && model.groups.some((g) => g.status !== null) && !hideDone;
  const notice = rows.length > 0 ? null : model.rows.length === 0 ? 'project' : hideDone && !filtering ? 'done' : 'matches';
  const summary = model.total ? `${model.completed} of ${model.total} items done` : 'No items';

  return (
    <>
      {allDone && (
        <Stack direction="row" gap={2} align="center" data-testid="all-done">
          <Icon glyph={Check} />
          <Text variant="description">Everything is done. {model.total} items completed.</Text>
        </Stack>
      )}
      {notice === 'project' ? (
        <EmptyState
          data-testid="roadmap-empty"
          message={
            <>
              No {names.line}s yet. Create the first one with <Text variant="code">{`lif create "First ${names.line}" -t ${names.line}`}</Text>, and add work under it
              with <Text variant="code">--parent</Text>.
            </>
          }
        />
      ) : notice === 'done' ? (
        <EmptyState
          data-testid="roadmap-done"
          message="Nothing left to do: all work is done, and done items are hidden."
          actions={
            <Button appearance="outline" onClick={() => setSettings({ hideDone: false })}>
              Show done items
            </Button>
          }
        />
      ) : notice === 'matches' ? (
        <FoundNothing state={state} onChange={change} />
      ) : (
        <ItemRoadmap
          rows={rows}
          selected={itemId}
          locked={filtering}
          onToggle={(row: RoadmapRow, open: boolean) => folds.setOpen(row.key, open)}
          onOpenItem={onOpen}
          onEscape={escape}
          onHelp={onHelp}
        />
      )}
      <Text variant="meta" aria-live="polite" data-testid="roadmap-summary">
        {summary}
      </Text>
    </>
  );
}
