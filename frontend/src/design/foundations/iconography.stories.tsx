import type { Meta, StoryObj } from '@storybook/react-vite';
import { Settings } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { STATUS_GLYPHS } from '@/lib/glyphs';
import { useWorkflow, type GlyphEntry } from '@/lib/workflow';
import { everyTableHasRows, Row, Section, Specimen } from './specimen';

const meta = { title: 'Foundations/Iconography', parameters: { layout: 'padded' }, play: everyTableHasRows } satisfies Meta;
export default meta;

type Story = StoryObj<typeof meta>;

const glyphName = (el: HTMLElement) => el.querySelector('svg')?.dataset.glyph ?? '';

/** The lif glyphs of src/lib/glyphs.ts: the status shapes, drawn on 16 px like the lucide icons beside them. */
export const Catalog: Story = {
  render: () => (
    <Specimen>
      <Section title="lif glyphs">
        {Object.entries(STATUS_GLYPHS).map(([name, glyph]) => (
          <Row key={name} label={name} read={glyphName}>
            <Icon glyph={glyph} />
          </Row>
        ))}
      </Section>
    </Specimen>
  )
};

function WorkflowGlyphs({ title, entries }: { title: string; entries: readonly GlyphEntry[] }) {
  return (
    <Section title={title}>
      {entries.map((entry) => (
        <Row key={entry.name} label={entry.name} read={glyphName}>
          <Icon glyph={entry.glyph} tone={entry.color} label={entry.name} />
        </Row>
      ))}
    </Section>
  );
}

/** The glyph of each configured type: the default of a built-in type, else a neutral shape, in the type colour. */
export const TypeGlyphs: Story = {
  render: function TypeGlyphsSpecimen() {
    return (
      <Specimen>
        <WorkflowGlyphs title="types" entries={useWorkflow().types} />
      </Specimen>
    );
  }
};

/** The shape of each configured status, from traits and config order, in the status colour. */
export const StatusGlyphs: Story = {
  render: function StatusGlyphsSpecimen() {
    return (
      <Specimen>
        <WorkflowGlyphs title="statuses" entries={useWorkflow().statuses} />
      </Specimen>
    );
  }
};

/** The two icon sizes. */
export const Sizes: Story = {
  render: () => (
    <Specimen>
      <Section title="icon sizes">
        {(['default', 'small'] as const).map((size) => (
          <Row key={size} label={size} read={(el) => getComputedStyle(el.querySelector('svg')!).width}>
            <Icon glyph={Settings} size={size} />
          </Row>
        ))}
      </Section>
    </Specimen>
  )
};

const hitArea = (el: HTMLElement) => {
  const button = el.querySelector('button')!;
  const box = button.getBoundingClientRect().height;
  const after = getComputedStyle(button, '::after');
  const grow = after.position === 'absolute' ? -parseFloat(after.top) - parseFloat(after.bottom) : 0;
  return `box ${box}px, hit area ${box + grow}px`;
};

/** The hit area of an icon button: the box, and for the small size the row height it grows to (44 px under a coarse pointer). */
export const TouchTarget: Story = {
  render: () => (
    <Specimen>
      <Section title="icon button hit areas">
        <Row label="default" read={hitArea}>
          <Button icon={Settings} label="Default size" />
        </Row>
        <Row label="small" read={hitArea}>
          <Button icon={Settings} label="Small size" size="small" />
        </Row>
      </Section>
    </Specimen>
  )
};
