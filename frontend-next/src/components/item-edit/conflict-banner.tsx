import { lazy, Suspense, useId, useState } from 'react';

/** One changed field: a label to show, the value on disk and the value the person wants. */
export interface ConflictDifference {
  key: string;
  label: string;
  disk: string;
  pending: string;
}

export interface ConflictBannerTexts {
  headline: string;
  detail: string;
  reload: string;
  showDifferences: string;
  hideDifferences: string;
  keepMine: string;
  disk: string;
  pending: string;
  /** Said under a value the difference view cut. */
  cut: string;
  loading: string;
}

export interface ConflictBannerProps {
  texts: ConflictBannerTexts;
  differences: readonly ConflictDifference[];
  onReload: () => void;
  onShowDifferences: () => void;
  onKeepMine: () => void;
}

// The difference view loads when it is first asked for: most conflicts end with a click on Reload or Keep mine.
const Differences = lazy(() => import('./line-diff-view'));

const BUTTON =
  'rounded-md border border-border-strong bg-background px-2 py-1 text-xs text-text hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring';

/** A foreign change met a pending one. It knows only what it shows: texts, differences and the three actions, no draft, no etag, no field. */
export function ConflictBanner({ texts, differences, onReload, onShowDifferences, onKeepMine }: ConflictBannerProps) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const toggle = () => {
    if (!open) onShowDifferences();
    setOpen(!open);
  };
  return (
    <section
      role="alert"
      data-testid="conflict-banner"
      className="grid gap-2 rounded-md border border-status-warning bg-status-warning-soft p-3 text-sm text-text"
    >
      <p className="font-medium">{texts.headline}</p>
      <p className="text-text-muted">{texts.detail}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={BUTTON} onClick={onReload}>
          {texts.reload}
        </button>
        <button type="button" className={BUTTON} aria-expanded={open} aria-controls={listId} onClick={toggle}>
          {open ? texts.hideDifferences : texts.showDifferences}
        </button>
        <button type="button" className={BUTTON} onClick={onKeepMine}>
          {texts.keepMine}
        </button>
      </div>
      <div id={listId}>
        {open && (
          <Suspense fallback={<p role="status">{texts.loading}</p>}>
            <Differences differences={differences} texts={texts} />
          </Suspense>
        )}
      </div>
    </section>
  );
}
