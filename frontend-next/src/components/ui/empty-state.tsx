import type { ReactNode } from 'react';
import { Text } from './text';

type EmptyStateProps = {
  /** The headline, an `h2`: what is empty, in a few words. Leave it out for a message alone. */
  title?: string;
  /** What is missing and why, in one sentence. */
  message: ReactNode;
  /** The ways out (Buttons); leave it out when there is none. */
  actions?: ReactNode;
  /** A way out that leaves the app (a page of the documentation); it opens beside the app. */
  link?: { href: string; label: string };
} & { [data: `data-${string}`]: string | number | boolean | undefined };

/** What a view shows when it has nothing to show: the headline, the message, then the actions that change that. */
export function EmptyState({ title, message, actions, link, ...data }: EmptyStateProps) {
  return (
    <div {...data} className="flex flex-col items-start gap-3 p-6 text-sm text-text">
      <div className="grid gap-1">
        {title && (
          <Text variant="heading" render={<h2 />}>
            {title}
          </Text>
        )}
        <p className={title ? 'text-text-muted' : undefined}>{message}</p>
      </div>
      {/* A width of their own, so a way out that fills its row (a picker) has one. */}
      {actions && <div className="flex w-full max-w-md flex-wrap items-center gap-2">{actions}</div>}
      {link && (
        <a href={link.href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-(--control-height) items-center underline underline-offset-2 hover:decoration-2">
          {link.label}
        </a>
      )}
    </div>
  );
}
