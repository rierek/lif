import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { NAVIGATION_ID } from '@/lib/use-navigation-collapsed';
import { NavigationToggle } from './navigation-toggle';

const meta = {
  title: 'Molecules/NavigationToggle',
  component: NavigationToggle,
  parameters: { layout: 'padded' },
  args: { expanded: true, onToggle: fn() },
  // The column the toggle names in `aria-controls`; in the app it is the aside of AppShell.
  decorators: [
    (Story) => (
      <div id={NAVIGATION_ID}>
        <Story />
      </div>
    )
  ]
} satisfies Meta<typeof NavigationToggle>;
export default meta;

type Story = StoryObj<typeof meta>;

/** In the expanded Sidebar: it collapses the navigation to its glyphs. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const toggle = within(canvasElement).getByRole('button', { name: 'Collapse navigation' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(toggle).toHaveAttribute('aria-controls', 'app-navigation');
  }
};

/** In the collapsed Sidebar: it expands the navigation. */
export const stateCollapsed: Story = {
  args: { expanded: false },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: 'Expand navigation' })).toHaveAttribute('aria-expanded', 'false');
  }
};

/** A click flips `aria-expanded`, the glyph and the name. */
export const interactionToggle: Story = {
  render: function Toggle(args) {
    const [expanded, setExpanded] = useState(true);
    return (
      <NavigationToggle
        expanded={expanded}
        onToggle={() => {
          setExpanded(!expanded);
          args.onToggle();
        }}
      />
    );
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Collapse navigation' }));
    await expect(canvas.getByRole('button', { name: 'Expand navigation' })).toHaveAttribute('aria-expanded', 'false');
    await expect(args.onToggle).toHaveBeenCalledOnce();
  }
};
