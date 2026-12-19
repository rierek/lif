import { X } from 'lucide-react';
import { Button } from './button';

type ChipProps = {
  /** The lead word: what the chip narrows (`In`). */
  label: string;
  /** What it narrows to, set in bold. */
  value: string;
  /** Takes the chip away; the remove button carries `removeLabel` as its name. */
  onRemove: () => void;
  /** The accessible name of the remove button (Clear scope). */
  removeLabel: string;
} & { [data: `data-${string}`]: string | number | boolean | undefined };

/** One active narrowing of a view, with a button that removes it. */
export function Chip({ label, value, onRemove, removeLabel, ...data }: ChipProps) {
  return (
    <span {...data} className="inline-flex min-h-(--control-height) items-center gap-1 rounded-md border border-border-strong bg-inset pl-3 text-sm">
      <span>
        {label} <span className="font-semibold">{value}</span>
      </span>
      <Button icon={X} label={removeLabel} onClick={onRemove} className="hover:bg-canvas" />
    </span>
  );
}
