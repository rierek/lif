import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { DescriptionItem, DescriptionList } from './description-list';

const meta = {
  title: 'Molecules/DescriptionList',
  component: DescriptionList,
  parameters: { layout: 'padded' },
  argTypes: { size: { control: 'radio', options: ['default', 'small'] } },
  args: {
    children: (
      <>
        <DescriptionItem label="Owner">Story-only sample value</DescriptionItem>
        <DescriptionItem label="Estimate" testId="estimate">
          Three days
        </DescriptionItem>
      </>
    )
  },
  decorators: [
    (Story) => (
      <div className="w-80">
        <Story />
      </div>
    )
  ]
} satisfies Meta<typeof DescriptionList>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Properties: the value in body text beside a small muted term. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvasElement.querySelector('dt')).toHaveTextContent('Owner');
    await expect(canvas.getByTestId('estimate')).toHaveTextContent('Three days');
    await expect(canvas.getByTestId('estimate-key')).toHaveTextContent('Estimate');
  }
};

/** Facts in small muted text throughout; code values in monospace (the file of an item). */
export const varSmall: Story = {
  args: {
    size: 'small',
    children: (
      <>
        <DescriptionItem label="Path" testId="path" mono>
          story/sample-1.md
        </DescriptionItem>
        <DescriptionItem label="Order">a7</DescriptionItem>
      </>
    )
  },
  play: async ({ canvasElement }) => {
    await expect(getComputedStyle(within(canvasElement).getByTestId('path')).fontFamily).toMatch(/mono/i);
  }
};
