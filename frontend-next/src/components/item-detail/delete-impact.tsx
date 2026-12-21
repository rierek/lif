import { TypeGlyph } from '@/components/item/type-glyph';
import { List } from '@/components/ui/list';
import { Text } from '@/components/ui/text';

/** What a link means for the item that goes: the linking item holds the link in `kind`. */
const KIND_WORDS: Record<string, string> = { parent: 'child', blocking: 'blocks this', blocked_by: 'blocked by this' };

/** An item that links to the deleted one, and how. */
export interface ImpactLink {
  /** The link as the linking item holds it: `parent`, `blocking` or `blocked_by`. */
  kind: string;
  item: { id: string; title: string; type: string };
}

type DeleteImpactProps = {
  /** The title of the item that goes. */
  title: string;
  /** Its ID. */
  id: string;
  /** The file of the item. */
  path: string;
  /** The items that link to it: each is named with its type, title, ID and how it links. */
  links: readonly ImpactLink[];
  /** The names of its attachments. */
  attachments: readonly string[];
};

/**
 * What a delete changes, in words: the item (title, ID, file), the items that link to it and its attachments, each as an open list. A
 * list that would be empty does not show.
 */
export function DeleteImpact({ title, id, path, links, attachments }: DeleteImpactProps) {
  return (
    <div className="grid gap-4">
      <div data-testid="delete-item" className="grid gap-0.5">
        <Text variant="label">{title}</Text>
        <Text variant="id" tone="dim">
          {id}
        </Text>
        <span className="font-mono break-all">
          <Text variant="meta">{path}</Text>
        </span>
      </div>
      {links.length > 0 && (
        <section className="grid gap-1">
          <Text variant="label" render={<h3 />}>
            Items that link to it ({links.length})
          </Text>
          <div data-testid="delete-links">
            <List label="Items that link to it">
              {links.map(({ kind, item }) => (
                <span key={`${kind}:${item.id}`} className="flex min-w-0 items-start gap-2">
                  <span className="flex h-5 items-center">
                    <TypeGlyph type={item.type} />
                  </span>
                  <span className="grid min-w-0">
                    <Text variant="body">{item.title}</Text>
                    <span className="flex flex-wrap gap-x-2">
                      <Text variant="id" tone="dim">
                        {item.id}
                      </Text>
                      <Text variant="meta">{KIND_WORDS[kind] ?? kind}</Text>
                    </span>
                  </span>
                </span>
              ))}
            </List>
          </div>
          <Text variant="description">The links are removed from these items; children lose their parent. The links come back when the item is restored.</Text>
        </section>
      )}
      {attachments.length > 0 && (
        <section className="grid gap-1">
          <Text variant="label" render={<h3 />}>
            Attachments ({attachments.length})
          </Text>
          <div data-testid="delete-attachments">
            <List label="Attachments">
              {attachments.map((name) => (
                <Text key={name} variant="code">
                  {name}
                </Text>
              ))}
            </List>
          </div>
        </section>
      )}
    </div>
  );
}
