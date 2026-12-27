import { Ban, ChevronLeft, CircleQuestionMark } from 'lucide-react';
import { useRef, useState } from 'react';
import { Dialog } from '@/components/dialog/dialog';
import { PriorityLabel } from '@/components/item/priority-label';
import { Button } from '@/components/ui/button';
import { DescriptionItem, DescriptionList } from '@/components/ui/description-list';
import { Icon } from '@/components/ui/icon';
import { Section } from '@/components/ui/section';
import { SectionGrid } from '@/components/ui/section-grid';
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
  /** Called when the dialog opens (its button) or closes. */
  onOpenChange: (open: boolean) => void;
  /** Draw the "Keys and legend" button as the dialog's trigger (default). A page that loads the dialog on demand draws the button itself and passes `false`. */
  trigger?: boolean;
  /** The view on screen: its keys stand before the legend; on the Waves board its marks join the legend. */
  view?: InteractionScope;
};

const KEY_SECTIONS: readonly [InteractionScope, string][] = [
  ['app', 'Keys everywhere'],
  ['item', 'Keys of an item in a list'],
  ['open', 'Keys of the open item'],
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

/** Keys that do the same, read out: "i, k, j or l". */
const alternatives = (keys: string[]) => (keys.length > 1 ? `${keys.slice(0, -1).join(', ')} or ${keys.at(-1)}` : keys[0]!);

/** A key that acts alone: the switch "Single-key shortcuts" turns it off. */
const actsAlone = (key: string) => (key.length === 1 && key !== ' ') || key.startsWith('y ') || key === '1–9';

/**
 * The legend and the keys: what the type icons, the status glyphs and the priority symbols mean (from the workflow) and every built
 * key of the interaction map, by where it holds: the keys everywhere, of an item and of the shown view first, then the legend; on a
 * touch screen the legend first. The root of the app owns it, so `?` opens it on every page. With single keys off it names none of them.
 * "Licences" shows the text of `licences.txt` in the same dialog, so an app on a home screen never leaves for a page without a way back.
 */
export function HelpDialog({ open, onOpenChange, trigger = true, view }: HelpDialogProps) {
  const workflow = useWorkflow();
  const colouredTypeIcons = useColouredTypeIcons();
  const singleKeys = useSingleKeys();
  const phone = useBreakpoint() === 'phone';
  const touch = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
  // `null`: the help shows. Else the licences, with their text once it has arrived.
  const [licences, setLicences] = useState<{ text?: string } | null>(null);
  // Back from the licences: the focus returns to the button that led there.
  const [back, setBack] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const showLicences = () => {
    setLicences({});
    body.current?.scrollTo(0, 0);
    const show = (text: string) => setLicences((now) => now && { text });
    void fetch('licences.txt')
      .then((answer) => (answer.ok ? answer.text() : Promise.reject(new Error(answer.statusText))))
      .then(show, () => show('The licences could not be loaded.'));
  };
  const first: (InteractionScope | undefined)[] = ['app', 'item', 'open', view];
  // What the descriptions type in the editor is text, not a shortcut: its keys stay.
  const entries = (INTERACTIONS as readonly Interaction[]).map((entry) => ({ ...entry, keys: singleKeys || entry.scope === 'editor' ? entry.keys : entry.keys?.filter((key) => !actsAlone(key)) }));
  // A section whose keys the switch all took has no heading either.
  const listed = KEY_SECTIONS.filter(([scope]) => entries.some((entry) => entry.scope === scope && !!entry.keys?.length));
  const ordered = listed.sort(([a], [b]) => (first.indexOf(a) + 1 || 9) - (first.indexOf(b) + 1 || 9));
  const sections = ordered.map(([scope, title]) => (
    <Section key={scope} title={title}>
      <DescriptionList>
        {entries.map(
          (entry) =>
            entry.scope === scope &&
            !!entry.keys?.length && (
              <DescriptionItem key={entry.id} label={alternatives(entry.keys.map((key) => keyText(key)))}>
                {entry.label}
              </DescriptionItem>
            )
        )}
      </DescriptionList>
    </Section>
  ));
  const before = ordered.filter(([scope]) => first.includes(scope)).length;
  const legend = [
        <Section key="type" title="Type, the icon before a title">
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
        </Section>,
        <Section key="status" title="Status, the glyph in its column">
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
        </Section>,
        <Section key="priority" title="Priority, the symbol before a name">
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
        </Section>,
        <Section key="mark" title="Mark, on a card and a row">
          <DescriptionList>
            <DescriptionItem label="blocked">
              <Stack direction="row" gap={2} align="center">
                <Icon glyph={Ban} tone="red" />
                <Text variant="body">Waits for another item.</Text>
              </Stack>
            </DescriptionItem>
          </DescriptionList>
        </Section>,
        view === 'waves' && (
          <Section key="waves" title="Waves">
            <WaveLegend list={phone} />
          </Section>
        )
  ];
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      // It opens with the help again.
      onOpenChangeComplete={(next) => !next && (setLicences(null), setBack(false))}
      size="lg"
      title={licences ? 'Licences' : 'Keys and legend'}
      description={licences ? 'The third-party packages in lif and their licence texts.' : singleKeys && !touch ? 'Click a row or press Tab, then use the keys. A capital letter means Shift.' : 'What the icons and symbols mean, and the keys.'}
      headerStart={licences ? <Button autoFocus icon={ChevronLeft} label="Back to keys and legend" onClick={() => (setLicences(null), setBack(true))} /> : undefined}
      bodyRef={body}
      labels={{ close: 'Close keys and legend' }}
      trigger={trigger ? <Button icon={CircleQuestionMark} label={singleKeys ? 'Keys and legend (?)' : 'Keys and legend'} aria-keyshortcuts={singleKeys ? '?' : undefined} /> : undefined}
    >
      {licences ? (
        <Text variant="body" preformatted>
          {licences.text ?? 'Loading…'}
        </Text>
      ) : (
        <Stack gap={4}>
          {!singleKeys && <Text variant="body">Single-key shortcuts are off. Turn them on in App settings.</Text>}
          <SectionGrid twoFrom="dialog">{touch ? [...legend, ...sections] : [...sections.slice(0, before), ...legend, ...sections.slice(before)]}</SectionGrid>
          {/* The row keeps the button as wide as its word; a finger gets 44 px of height (the hit area of a link action). */}
          <Stack direction="row">
            <Button appearance="link" autoFocus={back} onClick={showLicences}>
              Licences
            </Button>
          </Stack>
        </Stack>
      )}
    </Dialog>
  );
}
