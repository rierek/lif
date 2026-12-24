import { CircleQuestionMark } from 'lucide-react';
import { Dialog } from '@/components/dialog/dialog';
import { PriorityLabel } from '@/components/item/priority-label';
import { Button } from '@/components/ui/button';
import { DescriptionItem, DescriptionList } from '@/components/ui/description-list';
import { Icon } from '@/components/ui/icon';
import { Section } from '@/components/ui/section';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { useColouredTypeIcons } from '@/lib/use-coloured-type-icons';
import { TREE_KEYS } from '@/lib/use-tree-keys';
import { useWorkflow } from '@/lib/workflow';

type HelpDialogProps = {
  /** The dialog shows. The page owns it, so `?` can open it from anywhere. */
  open: boolean;
  /** Called when the dialog opens (the Help button) or closes. */
  onOpenChange: (open: boolean) => void;
  /** The view is a tree with keys (the Roadmap view): the dialog is the "Legend and keys", lists the keys of the tree and the button names `?`. Without it: the "Legend", icons and symbols only. */
  tree?: boolean;
  /** Draw the Help button as the dialog's trigger (default). A page that loads the dialog on demand draws the button itself and passes `false`. */
  trigger?: boolean;
};

/**
 * The legend of the items page: what the type icons, the status glyphs and the priority symbols mean (from the workflow) and, for the Roadmap view, the keys of the
 * tree (from `use-tree-keys.ts`, the table the handler uses). The trigger is the Help button.
 */
export function HelpDialog({ open, onOpenChange, tree = false, trigger = true }: HelpDialogProps) {
  const workflow = useWorkflow();
  const colouredTypeIcons = useColouredTypeIcons();
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={tree ? 'Legend and keys' : 'Legend'}
      description={tree ? 'What the icons and symbols mean, and the keys of the tree.' : 'What the icons and symbols mean.'}
      labels={{ close: 'Close help' }}
      trigger={trigger ? <Button icon={CircleQuestionMark} label={tree ? 'Help (?)' : 'Help'} aria-keyshortcuts={tree ? '?' : undefined} /> : undefined}
    >
      <Stack gap={4}>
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
        {tree && (
          <Section title="Keys">
            <DescriptionList>
              {TREE_KEYS.map(({ keys, action }) => (
                <DescriptionItem key={action} label={keys.join(' / ')}>
                  {action}
                </DescriptionItem>
              ))}
            </DescriptionList>
          </Section>
        )}
      </Stack>
    </Dialog>
  );
}
