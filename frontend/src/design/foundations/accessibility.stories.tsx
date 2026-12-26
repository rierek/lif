import type { Meta, StoryObj } from '@storybook/react-vite';
import { Settings } from 'lucide-react';
import { expect, userEvent, within } from 'storybook/test';
import { Button } from '@/components/ui/button';
import { rootValue, Row, Section, Specimen } from './specimen';

const meta = { title: 'Foundations/Accessibility', parameters: { layout: 'padded' } } satisfies Meta;
export default meta;

type Story = StoryObj<typeof meta>;

const ring = (sample: HTMLElement) => {
  const button = sample.querySelector('button');
  if (!button) return '';
  const style = getComputedStyle(button);
  return `${style.outlineWidth} ${style.outlineStyle}, offset ${style.outlineOffset}`;
};

/** Keyboard focus shows a 2 px outline in `--focus-ring`, 2 px away from the control. Tab to the button to see it. */
export const FocusRing: Story = {
  render: () => (
    <Specimen>
      <Section title="focus ring">
        <Row label="--focus-ring" read={rootValue('--focus-ring')} />
        <Row label="a Button under keyboard focus" read={ring}>
          <Button icon={Settings} label="Settings" />
        </Row>
      </Section>
    </Specimen>
  ),
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole('button', { name: 'Settings' });
    await userEvent.tab();
    await expect(button).toHaveFocus();
    const style = getComputedStyle(button);
    await expect(style.outlineWidth).toBe('2px');
    await expect(style.outlineOffset).toBe('2px');
    const probe = document.createElement('span');
    probe.style.color = 'var(--focus-ring)';
    document.body.append(probe);
    await expect(style.outlineColor).toBe(getComputedStyle(probe).color);
    probe.remove();
  }
};
