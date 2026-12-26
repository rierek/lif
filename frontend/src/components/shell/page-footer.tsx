import type { ReactNode } from 'react';

type PageFooterProps = {
  /** The content of the footer. Without it the footer renders nothing: an empty footer landmark would be announced with nothing in it. */
  children?: ReactNode;
};

/** The foot of every page, below the main area; a frame until there is content for it. */
export function PageFooter({ children }: PageFooterProps) {
  if (!children) return null;
  return <footer className="border-t border-border px-4 py-3 text-sm text-text-muted">{children}</footer>;
}
