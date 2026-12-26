import type { Meta, StoryObj } from '@storybook/react-vite';
import { everyTableHasRows, group, groups, sheets, Specimen, Swatches } from './specimen';

const meta = { title: 'Foundations/Colors', parameters: { layout: 'padded' }, play: everyTableHasRows } satisfies Meta;
export default meta;

type Story = StoryObj<typeof meta>;

const page = (...sets: { title: string; names: string[] }[]): Story => ({
  render: () => (
    <Specimen>
      {sets.map(({ title, names }) => (
        <Swatches key={title} title={title} names={names} />
      ))}
    </Specimen>
  )
});
const fek = (title: string) => ({ title, names: group(sheets.fek, title) });
const lif = (title: string) => ({ title, names: group(sheets.lif, title) });

/** The surface ladder, from the page to the deepest inset. */
export const Surfaces = page(fek('surfaces'));

/** Text: the two FEK roles and the two lif colours that recede. */
export const Text = page(fek('text'), lif('text colours'));

/** Borders, hairlines and the hover and current washes. */
export const Lines = page(fek('border'), lif('lines and washes'));

/** The brand colours and the focus ring. */
export const Brand = page(fek('brand'), fek('focus ring'));

/** The status colours: strong for text and icons, soft for fills. */
export const Status = page(...groups(sheets.fek, '').filter((g) => g.title.startsWith('status')));

/** The Catppuccin tones a workflow colour names (Latte light, Mocha dark). */
export const Tones = page(...groups(sheets.tones, 'tones'));

/** The shadcn names, mapped to the FEK roles; only FEK and shadcn parts use them. */
export const Aliases = page(...groups(sheets.fek, 'aliases').filter((g) => g.title === 'aliases'));
