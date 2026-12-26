import { useRef, useState, type ReactNode } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { LoadingNote } from '@/components/ui/loading-note';
import { Section } from '@/components/ui/section';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { startRowKey } from '@/lib/use-return-focus';
import { useRetryFocus } from '@/lib/use-retry-focus';

type StartSectionProps = {
  /** The name of the section, its heading. */
  title: string;
  /** The number beside the heading; leave it out while it is not known. */
  total?: number;
  /** The keys of the rows in their order (the item ID, or `cause:<id>`): one of them is the tab stop of the section. */
  keys?: readonly string[];
  /** The content is not known yet. */
  loading?: boolean;
  /** What that content is, as it follows "Loading": "the blocked items". */
  loadingWhat: string;
  /** Why the content could not be loaded; the last content stays below. */
  error?: string;
  /** Asks again after an error. */
  onRetry?: () => void;
  /** The line that says there is nothing; shown in place of the rows. */
  empty?: string;
  /** A line above the rows, such as what happened since the last visit. */
  note?: string;
  /** The way to what the section does not show, with a line before it when that needs saying. */
  foot?: { label: string; onClick: (section: Element) => void; text?: string };
  /** Told while the pointer is over the section or the focus is in it, so that the host can keep its rows still. */
  onHold?: (held: boolean) => void;
  /** The rows, given the key of the row that is the tab stop. */
  children?: (tabStop: string) => ReactNode;
};

/**
 * One section of Start: its heading with the count, a line while it loads or is empty, its rows and the way to the rest. It is
 * one tab stop: the row that had the focus last, else the first; then that row's menu, then the foot.
 */
export function StartSection({ title, total, keys = [], loading = false, loadingWhat, error, onRetry, empty, note, foot, onHold, children }: StartSectionProps) {
  const [cursor, setCursor] = useState<string>();
  const inside = useRef({ pointer: false, focus: false });
  const hold = (next: Partial<{ pointer: boolean; focus: boolean }>) => {
    Object.assign(inside.current, next);
    onHold?.(inside.current.pointer || inside.current.focus);
  };
  const tabStop = (cursor !== undefined && keys.includes(cursor) ? cursor : keys[0]) ?? '';
  const root = useRef<HTMLDivElement>(null);
  const again = useRetryFocus(onRetry, !!error, loading, () => root.current?.querySelector<HTMLElement>('[role="row"][tabindex="0"]'));
  return (
    <div
      ref={root}
      data-start-section=""
      onFocus={(event) => {
        const key = startRowKey(event.target.closest('[role="row"]'));
        if (key) setCursor(key);
        hold({ focus: true });
      }}
      // A row's menu is drawn outside the section and still belongs to it.
      onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && !event.relatedTarget?.closest('[role="menu"]') && hold({ focus: false })}
      onPointerEnter={() => hold({ pointer: true })}
      onPointerLeave={() => hold({ pointer: false })}
    >
      <Section level="view" title={title} count={total}>
        {error && (
          <Stack gap={2} align="start">
            <Alert>{error}</Alert>
            {onRetry && (
              <Button ref={again.button} appearance="outline" onClick={again.press}>
                Try again
              </Button>
            )}
          </Stack>
        )}
        {loading ? (
          !error && <LoadingNote what={loadingWhat} />
        ) : (
          <>
            {note && <Text variant="meta">{note}</Text>}
            {empty && <Text variant="description">{empty}</Text>}
            {children?.(tabStop)}
            {foot && (
              <div>
                {foot.text && <Text variant="meta">{foot.text} </Text>}
                <Button appearance="link" onClick={(event) => foot.onClick(event.currentTarget.closest('[data-start-section]')!)}>
                  {foot.label}
                </Button>
              </div>
            )}
          </>
        )}
      </Section>
    </div>
  );
}
