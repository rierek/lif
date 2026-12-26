import { X } from 'lucide-react';
import { Button } from './button';

type ChipProps = {
  /** The lead word: what the chip narrows (`In`). */
  label: string;
  /** What it narrows to. */
  value: string;
  /** Takes the chip away; the remove button carries `removeLabel` as its name. */
  onRemove: () => void;
  /** The accessible name of the remove button (Clear scope). */
  removeLabel: string;
} & { [data: `data-${string}`]: string | number | boolean | undefined };

/**
 * One active narrowing of a view, with a button that removes it. It is drawn like the filter chips of the toolbar (FEK
 * `data-view-toolbar`): a bold muted lead word, the value on a grey wash, the remove button at its end.
 */
export function Chip({ label, value, onRemove, removeLabel, ...data }: ChipProps) {
  return (
    <span {...data} className="inline-flex flex-wrap items-center gap-1 rounded-md border border-border bg-group px-2 py-1 text-sm">
      <span className="font-semibold text-text-muted">{label}:</span>
      <span className="inline-flex items-center gap-0.5 rounded bg-inset pl-1.5">
        {value}
        <Button icon={X} size="small" label={removeLabel} onClick={onRemove} />
      </span>
    </span>
  );
}
