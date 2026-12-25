import { useState, type ReactNode } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Section } from '@/components/ui/section';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { startRowKey } from '@/lib/use-return-focus';

type StartSectionProps = {
  /** The name of the section, its heading. */
  title: string;
  /** The number beside the heading; leave it out while it is not known. */
  total?: number;
  /** The keys of the rows in their order (the item ID, or `cause:<id>`): one of them is the tab stop of the section. */
  keys?: readonly string[];
  /** The content is not known yet. */
  loading?: boolean;
  /** Why the content could not be loaded; the last content stays below. */
  error?: string;
  /** Asks again after an error. */
  onRetry?: () => void;
  /** The line that says there is nothing; shown in place of the rows. */
  empty?: string;
  /** The way to what the section does not show. */
  foot?: { label: string; onClick: () => void };
  /** The rows, given the key of the row that is the tab stop. */
  children?: (tabStop: string) => ReactNode;
};

/**
 * One section of Start: its heading with the count, a line while it loads or is empty, its rows and the way to the rest. It is
 * one tab stop: the row that had the focus last, else the first; then that row's menu, then the foot.
 */
export function StartSection({ title, total, keys = [], loading = false, error, onRetry, empty, foot, children }: StartSectionProps) {
  const [cursor, setCursor] = useState<string>();
  const tabStop = (cursor !== undefined && keys.includes(cursor) ? cursor : keys[0]) ?? '';
  return (
    <div
      data-start-section=""
      onFocus={(event) => {
        const key = startRowKey(event.target.closest('[role="row"]'));
        if (key) setCursor(key);
      }}
    >
      <Section level="view" title={title} count={total}>
        {error && (
          <Stack gap={2} align="start">
            <Alert>{error}</Alert>
            {onRetry && <Button onClick={onRetry}>Try again</Button>}
          </Stack>
        )}
        {loading ? (
          !error && (
            <Text variant="description" role="status">
              Loading
            </Text>
          )
        ) : (
          <>
            {empty && <Text variant="description">{empty}</Text>}
            {children?.(tabStop)}
            {foot && (
              <div>
                <Button appearance="link" onClick={foot.onClick}>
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
