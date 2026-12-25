import { Ban } from 'lucide-react';
import { DescriptionItem, DescriptionList } from '@/components/ui/description-list';
import { Icon } from '@/components/ui/icon';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';

/** A short piece of a line of the board. */
const line = (look: string) => <span aria-hidden className={`inline-block w-6 shrink-0 border-t-3 ${look}`} />;

// The looks are those of the card and the arrows (beans-hr5l, build contract sections 2 and 9).
const MARKS = [
  ['Critical path', line('border-brand'), 'Blue frame and line: the longest chain of open work.'],
  ['Loop', line('border-dashed border-status-danger'), 'Red frame and dashed red line: these items block each other.'],
  ['Redundant', line('border-dashed border-border-strong'), 'Dashed grey line: another chain of links says this already.'],
  [
    'Blocked mark',
    <span key="blocked" className="inline-flex text-status-danger">
      <Icon glyph={Ban} />
    </span>,
    'It waits for an item that is not on this board.'
  ],
  ['Grey card', <span key="grey" aria-hidden className="inline-block h-4 w-6 shrink-0 rounded-sm border border-border bg-group" />, 'Done, or no match for the search or filter.']
] as const;

/** What the marks of the Waves board say, each beside a sample of its look. */
export function WaveLegend() {
  return (
    <DescriptionList>
      {MARKS.map(([label, mark, meaning]) => (
        <DescriptionItem key={label} label={label}>
          <Stack direction="row" gap={2} align="center">
            {mark}
            <Text variant="body">{meaning}</Text>
          </Stack>
        </DescriptionItem>
      ))}
    </DescriptionList>
  );
}
