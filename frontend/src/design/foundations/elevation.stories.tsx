import type { Meta, StoryObj } from '@storybook/react-vite';
import type { ReactNode } from 'react';
import { computed, everyTableHasRows, group, Row, Section, sheets, Specimen, Swatches, used } from './specimen';

const meta = { title: 'Foundations/Elevation & Z-Index', parameters: { layout: 'padded' }, play: everyTableHasRows } satisfies Meta;
export default meta;

type Story = StoryObj<typeof meta>;

/** Depth by surface, not by shadow: each step of the ladder nests in the one before. */
export const SurfaceLadder: Story = {
  render: () => {
    const ladder = group(sheets.fek, 'surfaces');
    const nest = (index: number): ReactNode =>
      index < ladder.length && (
        <div className="ladder" style={{ background: `var(${ladder[index]})` }}>
          <code>{ladder[index]}</code>
          {nest(index + 1)}
        </div>
      );
    return (
      <Specimen>
        <Section title="surfaces">
          {ladder.map((name) => (
            <Row key={name} label={name} read={computed('background-color')} className="swatch" style={{ background: `var(${name})` }} />
          ))}
        </Section>
        {nest(0)}
      </Specimen>
    );
  }
};

/** The surfaces that float above the ladder, and the scrim behind a modal. */
export const Overlays: Story = {
  render: () => (
    <Specimen>
      <Swatches title="overlays" names={group(sheets.fek, 'overlays')} />
    </Specimen>
  )
};

/** The z-index steps the app uses, from the lowest. */
export const ZIndex: Story = {
  render: () => (
    <Specimen>
      <Section title="z-index in use">
        {used(/\bz-(\d+)\b/g).map((step) => (
          <Row key={step} label={`z-${step}`} read={computed('z-index')} className={`relative z-${step}`} />
        ))}
      </Section>
    </Specimen>
  )
};
