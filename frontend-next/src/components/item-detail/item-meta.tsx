import type { ReactNode } from 'react';
import type { Row } from '@/lib/live-store';
import { CopyButton } from '@/components/ui/copy-button';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { useWorkflow } from '@/lib/workflow';
import { PriorityLabel } from '@/components/item/priority-label';
import { TagList } from '@/components/item/tag-list';
import { TypeGlyph } from '@/components/item/type-glyph';

type ItemMetaProps = {
  /** The item. */
  id: string;
  /** Its type, priority and tags; without a row only the ID shows. */
  row: Pick<Row, 'type' | 'priority' | 'tags'> | undefined;
  /** The title as an `h2` under the line, then the tags, where no header names the item (an archived item). */
  title?: string;
  /** The item menu (`ItemMenu`): it stands right of the ID. */
  menu?: ReactNode;
};

/**
 * The line above an item's title: the type (glyph in its colour and name) and the priority, salient in its colour, on the left; the ID with
 * its copy button on the right. With `title` it is the whole head: the line, the title, the tags.
 */
export function ItemMeta({ id, row, title, menu }: ItemMetaProps) {
  const workflow = useWorkflow();
  const type = workflow.type(row?.type ?? '');
  // A priority without a symbol keeps its word on a phone too.
  const word = !!row?.priority && !workflow.priority(row.priority).symbol;
  const line = (
    // On a phone the line stays one, beside Expand and Close, so Tab goes as the eye does: the type and the priority are their
    // glyphs (their names stay for a screen reader), and a long ID is cut. A priority's word leaves no room below 360 px: there
    // the ID and the buttons take a second line, from the left.
    <div data-testid="item-meta" className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 max-sm:gap-x-2', word ? 'min-[22.5rem]:max-sm:flex-nowrap' : 'max-sm:flex-nowrap')}>
      {row && (
        <span className="inline-flex items-center gap-1.5">
          <TypeGlyph type={row.type} />
          {/* The glyph is named by the type already. */}
          <span aria-hidden className="max-sm:hidden">
            <Text variant="meta">{type.name}</Text>
          </span>
        </span>
      )}
      {row?.priority && <PriorityLabel priority={row.priority} salient compact />}
      {/* Under a coarse pointer the buttons stand so far apart that their 44 px hit areas do not overlap; a long ID is cut for them. */}
      <span className={cn('ml-auto flex min-w-0 items-center gap-1 pointer-coarse:gap-2.5', word && 'max-[22.5rem]:ml-0')}>
        <CopyButton text={id} what="the id" />
        {menu && <span className="flex items-center gap-1 pointer-coarse:gap-5">{menu}</span>}
      </span>
    </div>
  );
  if (title === undefined) return line;
  return (
    <header className="grid grid-cols-1 gap-2">
      {line}
      <Text variant="heading" render={<h2 />} data-testid="title">
        {title}
      </Text>
      {row && <TagList tags={row.tags} />}
    </header>
  );
}
