import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import type { SearchPlace } from '@/lib/search-places';
import { SearchPlacesMenu } from './search-places-menu';

/** The view keeps the choice; the story keeps it here. */
function Stateful({ start }: { start: SearchPlace[] }) {
  const [places, setPlaces] = useState(start);
  return <SearchPlacesMenu places={places} onChange={setPlaces} />;
}

const meta = {
  title: 'Molecules/SearchPlacesMenu',
  component: Stateful,
  parameters: { layout: 'padded' },
  args: { start: [] }
} satisfies Meta<typeof Stateful>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The usual places: title and ID, and the description. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: 'Search in title, description' })).toHaveTextContent('in title, description');
  }
};

/** All three places read as "everywhere". */
export const varEverywhere: Story = {
  args: { start: ['title', 'body', 'meta'] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: 'Search everywhere' })).toHaveTextContent('everywhere');
  }
};

/** A check changes the words on the button and keeps the menu open; the last checked place cannot be unchecked. */
export const interactionPick: Story = {
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole('button', { name: 'Search in title, description' });
    await userEvent.click(button);
    await userEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Description' }));
    await waitFor(() => expect(button).toHaveTextContent('in title'));
    await expect(screen.getByRole('menuitemcheckbox', { name: 'Title and ID' })).toHaveAttribute('aria-disabled', 'true');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  }
};
