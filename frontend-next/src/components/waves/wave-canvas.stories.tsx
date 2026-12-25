import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { client } from '@/lib/client';
import { startBlockedStore } from '@/lib/blocked';
import { startLiveStore } from '@/lib/live';
import { reset } from '@/testing/fake-client';
import { boardOf, CARD_NAME_A11Y, fair, FAIR, manyCards } from '@/testing/waves';
import { WaveCanvas } from './wave-canvas';

const big = manyCards();
const loop = fair.map((row) => (row.id === 'demo-w01' ? { ...row, blockedByIds: ['demo-w05'] } : row));

const meta = {
  title: 'Molecules/WaveCanvas',
  component: WaveCanvas,
  parameters: { layout: 'padded', a11y: CARD_NAME_A11Y },
  args: {
    board: boardOf(fair, FAIR),
    title: 'Spring fair',
    height: '24rem',
    openId: null,
    from: null,
    matched: null,
    critical: true,
    redundant: false,
    onOpen: fn(),
    onInto: fn(),
    onUp: fn(),
    onTogglePath: fn(),
    onEscape: fn(() => false)
  },
  beforeEach: () => {
    reset([...fair, ...big]);
    const stops = [startLiveStore(), startBlockedStore(client)];
    return () => stops.forEach((stop) => stop());
  }
} satisfies Meta<typeof WaveCanvas>;
export default meta;

type Story = StoryObj<typeof meta>;

const card = (canvasElement: HTMLElement, id: string) => canvasElement.querySelector<HTMLElement>(`[data-wave-card="${id}"]`);
const arrows = (canvasElement: HTMLElement) => [...canvasElement.querySelectorAll('.react-flow__edge')].map((edge) => edge.getAttribute('aria-label'));

/** The critical path marked, the redundant link left out; one card is the tab stop and Enter opens it. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    await waitFor(() => expect(arrows(canvasElement)).toHaveLength(4));
    await expect(canvasElement.querySelectorAll('[data-wave-card][tabindex="0"]')).toHaveLength(1);
    card(canvasElement, 'demo-w06')!.focus();
    await userEvent.keyboard('{ArrowRight}');
    await waitFor(() => expect(document.activeElement).toBe(card(canvasElement, 'demo-w01')));
    await userEvent.keyboard('{ArrowRight}{ArrowDown}');
    await expect(document.activeElement).toHaveAttribute('aria-label', 'demo-w03: Order chairs and tables (todo), wave 2, waits for 1, blocks 0');
    await userEvent.keyboard('{Enter}');
    await expect(args.onOpen).toHaveBeenCalledWith('demo-w03');
    await userEvent.keyboard('c{Backspace}');
    await expect(args.onTogglePath).toHaveBeenCalled();
    await expect(args.onUp).toHaveBeenCalled();
  }
};

/** Redundant dependencies on: the link that another way already says is dashed. */
export const varRedundant: Story = {
  args: { redundant: true },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(arrows(canvasElement)).toContain('Book the town hall blocks Draw the floor plan with every stall, the stage and the two exits, redundant'));
  }
};

/** A search or filter: the other cards recede and keep their places. */
export const stateFiltered: Story = {
  args: { matched: new Set(['demo-w05']) },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(card(canvasElement, 'demo-w01')).toHaveAttribute('aria-label', expect.stringContaining('does not match the filter')));
    await expect(card(canvasElement, 'demo-w05')!.getAttribute('aria-label')).not.toContain('does not match');
  }
};

/** A loop in the files: its arrows are drawn and marked, whatever Redundant says. */
export const stateLoop: Story = {
  args: { board: boardOf(loop, FAIR) },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(arrows(canvasElement).filter((name) => name?.endsWith('closes a loop'))).toHaveLength(2));
  }
};

/** 300 cards: all of them drawn, seen first from the top left at 0.8. */
export const stateLarge: Story = {
  args: { board: boardOf(big, 'demo-big', new Set()), title: 'A very large plan' },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelectorAll('[data-wave-card]')).toHaveLength(300), { timeout: 10000 });
    await waitFor(() => expect((canvasElement.querySelector('.react-flow__viewport') as HTMLElement).style.transform).toContain('scale(0.8)'));
  }
};

/** Beside the open drawer the canvas is narrow: the open card is brought into view at the same zoom. */
export const stateNarrow: Story = {
  args: { openId: 'demo-w05' },
  decorators: [
    (Story) => (
      <div style={{ width: 268 }}>
        <Story />
      </div>
    )
  ],
  play: async ({ canvasElement }) => {
    const pane = within(canvasElement).getByTestId('wave-canvas');
    await waitFor(() => {
      const at = card(canvasElement, 'demo-w05')!.getBoundingClientRect();
      expect(at.left).toBeGreaterThanOrEqual(pane.getBoundingClientRect().left);
      expect(at.right).toBeLessThanOrEqual(pane.getBoundingClientRect().right);
    });
    await expect(card(canvasElement, 'demo-w05')).toHaveAttribute('aria-current', 'true');
  }
};
