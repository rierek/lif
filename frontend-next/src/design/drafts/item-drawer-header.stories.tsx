import type { ReactNode } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { X } from 'lucide-react';
import { expect, within } from 'storybook/test';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { DescriptionItem, DescriptionList } from '@/components/ui/description-list';
import { Icon } from '@/components/ui/icon';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { colorValue, useWorkflow, type GlyphEntry } from '@/lib/workflow';
import { items } from '@/testing/items';

// Three looks for the status in the header of the item drawer (plan 20.5, point 2). The owner picks one per Canvas;
// the build of the header follows the pick. Each look composes the registered atoms, no new part.
const normal = items.find((r) => r.id === 'demo-b008')!;
const archived = {
  ...items.find((r) => r.id === 'demo-t012')!,
  title: 'Try a masonry layout for the roadmap cards, then compare it with the grouped list on a phone and on a wide screen'
};
type Sample = typeof normal;

/** The width of the docked side sheet: 440 px. */
const SHEET = 'w-110 max-w-full rounded-md border border-border bg-drawer px-4 pb-4';
/** The big glyph: the Icon atom has two sizes; the wrapper lifts its svg to 1.25 rem. */
const GLYPH_20 = 'inline-flex [&>svg]:size-5';

function StatusGlyph({ entry, large = false }: { entry: GlyphEntry; large?: boolean }) {
  const icon = <Icon glyph={entry.glyph} tone={entry.color} data-testid="status-glyph" />;
  return large ? <span className={GLYPH_20}>{icon}</span> : icon;
}

/** Type (glyph in its colour, then the name), Priority (symbol, then the name), then the ID with its copy button at the end. */
function MetaRow({ row, status }: { row: Sample; status?: ReactNode }) {
  const workflow = useWorkflow();
  const type = workflow.type(row.type);
  const priority = workflow.priority(row.priority);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="inline-flex items-center gap-1.5">
        <Icon glyph={type.glyph} tone={type.color} />
        <Text variant="meta">{type.name}</Text>
      </span>
      <Text variant="meta">
        {priority.symbol && <span aria-hidden="true">{priority.symbol} </span>}
        {priority.name}
      </Text>
      {status}
      <span className="ml-auto">
        <CopyButton text={row.id} what="the id" />
      </span>
    </div>
  );
}

/** The title with the close button of the real header at its right; `aside` sits between them. */
function TitleRow({ title, aside }: { title: string; aside?: ReactNode }) {
  return (
    <div className="flex items-start gap-2">
      <div className="min-w-0 flex-1 wrap-break-word">
        <Text variant="heading" render={<h2 />}>
          {title}
        </Text>
      </div>
      {aside}
      <Button icon={X} label="Close" />
    </div>
  );
}

function Properties({ status }: { status?: ReactNode }) {
  return (
    <div className="pt-4">
      <DescriptionList>
        {status}
        <DescriptionItem label="Parent">
          <Text variant="body">Items page</Text>
        </DescriptionItem>
        <DescriptionItem label="Tags">
          <Badge appearance="outline">web</Badge>
        </DescriptionItem>
      </DescriptionList>
    </div>
  );
}

type Look = 'A' | 'B' | 'C';

function Header({ look, row }: { look: Look; row: Sample }) {
  const entry = useWorkflow().status(row.status);
  const header = 'flex flex-col gap-2 border-b border-border pt-3 pb-3';
  if (look === 'A') {
    // A tinted chip with glyph and name at the right of the title.
    const chip = (
      <span
        className="inline-flex shrink-0 items-center gap-1.5 rounded-sm px-2 py-1"
        style={{ backgroundColor: `color-mix(in srgb, ${colorValue(entry.color)} 16%, transparent)` }}
        data-testid="status"
      >
        <StatusGlyph entry={entry} />
        <Text variant="label">{entry.name}</Text>
      </span>
    );
    return (
      <>
        <div className={header}>
          <TitleRow title={row.title} aside={chip} />
          <MetaRow row={row} />
        </div>
        <Properties />
      </>
    );
  }
  if (look === 'B') {
    // Its own line under the title: the glyph at 20 px, the name in weight 500.
    return (
      <>
        <div className={header}>
          <TitleRow title={row.title} />
          <div className="flex items-center gap-2" data-testid="status">
            <StatusGlyph entry={entry} large />
            <Text variant="label">{entry.name}</Text>
          </div>
          <MetaRow row={row} />
        </div>
        <Properties />
      </>
    );
  }
  // C: the first property row, with a larger glyph.
  return (
    <>
      <div className={header}>
        <TitleRow title={row.title} />
        <MetaRow row={row} />
      </div>
      <Properties
        status={
          <DescriptionItem label="Status" testId="status">
            <span className="inline-flex items-center gap-2">
              <StatusGlyph entry={entry} large />
              <Text variant="label">{entry.name}</Text>
            </span>
          </DescriptionItem>
        }
      />
    </>
  );
}

function Look({ look }: { look: Look }) {
  return (
    <Stack gap={4}>
      {[
        ['A normal item', normal],
        ['A long title and an archived status', archived]
      ].map(([caption, row]) => (
        <Stack key={caption as string} gap={1}>
          <Text variant="meta">{caption as string}</Text>
          <div className={SHEET}>
            <Header look={look} row={row as Sample} />
          </div>
        </Stack>
      ))}
    </Stack>
  );
}

const meta = {
  title: 'Drafts/ItemDrawerHeader',
  parameters: { layout: 'padded' }
} satisfies Meta;
export default meta;

type Story = StoryObj<typeof meta>;

const proof: Story['play'] = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await expect(canvas.getAllByRole('heading', { level: 2 })).toHaveLength(2);
  await expect(canvas.getAllByTestId('status')).toHaveLength(2);
  await expect(canvas.getByRole('button', { name: `Copy the id ${normal.id}` })).toBeVisible();
};

/** A: status as a tinted chip with glyph and name at the right of the title. */
export const VariantA: Story = { render: () => <Look look="A" />, play: proof };

/** B: status on its own line under the title, glyph at 20 px, name in weight 500. */
export const VariantB: Story = { render: () => <Look look="B" />, play: proof };

/** C: status as the first property row, with a larger glyph. */
export const VariantC: Story = { render: () => <Look look="C" />, play: proof };
