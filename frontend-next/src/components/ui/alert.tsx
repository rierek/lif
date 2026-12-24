import { CircleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { Icon } from './icon';
import { Text } from './text';

type AlertProps = {
  /** The message: what failed and, where known, the fix. */
  children: ReactNode;
} & { [data: `data-${string}`]: string | number | boolean | undefined };

/** A message about a failure, announced as it appears (`role="alert"`): an icon and the text in the danger colour. */
export function Alert({ children, ...data }: AlertProps) {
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
