import type { Meta, StoryObj } from '@storybook/react-vite';
import { computed, declarations, everyTableHasRows, group, Row, Section, sheets, Specimen, used } from './specimen';

const meta = { title: 'Foundations/Spacing & Radius', parameters: { layout: 'padded' }, play: everyTableHasRows } satisfies Meta;
export default meta;

type Story = StoryObj<typeof meta>;

/** The steps of the Tailwind spacing scale (4 px each) the app uses for padding, margin and gaps. */
export const SpacingScale: Story = {
  render: () => (
    <Specimen>
      <Section title="spacing scale in use">
        {used(/\b(?:p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr|gap|gap-x|gap-y|space-x|space-y)-(\d+(?:\.\d+)?)\b/g).map((step) => (
          <Row key={step} label={`spacing × ${step}`} read={computed('width')} className="bar" style={{ width: `calc(var(--spacing) * ${step})` }} />
        ))}
      </Section>
    </Specimen>
  )
};

/** One radius for every corner: angular, with hard edges. */
export const RadiusScale: Story = {
  render: () => (
    <Specimen>
      <Section title="radius">
        {[...declarations(sheets.lif)]
          .filter(([name]) => name.startsWith('--radius'))
          .map(([name, formula]) => (
            <Row key={name} label={name} read={computed('border-top-left-radius')} className="shape" style={{ borderRadius: formula }} />
          ))}
      </Section>
    </Specimen>
  )
};

/** Control and row heights: compact on a fine pointer, 44 px under a coarse pointer. */
export const ControlSizes: Story = {
  render: () => (
    <Specimen>
      <Section title="control and row sizes">
        {group(sheets.lif, 'control and row sizes').map((name) => (
          <Row key={name} label={name} read={computed('height')} className="shape" style={{ height: `var(${name})`, borderRadius: 0 }} />
        ))}
      </Section>
    </Specimen>
  )
};
