import { CircleAlert, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { Icon } from './icon';
import { Text } from './text';

// The banner: a framed box on the soft tone of its colour; the icon takes the strong tone.
const BANNER = {
  danger: { box: 'border-status-danger bg-status-danger-soft', icon: 'text-status-danger', glyph: CircleAlert },
  warning: { box: 'border-status-warning bg-status-warning-soft', icon: 'text-status-warning', glyph: TriangleAlert }
} as const;

type AlertProps = {
  /** The message: what failed and, where known, the fix. In a banner, the line under the heading. */
  children: ReactNode;
  /** `inline` (default): one line in the danger colour. `banner`: a framed box with a heading, buttons and more content under them. */
  appearance?: 'inline' | 'banner';
  /** The colour of a banner: `danger` for a failure, `warning` for a choice the person must make (a conflict). An inline alert is always danger. */
  tone?: keyof typeof BANNER;
  /** The first line of a banner, in the label weight. */
  heading?: ReactNode;
  /** The buttons of a banner, in a row under the message. */
  actions?: ReactNode;
  /** What a banner shows under its buttons (the differences of a conflict). */
  details?: ReactNode;
} & { [data: `data-${string}`]: string | number | boolean | undefined };

/**
 * A message about a failure, announced as it appears (`role="alert"`). Inline: an icon and the text in the danger colour. Banner: a framed
 * box on the soft tone with an icon, a heading, the message, a row of buttons and more content, for a message the person acts on.
 */
export function Alert({ children, appearance = 'inline', tone = 'danger', heading, actions, details, ...data }: AlertProps) {
  if (appearance === 'inline') {
    return (
      <p {...data} role="alert" className="flex items-start gap-1.5 text-status-danger">
        <span className="flex h-5 items-center">
          <Icon glyph={CircleAlert} />
        </span>
        <Text variant="body" tone="danger">
          {children}
        </Text>
      </p>
    );
  }
  const look = BANNER[tone];
  return (
    <section {...data} role="alert" className={`grid gap-3 rounded-md border p-3 text-text ${look.box}`}>
      <div className="flex items-start gap-2">
        <span className={`flex h-5 items-center ${look.icon}`}>
          <Icon glyph={look.glyph} />
        </span>
        <div className="grid min-w-0 gap-0.5 wrap-anywhere">
          {heading && <Text variant="label">{heading}</Text>}
          <Text variant="body" render={<div />}>
            {children}
          </Text>
        </div>
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      {details}
    </section>
  );
}
