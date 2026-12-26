import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { Section } from './section';
import { SectionGrid } from './section-grid';
import { Text } from './text';

const sections = ['In progress', 'Blocked', 'Ready to start', 'Changed'].map((title) => (
  <Section key={title} level="view" title={title}>
    <Text variant="body">Story-only sample content.</Text>
  </Section>
));

const meta = {
  title: 'Layouts/SectionGrid',
  component: SectionGrid,
  parameters: { layout: 'padded' },
  argTypes: { twoFrom: { control: 'radio', options: ['wide', 'dialog'] } },
  args: { children: sections }
} satisfies Meta<typeof SectionGrid>;
export default meta;

type Story = StoryObj<typeof meta>;

/** From 60rem of its own width: two columns, row by row. */
export const Default: Story = {
  render: (args) => (
    <div className="w-[64rem] max-w-full">
      <SectionGrid {...args} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getAllByRole('region').map((region) => region.querySelector('h2')!.textContent)).toEqual(['In progress', 'Blocked', 'Ready to start', 'Changed']);
  }
};

/** `dialog`: two columns already from 40rem, the body of a large dialog (the help). */
export const varDialogWidth: Story = {
  args: { twoFrom: 'dialog' },
  render: (args) => (
    <div className="w-[45rem] max-w-full">
      <SectionGrid {...args} />
    </div>
  )
};

/** Narrower (beside a drawer, on a phone): one column in the same order. */
export const varNarrow: Story = {
  render: (args) => (
    <div className="w-96 max-w-full">
      <SectionGrid {...args} />
    </div>
  )
};
