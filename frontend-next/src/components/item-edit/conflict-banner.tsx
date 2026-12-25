import { Suspense, useId, useState } from 'react';
import { lazyPart } from '@/lib/lazy-part';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import type { ConflictBannerTexts, ConflictDifference } from './conflict-banner-model';

type ConflictBannerProps = {
  /** The words of the banner (`CONFLICT_TEXTS`). */
  texts: ConflictBannerTexts;
  /** The fields that differ: a label, the value on disk and the person's. */
  differences: readonly ConflictDifference[];
  /** Reload: the change goes, the stored values show. */
  onReload: () => void;
  /** Show differences opens the list (the banner opens it; this tells the host). */
  onShowDifferences: () => void;
  /** Keep mine: the change overwrites the file. */
  onKeepMine: () => void;
  /** Keep mine is off for now. */
  keepMineOff?: boolean;
};

// The difference view loads when it is first asked for: most conflicts end with a click on Reload or Keep mine.
const DifferenceList = lazyPart(() => import('./difference-list').then((m) => m.DifferenceList));

/**
 * A foreign change met a pending one: what happened, that the change is not saved, and Reload, Show differences and Keep mine. The
 * differences open under the buttons, the value on disk above the person's (owner pick, conflict A). It knows only what it shows:
 * texts, differences and the three actions, no draft, no etag, no field.
 */
export function ConflictBanner({ texts, differences, onReload, onShowDifferences, onKeepMine, keepMineOff = false }: ConflictBannerProps) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const toggle = () => {
    if (!open) onShowDifferences();
    setOpen(!open);
  };
  return (
    <Alert
      appearance="banner"
      tone="warning"
      heading={texts.headline}
      data-testid="conflict-banner"
      actions={
        <>
          <Button appearance="outline" onClick={onReload}>
            {texts.reload}
          </Button>
          <Button appearance="outline" aria-expanded={open} aria-controls={listId} onClick={toggle}>
            {open ? texts.hideDifferences : texts.showDifferences}
          </Button>
          <Button appearance="outline" disabled={keepMineOff} onClick={onKeepMine}>
            {texts.keepMine}
          </Button>
        </>
      }
      details={
        <div id={listId}>
          {open && (
            <Suspense
              fallback={
                <Text variant="meta" role="status">
                  {texts.loading}
                </Text>
              }
            >
              <DifferenceList differences={differences} texts={texts} />
            </Suspense>
          )}
        </div>
      }
    >
      {texts.detail}
    </Alert>
  );
}
