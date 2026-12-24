import type { ReactNode } from 'react';

type EmptyStateProps = {
  /** What is missing and why, in one sentence. */
  message: ReactNode;
  /** The ways out (Buttons); leave it out when there is none. */
  actions?: ReactNode;
} & { [data: `data-${string}`]: string | number | boolean | undefined };

/** What a view shows when it has nothing to show: the message, then the actions that change that. */
export function EmptyState({ message, actions, ...data }: EmptyStateProps) {
  return (
    <div {...data} className="flex flex-col items-start gap-3 p-6 text-sm text-text">
      <p>{message}</p>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
