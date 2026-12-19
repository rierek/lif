import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { ThemeSwitcher } from './theme-switcher';

const meta = { title: 'Molecules/ThemeSwitcher', component: ThemeSwitcher, parameters: { layout: 'padded' } } satisfies Meta<typeof ThemeSwitcher>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Light, dark or system; exactly one is pressed. The shell applies the stored choice. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const group = within(canvasElement).getByRole('group', { name: 'Theme' });
    const pressed = within(group).getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') === 'true');
    await expect(pressed).toHaveLength(1);
  }
};
