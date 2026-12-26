import { Ban, CircleQuestionMark } from 'lucide-react';
import { Dialog } from '@/components/dialog/dialog';
import { PriorityLabel } from '@/components/item/priority-label';
import { Button } from '@/components/ui/button';
import { DescriptionItem, DescriptionList } from '@/components/ui/description-list';
import { Icon } from '@/components/ui/icon';
import { Section } from '@/components/ui/section';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { WaveLegend } from '@/components/waves/wave-legend';
import { useBreakpoint } from '@/lib/breakpoints';
import { useSingleKeys } from '@/lib/single-keys';
import { useColouredTypeIcons } from '@/lib/use-coloured-type-icons';
import { INTERACTIONS, keyText, type Interaction, type InteractionScope } from '@/lib/interactions';
import { useWorkflow } from '@/lib/workflow';

type HelpDialogProps = {
  /** The dialog shows. The page owns it, so `?` can open it from anywhere. */
  open: boolean;
  /** Called when the dialog opens (the Help button) or closes. */
  onOpenChange: (open: boolean) => void;
  /** Draw the Help button as the dialog's trigger (default). A page that loads the dialog on demand draws the button itself and passes `false`. */
  trigger?: boolean;
  /** The view on screen: its keys stand before the legend; on the Waves board its marks join the legend. */
  view?: InteractionScope;
};

const KEY_SECTIONS: readonly [InteractionScope, string][] = [
  ['app', 'Keys everywhere'],
  ['item', 'Keys of an item in a list'],
  ['form', 'Keys of the edit form'],
  ['editor', 'Keys of the description'],
  ['views', 'Keys of the views'],
  ['palette', 'Keys of the palette'],
  ['start', 'Keys of Start'],
  ['list', 'Keys of the list'],
  ['roadmap', 'Keys of the Roadmap tree'],
  ['board', 'Keys of the Board'],
  ['waves', 'Keys of Waves']
];

/** A key that acts alone: the switch "Single-key shortcuts" turns it off. */
const actsAlone = (key: string) => (key.length === 1 && key !== ' ') || key.startsWith('y ') || key === '1–9';

/**
 * The legend and the keys: what the type icons, the status glyphs and the priority symbols mean (from the workflow) and every built
 * key of the interaction map, by where it holds: the keys everywhere, of an item and of the shown view first, then the legend. The
 * root of the app owns it, so `?` opens it on every page. With single keys off it names none of them.
 */
export function HelpDialog({ open, onOpenChange, trigger = true, view }: HelpDialogProps) {
  const workflow = useWorkflow();
  const colouredTypeIcons = useColouredTypeIcons();
  const singleKeys = useSingleKeys();
  const phone = useBreakpoint() === 'phone';
  const first: (InteractionScope | undefined)[] = ['app', 'item', view];
  // What the descriptions type in the editor is text, not a shortcut: its keys stay.
  const entries = (INTERACTIONS as readonly Interaction[]).map((entry) => ({ ...entry, keys: singleKeys || entry.scope === 'editor' ? entry.keys : entry.keys?.filter((key) => !actsAlone(key)) }));
  const ordered = [...KEY_SECTIONS].sort(([a], [b]) => (first.indexOf(a) + 1 || 9) - (first.indexOf(b) + 1 || 9));
  const sections = ordered.map(([scope, title]) => (
    <Section key={scope} title={title}>
      <DescriptionList>
        {entries.map(
          (entry) =>
            entry.scope === scope &&
            !!entry.keys?.length && (
              <DescriptionItem key={entry.id} label={entry.keys.map((key) => keyText(key)).join(' / ')}>
                {entry.label}
              </DescriptionItem>
            )
        )}
      </DescriptionList>
    </Section>
  ));
  const before = ordered.filter(([scope]) => first.includes(scope)).length;
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title="Legend and keys"
      description="What the icons and symbols mean, and the keys."
      labels={{ close: 'Close help' }}
      trigger={trigger ? <Button icon={CircleQuestionMark} label={singleKeys ? 'Help (?)' : 'Help'} aria-keyshortcuts={singleKeys ? '?' : undefined} /> : undefined}
    >
      <Stack gap={4}>
        {!singleKeys && <Text variant="body">Single-key shortcuts are off. Turn them on in App settings.</Text>}
        {sections.slice(0, before)}
        <Section title="Type, the icon before a title">
          <DescriptionList>
            {workflow.types
              .filter((type) => type.roadmap)
              .map((type) => (
                <DescriptionItem key={type.name} label={type.name}>
                  <Stack direction="row" gap={2} align="center">
                    <Icon glyph={type.glyph} tone={colouredTypeIcons ? type.color : undefined} />
                    <Text variant="body">{type.description}</Text>
                  </Stack>
                </DescriptionItem>
              ))}
          </DescriptionList>
        </Section>
        <Section title="Status, the glyph in its column">
          <DescriptionList>
            {workflow.statuses.map((status) => (
              <DescriptionItem key={status.name} label={status.name}>
                <Stack direction="row" gap={2} align="center">
                  <Icon glyph={status.glyph} tone={status.color} />
                  <Text variant="body">{status.description}</Text>
                </Stack>
              </DescriptionItem>
            ))}
          </DescriptionList>
        </Section>
        <Section title="Priority, the symbol before a name">
          <DescriptionList>
            {workflow.priorities.map((priority) => (
              <DescriptionItem key={priority.name} label={priority.name}>
                <Stack direction="row" gap={2} align="center">
                  <PriorityLabel priority={priority.name} symbolOnly />
                  <Text variant="body">{priority.description}</Text>
                </Stack>
              </DescriptionItem>
            ))}
          </DescriptionList>
        </Section>
        <Section title="Mark, on a card and a row">
          <DescriptionList>
            <DescriptionItem label="blocked">
              <Stack direction="row" gap={2} align="center">
                <Icon glyph={Ban} tone="red" />
                <Text variant="body">Waits for another item.</Text>
              </Stack>
            </DescriptionItem>
          </DescriptionList>
        </Section>
        {view === 'waves' && (
          <Section title="Waves">
            <WaveLegend list={phone} />
          </Section>
        )}
        {sections.slice(before)}
      </Stack>
    </Dialog>
  );
}
