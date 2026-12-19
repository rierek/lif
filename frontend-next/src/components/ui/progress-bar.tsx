import { cn } from '@/lib/utils';

interface ProgressBarProps {
  /** Children done. Clamped to `total`. */
  done: number;
  /** All children. A bar with a total of 0 is empty. */
  total: number;
  /** The accessible name: what the bar measures. */
  label: string;
  /** Recede by colour (`text-text-dim`), for done or context rows. */
  dim?: boolean;
}

/** A thin bar of done over total on the native `<progress>`; the fill is the text colour of the row, so `dim` recedes with it. */
export function ProgressBar({ done, total, label, dim }: ProgressBarProps) {
  return (
    <progress
      aria-label={label}
      title={`${done}/${total}`}
      value={Math.min(done, total)}
      max={Math.max(total, 1)}
      className={cn(
        'h-1 w-full shrink-0 appearance-none overflow-hidden rounded-xs bg-inset align-middle',
        '[&::-webkit-progress-bar]:bg-inset [&::-moz-progress-bar]:bg-current [&::-webkit-progress-value]:bg-current',
        dim ? 'text-text-dim' : 'text-brand'
      )}
    />
  );
}
