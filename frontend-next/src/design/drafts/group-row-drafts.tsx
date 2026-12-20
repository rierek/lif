import type { CSSProperties, ReactNode } from 'react';
import { StatusLabel } from '@/components/item/status-label';
import { GroupLabel } from '@/components/ui/group-label';
import { Text } from '@/components/ui/text';
import { buildWorkflow, colorValue, groupByStatus } from '@/lib/workflow';
import { items, workflow } from '@/testing/items';

// How a group row stands out (plan, beans-ea52): the section row of the List view (a status and its count) and the group row of the
// Roadmap view (a release line and its count). Both draw the same GroupLabel. Today: the List section is a plain row, the Roadmap group
// sits on `shell` under a hairline. All colours are tokens; the status colour comes through `colorValue()`; no opacity.

export type Look = 'today' | 'G1' | 'G2';

const wf = buildWorkflow(workflow);
const SECTIONS = groupByStatus(wf, items).map((section) => ({ ...section, rows: section.rows.slice(0, 2) }));
// A line holds the leaves of one parent group in the sample data; the draft needs two lines of two or three rows.
const LEAVES = items.filter((row) => wf.type(row.type).rank === 4);
const LINES = [
  { title: 'Release 0.22', rows: LEAVES.slice(0, 3) },
  { title: 'Unscheduled', rows: LEAVES.slice(3, 5) }
];

interface Skin {
  /** The group row of the List view. */
  list: string;
  /** The group row of the Roadmap view. */
  roadmap: string;
  /** Marks the left bar of G2; the others have none. */
  bar: boolean;
}

const BASE = 'flex min-h-(--row-height) items-center gap-2 px-3';
const SKINS: Record<Look, Skin> = {
  today: { list: `${BASE} bg-canvas`, roadmap: `${BASE} h-[max(2.5rem,var(--row-height))] border-t border-border bg-shell not-first:mt-2`, bar: false },
  // G1: the `group` tone of the ladder, a hairline above.
  G1: { list: `${BASE} border-t border-border bg-group not-first:mt-2`, roadmap: `${BASE} h-[max(2.5rem,var(--row-height))] border-t border-border bg-group not-first:mt-2`, bar: false },
  // G2: the page tone with a bar at the left edge (the status colour; a release line has no status, so the brand colour) and a bolder label.
  G2: { list: `${BASE} border-l-4 bg-shell font-semibold not-first:mt-2 [&_span]:font-semibold`, roadmap: `${BASE} h-[max(2.5rem,var(--row-height))] border-l-4 border-brand bg-shell not-first:mt-2 [&_span]:font-semibold`, bar: true }
};

function ItemLine({ id, title, status }: { id: string; title: string; status: string }) {
  return (
    <div className="flex min-h-(--row-height) items-center gap-3 border-t border-border px-3 first:border-t-0">
      <Text variant="description">{id}</Text>
      <span className="min-w-0 flex-1 truncate">
        <Text variant="body">{title}</Text>
      </span>
      <StatusLabel status={status} />
    </div>
  );
}

function Block({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section aria-label={label} className="flex min-w-0 flex-1 basis-96 flex-col gap-2">
      <h3 className="text-sm font-semibold text-text-muted">{label}</h3>
      <div role="list" aria-label={label} className="overflow-hidden rounded-md border border-border bg-canvas">
        {children}
      </div>
    </section>
  );
}

/** The List view with its status sections and the Roadmap view with its lines, in one look. */
export function GroupRowDraft({ look }: { look: Look }) {
  const skin = SKINS[look];
  return (
    <div className="flex flex-wrap items-start gap-6 rounded-md bg-canvas p-4">
      <Block label="List view: status sections">
        {SECTIONS.map(({ status, rows }) => {
          const style: CSSProperties | undefined = skin.bar ? { borderLeftColor: colorValue(status.color) } : undefined;
          return (
            <div key={status.name} role="listitem">
              <div style={style} className={skin.list} data-testid="group-row">
                <GroupLabel count={rows.length}>
                  <StatusLabel status={status.name} />
                </GroupLabel>
              </div>
              {rows.map((row) => (
                <ItemLine key={row.id} id={row.id} title={row.title} status={row.status} />
              ))}
            </div>
          );
        })}
      </Block>
      <Block label="Roadmap view: lines">
        {LINES.map(({ title, rows }) => (
          <div key={title} role="listitem">
            <div className={skin.roadmap} data-testid="group-row">
              <GroupLabel count={rows.length}>{title}</GroupLabel>
            </div>
            {rows.map((row) => (
              <ItemLine key={row.id} id={row.id} title={row.title} status={row.status} />
            ))}
          </div>
        ))}
      </Block>
    </div>
  );
}
