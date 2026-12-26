import { createContext, use, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

// Written out in full: Tailwind finds a class only as a whole string.
const SIZE = {
  default: { list: 'gap-y-2 text-sm', term: 'pt-0.5 text-xs text-text-muted wrap-anywhere' },
  small: { list: 'gap-y-0.5 text-xs text-text-muted', term: '' }
} as const;
const Size = createContext<keyof typeof SIZE>('default');

type DescriptionListProps = {
  /** `default`: properties, the value in body text beside a small muted term. `small`: facts in small muted text throughout. */
  size?: keyof typeof SIZE;
  /** The items (`DescriptionItem`). */
  children: ReactNode;
};

/** Terms and their values in two columns: the term in a narrow column, the value beside it. */
export function DescriptionList({ size = 'default', children }: DescriptionListProps) {
  return (
    <dl className={cn('grid grid-cols-[minmax(0,6.5rem)_minmax(0,1fr)] gap-x-3', SIZE[size].list)}>
      <Size value={size}>{children}</Size>
    </dl>
  );
}

type DescriptionItemProps = {
  /** The term. */
  label: string;
  /** The test ID of the value; the term takes it with `-key`. */
  testId?: string;
  /** The value is code (an etag, a path): monospace, broken anywhere. */
  mono?: boolean;
  /** The value. */
  children?: ReactNode;
};

/** One term and its value in a DescriptionList. */
export function DescriptionItem({ label, testId, mono = false, children }: DescriptionItemProps) {
  const size = use(Size);
  return (
    <div className="contents">
      <dt data-testid={testId && `${testId}-key`} className={SIZE[size].term || undefined}>
        {label}
      </dt>
      <dd data-testid={testId} className={mono ? 'font-mono break-all' : 'min-w-0'}>
        {children}
      </dd>
    </div>
  );
}
