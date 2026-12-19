import { CircleQuestionMark } from 'lucide-react';
import { Dialog } from '@/components/dialog/dialog';
import { Button } from '@/components/ui/button';
import { DescriptionItem, DescriptionList } from '@/components/ui/description-list';
import { Icon } from '@/components/ui/icon';
import { Section } from '@/components/ui/section';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { TREE_KEYS } from '@/lib/use-tree-keys';
import { useWorkflow } from '@/lib/workflow';

type HelpDialogProps = {
  /** The dialog shows. The page owns it, so `?` can open it from anywhere. */
  open: boolean;
  /** Called when the dialog opens (the Help button) or closes. */
  onOpenChange: (open: boolean) => void;
};

/**
 * The key of the roadmap: what the type icons and the status glyphs mean (from the workflow) and the keys of the tree (from
 * `use-tree-keys.ts`, the table the handler uses). The trigger is the Help button.
 */
export function HelpDialog({ open, onOpenChange }: HelpDialogProps) {
  const workflow = useWorkflow();
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title="Roadmap key"
      description="What the icons mean, and the keys of the tree."
      labels={{ close: 'Close help' }}
      trigger={<Button icon={CircleQuestionMark} label="Help (?)" aria-keyshortcuts="?" />}
    >
      <Stack gap={4}>
        <Section title="Type, the icon before a title">
          <DescriptionList>
            {workflow.types
              .filter((type) => type.roadmap)
              .map((type) => (
                <DescriptionItem key={type.name} label={type.name}>
                  <Stack direction="row" gap={2} align="center">
                    <Icon glyph={type.glyph} tone={type.color} />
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
        <Section title="Keys">
          <DescriptionList>
            {TREE_KEYS.map(({ keys, action }) => (
              <DescriptionItem key={action} label={keys.join(' / ')}>
                {action}
              </DescriptionItem>
            ))}
          </DescriptionList>
        </Section>
      </Stack>
    </Dialog>
  );
}
