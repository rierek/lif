import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import type { ComponentProps } from 'react';
import { Text } from '@/components/ui/text';
import { computed, declarations, everyTableHasRows, PANGRAM, Row, Section, sheets, Specimen, used } from './specimen';

const meta = { title: 'Foundations/Typography', parameters: { layout: 'padded' }, play: everyTableHasRows } satisfies Meta;
export default meta;

type Story = StoryObj<typeof meta>;

const lif = declarations(sheets.lif);

/** The two families: Geist for text, the system monospace for code. */
export const Families: Story = {
  render: () => (
    <Specimen>
      <Section title="fonts">
        {[...lif]
          .filter(([name]) => name.startsWith('--font'))
          .map(([name, stack]) => (
            <Row key={name} label={name} read={computed('font-family')} style={{ fontFamily: stack }}>
              {PANGRAM}
            </Row>
          ))}
      </Section>
    </Specimen>
  )
};

/** The steps of the Tailwind text scale the app uses. */
export const Scale: Story = {
  render: () => (
    <Specimen>
      <Section title="text scale in use">
        {used(/\btext-(xs|sm|base|lg|xl|[2-9]xl)\b/g).map((step) => (
          <Row key={step} label={`text-${step}`} read={computed('font-size', 'line-height')} className={`text-${step}`}>
            {PANGRAM}
          </Row>
        ))}
      </Section>
    </Specimen>
  )
};

/** The font weights the app uses. */
export const Weights: Story = {
  render: () => (
    <Specimen>
      <Section title="weights in use">
        {used(/\bfont-(normal|medium|semibold|bold)\b/g).map((weight) => (
          <Row key={weight} label={`font-${weight}`} read={computed('font-weight')} className={`font-${weight}`}>
            {PANGRAM}
          </Row>
        ))}
      </Section>
    </Specimen>
  )
};

// The roles are the `--text-<role>` keys of the `@theme` block of lif-theme.css (their `--line-height` and `--font-weight` keys aside).
const theme = /^@theme\s*\{([^}]*)\}/m.exec(sheets.lif)?.[1] ?? '';
const roles = [...declarations(theme).keys()].flatMap((name) => /^--text-(\w+)$/.exec(name)?.[1] ?? []);

/** The text roles of the Text atom: one size, line height and weight per role, from the `--text-<role>` tokens. */
export const Roles: Story = {
  render: () => (
    <Specimen>
      <Section title="text roles">
        {roles.map((role) => (
          <Row key={role} label={`--text-${role}`} read={(el) => computed('font-size', 'line-height', 'font-weight')(el.firstElementChild as HTMLElement)}>
            <Text variant={role as ComponentProps<typeof Text>['variant']}>{PANGRAM}</Text>
          </Row>
        ))}
      </Section>
    </Specimen>
  )
};

/** The scale at work: a detail heading, a title, running text and the quiet facts beside it. */
export const InContext: Story = {
  render: () => (
    <div className="grid max-w-xl gap-2 bg-canvas p-4 text-text">
      <h2 className="text-lg font-semibold">Collect every reaction in one place</h2>
      <p className="text-sm text-text-muted">A short description says what the item is for and why it matters.</p>
      <p className="text-sm">
        Running text is set in the UI font at the small step; inline code such as <code className="font-mono">lif create</code> uses the code font.
      </p>
      <p className="flex gap-3 text-xs text-text-muted">
        <span className="font-mono text-text-faint">beans-1a2b</span>
        <span>3 of 8 done</span>
      </p>
    </div>
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('heading', { level: 2 })).toHaveStyle({ fontWeight: '600' });
  }
};
