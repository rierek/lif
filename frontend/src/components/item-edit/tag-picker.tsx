import { Plus, X } from 'lucide-react';
import { useState, type KeyboardEvent } from 'react';
import { Combobox } from '@/components/combobox/combobox';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { List } from '@/components/ui/list';
import type { ItemPatch } from '@/lib/live-store';

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

type TagPickerProps = {
  /** The tags of the item now. */
  tags: readonly string[];
  /** Every tag a person may add: the tags of the store, sorted by name (`tagOptions`). The item's own tags are left out. */
  options: readonly string[];
  /** A tag added or removed, as the difference only: `{ addTags }` or `{ removeTags }`. */
  onPick: (patch: ItemPatch) => void;
  /** The tags cannot change now: the buttons are off. */
  disabled?: boolean;
};

/**
 * The tags as round pills, each with a button that removes it, and "Add tag", which turns into a field over the tags of the store with
 * `Create "<text>"` for a new one (owner pick, tags A). The field stays for the next tag; Escape or its Cancel button closes it. It emits
 * only the difference and knows no draft and no etag.
 */
export function TagPicker({ tags, options, onPick, disabled = false }: TagPickerProps) {
  const [adding, setAdding] = useState(false);
  // Each added tag mounts a new, empty field, so several tags go in one after the other.
  const [round, setRound] = useState(0);
  const [listOpen, setListOpen] = useState(false);
  const add = (tag: string) => {
    const name = tag.trim();
    if (name !== '' && !tags.some((have) => same(have, name))) onPick({ addTags: [name] });
    setRound(round + 1);
  };
  // Escape closes the open list first (the combobox), then the field; it never reaches the drawer.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    if (!listOpen) setAdding(false);
  };
  return (
    <div className="grid w-full gap-2">
      {tags.length > 0 && (
        <List direction="row" label="Tags of the item">
          {tags.map((tag) => (
            <Badge
              key={tag}
              appearance="pill"
              data-testid="tag-chip"
              trailing={<Button icon={X} size="small" label={`Remove tag ${tag}`} disabled={disabled} onClick={() => onPick({ removeTags: [tag] })} />}
            >
              {tag}
            </Badge>
          ))}
        </List>
      )}
      {adding && !disabled ? (
        <div className="flex items-center gap-1" onKeyDown={onKeyDown}>
          <div className="w-56 max-w-full">
            <Combobox
              key={round}
              aria-label="Add a tag"
              autoFocus
              placeholder="Tag name"
              items={options.filter((option) => !tags.some((have) => same(have, option)))}
              value={null}
              onValueChange={(tag) => tag && add(tag)}
              itemLabel={(tag) => tag}
              itemKey={(tag) => tag}
              onCreate={add}
              onOpenChange={setListOpen}
            />
          </div>
          <Button icon={X} size="small" label="Cancel adding a tag" onClick={() => setAdding(false)} />
        </div>
      ) : (
        <Button icon={Plus} size="small" appearance="outline" disabled={disabled} onClick={() => setAdding(true)} className="justify-self-start">
          Add tag
        </Button>
      )}
    </div>
  );
}
