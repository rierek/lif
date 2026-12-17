import { useId, useMemo } from 'react';
import { Combobox } from '@/components/combobox/combobox';
import { tagOptions } from '@/components/find/facet-state';
import { ReasonText } from '@/components/item-edit/write-notice';
import { useSnapshot } from '@/lib/use-items';
import { useBulk } from './bulk-bar';
import { bulkChanges } from './bulk-model';

const text = (tag: string) => tag;

/**
 * Adds a tag to the checked rows or removes one from them, as a combobox that picks and acts (it never holds a value).
 * Add offers every tag on the live rows and `Create "<tag>"`; Remove offers the tags of the checked rows. Each option shows
 * how many checked items it changes and how many already are as it would leave them. The server's refusal of a tag is the report.
 */
export function TagAction({ field, label }: { field: 'addTags' | 'removeTags'; label: string }) {
  const { rows, reason, off, run } = useBulk();
  const { rows: live } = useSnapshot();
  const reasonId = useId();
  const adding = field === 'addTags';
  const options = useMemo(() => tagOptions(adding ? live.values() : rows), [adding, live, rows]);
  const changes = (tag: string) => bulkChanges(rows, field, tag).length;
  const pick = (tag: string) => {
    if (off === null) void run((current) => bulkChanges(current, field, tag));
  };
  const preview = (tag: string) => (
    <span className="ml-auto pl-4 text-xs text-text-muted">
      changes {changes(tag)} · already {rows.length - changes(tag)}
    </span>
  );
  return (
    <div className="w-44" title={reason ?? undefined}>
      {reason !== null && <ReasonText id={reasonId} text={reason} />}
      <Combobox
        aria-label={label}
        aria-describedby={reason !== null ? reasonId : undefined}
        items={options}
        itemLabel={text}
        itemKey={text}
        value={null}
        onValueChange={(tag) => tag !== null && pick(tag)}
        onCreate={adding ? pick : undefined}
        renderItem={(tag) => (
          <>
            <span>{tag}</span>
            {preview(tag)}
          </>
        )}
        labels={{ create: (tag) => `Create "${tag}" · changes ${changes(tag)} · already ${rows.length - changes(tag)}` }}
        placeholder={label}
        disabled={reason !== null}
      />
    </div>
  );
}
