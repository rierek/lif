import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { connection } from '@/lib/client';
import { startLiveStore } from '@/lib/live';
import { reset } from '@/testing/fake-client';
import { items } from '@/testing/items';
import { ConnectionNote } from './connection-note';

const meta = {
  title: 'Molecules/ConnectionNote',
  component: ConnectionNote,
  parameters: { layout: 'padded' },
  args: { after: 50 }
} satisfies Meta<typeof ConnectionNote>;
export default meta;

type Story = StoryObj<typeof meta>;

/** No answer yet and no rows: the line says when the list appears. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('status')).toHaveTextContent('No connection to lif-serve. The list appears when it answers.');
  }
};

/** Start and Problems show sections: the line speaks of the page. */
export const varSections: Story = {
  args: { sections: true },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('status')).toHaveTextContent('No connection to lif-serve. The page fills when it answers.');
  }
};

/** A lost connection with rows on screen: changes wait. */
export const stateLost: Story = {
  beforeEach: () => {
    reset(items);
    return startLiveStore();
  },
  play: async ({ canvas }) => {
    // The first snapshot makes the connection live; only then can it be lost.
    await new Promise((done) => setTimeout(done, 200));
    connection.lost();
    await expect(await canvas.findByRole('status')).toHaveTextContent('No connection to lif-serve. Changes are paused until it answers.');
  }
};
