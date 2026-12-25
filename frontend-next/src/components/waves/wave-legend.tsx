import { Ban } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { DescriptionItem, DescriptionList } from '@/components/ui/description-list';
import { Icon } from '@/components/ui/icon';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';

/** A short piece of a line of the board. */
const line = (look: string) => <span aria-hidden className={`inline-block w-6 shrink-0 border-t-3 ${look}`} />;

const blocked = (
  <span className="inline-flex text-status-danger">
    <Icon glyph={Ban} />
  </span>
);

// The looks are those of the card and the arrows (beans-hr5l, build contract sections 2 and 9).
const BOARD_MARKS = [
  ['Critical path', line('border-brand'), 'Blue frame and line, the longest chains: a delay here moves the end of the plan.'],
  ['Loop', line('border-dashed border-status-danger'), 'Red frame and dashed red line: these items block each other.'],
  ['Redundant', line('border-dashed border-border-strong'), 'Dashed grey line: another chain of links says this already.'],
  ['Blocked mark', blocked, 'It waits for an item that is not on this board.'],
  ['Grey card', <span key="grey" aria-hidden className="inline-block h-4 w-6 shrink-0 rounded-sm border border-border bg-group" />, 'Done, or no match for the search or filter. While you draw: a link to it would make a loop.']
] as const;

// A phone shows rows: the badge, the blocked glyph of every list and done rows in grey.
const LIST_MARKS = [
  [
    'Critical path',
    <Badge key="path" appearance="outline">
      Critical path
    </Badge>,
    'In the longest chains: a delay here moves the end of the plan.'
  ],
  ['Blocked mark', blocked, 'It waits for an unfinished item.'],
  [
    'Grey row',
    <Text key="grey" variant="body" tone="dim" aria-hidden>
      Abc
    </Text>,
    'Done.'
  ]
] as const;

type WaveLegendProps = {
  /** The waves show as a list (a phone): its marks, not those of the board. */
  list?: boolean;
};

/** What the marks of the Waves view say, each beside a sample of its look. */
export function WaveLegend({ list = false }: WaveLegendProps) {
  return (
    <DescriptionList>
      {(list ? LIST_MARKS : BOARD_MARKS).map(([label, mark, meaning]) => (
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
