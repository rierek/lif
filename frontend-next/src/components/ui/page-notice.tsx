import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type PageNoticeProps = {
  /** What happened or what the person can do, in one or two sentences. */
  children: ReactNode;
  /** The buttons at the end of the line. */
  actions?: ReactNode;
  /** A red frame: something is lost or broken. */
  danger?: boolean;
  /** `alert` for what needs the person now; `status` (default) waits. */
  role?: 'alert' | 'status';
};

/** One line over the foot of the window, above the bottom bar of a phone and clear of the home indicator. It stays until its host removes it. */
export function PageNotice({ children, actions, danger = false, role = 'status' }: PageNoticeProps) {
  return (
    <div
      role={role}
      className={cn(
        'pointer-events-auto fixed right-[max(0.75rem,env(safe-area-inset-right))] bottom-[calc(5rem+env(safe-area-inset-bottom))] left-[max(0.75rem,env(safe-area-inset-left))] z-50 mx-auto flex w-fit flex-wrap items-center gap-3 rounded-md border bg-shell p-3 text-sm text-text md:bottom-[calc(1rem+env(safe-area-inset-bottom))]',
        danger ? 'border-status-danger' : 'border-border'
      )}
    >
      <span>{children}</span>
      {actions}
    </div>
  );
}
