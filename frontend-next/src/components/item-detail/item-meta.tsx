import type { ReactNode } from 'react';
import type { Row } from '@/lib/live-store';
import { CopyButton } from '@/components/ui/copy-button';
import { Text } from '@/components/ui/text';
import { useWorkflow } from '@/lib/workflow';
import { PriorityLabel } from '@/components/item/priority-label';
import { TypeGlyph } from '@/components/item/type-glyph';

type ItemMetaProps = {
  /** The item. */
  id: string;
  /** Its type and priority; without a row only the ID shows. */
  row: Pick<Row, 'type' | 'priority'> | undefined;
  /** The item menu (`ItemMenu`): it stands right of the ID. */
  menu?: ReactNode;
};

/**
 * The line above an item's title: the type (glyph in its colour and name) and the priority, salient in its colour, on the left; the ID with
 * its copy button on the right.
 */
export function ItemMeta({ id, row, menu }: ItemMetaProps) {
  const type = useWorkflow().type(row?.type ?? '');
  return (
    <div data-testid="item-meta" className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {row && (
        <span className="inline-flex items-center gap-1.5">
          <TypeGlyph type={row.type} />
          {/* The glyph is named by the type already. */}
          <Text variant="meta" aria-hidden>
            {type.name}
          </Text>
        </span>
      )}
      {row?.priority && <PriorityLabel priority={row.priority} salient />}
      <span className="ml-auto flex items-center gap-1">
        <CopyButton text={id} what="the id" />
        {menu}
      </span>
    </div>
  );
}
