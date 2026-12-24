import type { Meta, StoryObj } from '@storybook/react-vite';
import { everyTableHasRows, group, Row, rootValue, Section, sheets, Specimen } from './specimen';

const meta = { title: 'Foundations/Motion', parameters: { layout: 'padded' }, play: everyTableHasRows } satisfies Meta;
export default meta;

type Story = StoryObj<typeof meta>;

const motion = group(sheets.lif, 'motion');

/** How long a hover and an opening take. */
export const Durations: Story = {
  render: () => (
    <Specimen>
      <Section title="durations">
        {motion
          .filter((name) => name.startsWith('--motion'))
          .map((name) => (
            <Row key={name} label={name} read={rootValue(name)} />
          ))}
      </Section>
    </Specimen>
  )
};

/** The curve of every transition: a fast start that settles (exponential ease-out). */
export const Easing: Story = {
  render: () => (
    <Specimen>
      <Section title="easing">
        {motion
          .filter((name) => name.startsWith('--ease'))
          .map((name) => (
            <Row key={name} label={name} read={rootValue(name)} />
          ))}
      </Section>
    </Specimen>
  )
};

/** Reduced motion turns every animation and transition off (lif-theme.css); this row shows the setting of this browser. */
export const ReducedMotion: Story = {
  render: () => (
    <Specimen>
      <Section title="reduced motion">
        <Row label="prefers-reduced-motion" read={() => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'reduce' : 'no-preference')} />
      </Section>
    </Specimen>
  )
};
