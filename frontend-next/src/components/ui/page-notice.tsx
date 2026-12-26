import { useLayoutEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';
import { NOTICES_ID } from './toast-region';

type PageNoticeProps = {
  /** What happened or what the person can do, in one or two sentences. */
  children: ReactNode;
  /** The buttons at the end of the line. */
  actions?: ReactNode;
  /** A red frame: something is lost or broken. */
  danger?: boolean;
  /** `alert` for what needs the person now; `status` (default) waits. */
  role?: 'alert' | 'status';
  /** It can wait: hidden while a dialog or a drawer is open. */
  yields?: boolean;
};

/**
 * One line at the foot of the window. It places itself in the notice area of the `ToastRegion`, under the messages, and the page,
 * a drawer and a full-screen dialog end above it. It stays until its host removes it.
 */
export function PageNotice({ children, actions, danger = false, role = 'status', yields = false }: PageNoticeProps) {
  // `null`: no area around (a story of the notice alone), it shows where it stands.
  const [area, setArea] = useState<HTMLElement | null>();
  useLayoutEffect(() => setArea(document.getElementById(NOTICES_ID)), []);
  if (area === undefined) return null;
  const shown = (
    <div
      role={role}
      className={cn(
        'pointer-events-auto flex w-fit max-w-full flex-wrap items-center gap-x-3 gap-y-2 self-center rounded-md border bg-shell p-3 text-sm text-text md:self-start',
        danger ? 'border-status-danger' : 'border-border',
        yields && '[body:has([role=dialog])_&]:hidden'
      )}
    >
      <span>{children}</span>
      {actions && <span className="flex gap-2">{actions}</span>}
    </div>
  );
  return area ? createPortal(shown, area) : shown;
}
