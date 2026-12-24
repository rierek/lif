import { Badge } from '@/components/ui/badge';
import { List } from '@/components/ui/list';

type TagListProps = {
  /** The tags of the item, in their order; none renders nothing. */
  tags: readonly string[];
};

/** The tags of an item as round pills in a wrapping row, named "Tags" for assistive technology. */
export function TagList({ tags }: TagListProps) {
  if (tags.length === 0) return null;
  return (
    <List direction="row" label="Tags">
      {tags.map((tag) => (
        <Badge key={tag} appearance="pill">
          {tag}
        </Badge>
      ))}
    </List>
  );
}
