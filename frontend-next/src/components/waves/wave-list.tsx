import { ItemList } from '@/components/item/item-list';
import { Section } from '@/components/ui/section';
import { Stack } from '@/components/ui/stack';
import { wavesOf, type Board } from '@/lib/waves';

interface WaveListProps {
  /** The layout of the server. */
  board: Board;
  /** The IDs a search or filter matches: the others are left out. `null`: no filter. */
  matched: ReadonlySet<string> | null;
  /** Critical path is on: its rows carry the label. */
  critical: boolean;
  /** Called with the item ID of a row that is chosen. */
  onOpen: (id: string) => void;
}

// In words, also on a narrow row: nothing else on a phone says what the path is.
const CRITICAL = ['Critical path'];

/** The waves of an item as a list, for a window without room for the board: one section per wave, "Not linked" last. */
export function WaveList({ board, matched, critical, onOpen }: WaveListProps) {
  const sections = wavesOf(board)
    .sort((a, b) => Number(a.loose) - Number(b.loose))
    .map((wave) => ({ ...wave, nodes: wave.nodes.filter((node) => !matched || matched.has(node.item.id)) }))
    .filter((wave) => wave.nodes.length > 0);
  return (
    <Stack gap={4} data-testid="wave-list">
      {sections.map((wave) => (
        <Section key={wave.column} level="view" title={wave.title} count={wave.nodes.length}>
          <ItemList label={wave.title} entries={wave.nodes.map((node) => ({ row: node.item, chips: critical && node.critical ? CRITICAL : undefined }))} onOpen={onOpen} />
        </Section>
      ))}
    </Stack>
  );
}
