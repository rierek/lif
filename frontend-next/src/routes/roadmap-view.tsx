import { Check } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import type { DataViewState } from '@/components/data-view/data-view';
import { isFiltered, tagOptions } from '@/components/find/facet-state';
import { findColumns } from '@/components/find/find-columns';
import { FoundNothing } from '@/components/find/found-nothing';
import { toItemFilter } from '@/components/find/item-filter';
import { ItemToolbar } from '@/components/find/item-toolbar';
import { ViewSettingsMenu } from '@/components/find/view-settings-menu';
import { ItemRoadmap } from '@/components/roadmap/item-roadmap';
import { HelpDialog } from '@/components/shell/help-dialog';
import { PageHeader } from '@/components/shell/page-header';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Icon } from '@/components/ui/icon';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { buildModel, flatten, roadmapNames, type RoadmapRow } from '@/lib/roadmap';
import { useFold } from '@/lib/use-fold';
import { useFound } from '@/lib/use-find';
import { useSnapshot } from '@/lib/use-items';
import type { PageSettings } from '@/lib/view-url';
import { useWorkflow } from '@/lib/workflow';

interface RoadmapViewProps {
  state: DataViewState;
  onChange: (next: DataViewState, replace?: boolean) => void;
  /** The view switch, drawn in the toolbar. */
  views: ReactNode;
  /** The page settings: Hide done and fold completed runs are the ones this view reads. */
  settings: PageSettings;
  onSettings: (next: Partial<PageSettings>) => void;
  /** The open item, and how a row opens it and the sheet closes. */
  itemId: string | null;
  onOpen: (id: string) => void;
  onClose: () => void;
}

/**
 * The Roadmap view of the items page: the release lines and their work as a tree, under the search, filters and sort of the
 * page, with the settings (hide done, fold done runs) in the View settings and the help. It loads on its first use, so
 * it stays out of the first load of the page.
 */
export default function RoadmapView({ state, onChange: change, views, settings, onSettings: setSettings, itemId, onOpen, onClose }: RoadmapViewProps) {
  const { hideDone, fold } = settings;
  const { rows: all } = useSnapshot();
  const workflow = useWorkflow();
  const names = roadmapNames(workflow);
  const model = useMemo(() => buildModel(all.values(), workflow), [all, workflow]);

  const filtering = isFiltered(state);
  const found = useFound(useMemo(() => toItemFilter(state), [state]));
  const matched = useMemo(() => new Set(found.rows.map((row) => row.id)), [found.rows]);
  const folds = useFold(model.expanded, filtering);
  const rows = useMemo(
    () => flatten(model, workflow, { filtering, matched, hideDone, fold, sort: state.sort }, folds.expanded),
    [model, workflow, filtering, matched, hideDone, fold, state.sort, folds.expanded]
  );

  const [help, setHelp] = useState(false);
  const escape = () => {
    if (state.search !== '') change({ ...state, search: '' });
    else if (itemId) onClose();
    else return false;
    return true;
  };

  const columns = useMemo(() => findColumns(workflow, tagOptions(all.values())), [workflow, all]);
  const shownRows = useMemo(() => {
    const kept = new Set(model.rows.map((row) => row.id));
    return found.rows.filter((row) => kept.has(row.id) && !(hideDone && workflow.status(row.status).archive));
  }, [found.rows, model.rows, hideDone, workflow]);
  const allDone = !model.open.length && model.groups.some((g) => g.status !== null) && !hideDone;
  const notice = rows.length > 0 ? null : model.rows.length === 0 ? 'project' : hideDone && !filtering ? 'done' : 'matches';
  const summary = model.total ? `${model.completed} of ${model.total} items done` : 'No items';

  return (
    <Stack gap={3}>
      <PageHeader title="Items" />
      <ItemToolbar
        state={state}
        onChange={change}
        columns={columns}
        rows={shownRows}
        total={model.rows.length}
        scopeLabel={state.scope === null ? undefined : all.get(state.scope)?.title}
        error={found.error}
        views={views}
        settings={
          <ViewSettingsMenu
            options={[
              { label: 'Hide done', checked: hideDone, onChange: (on) => setSettings({ hideDone: on }) },
              { label: 'Fold completed runs', checked: fold, onChange: (on) => setSettings({ fold: on }) }
            ]}
          />
        }
        help={<HelpDialog open={help} onOpenChange={setHelp} tree />}
      />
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
          onHelp={() => setHelp(true)}
        />
      )}
      <Text variant="meta" aria-live="polite" data-testid="roadmap-summary">
        {summary}
      </Text>
    </Stack>
  );
}
