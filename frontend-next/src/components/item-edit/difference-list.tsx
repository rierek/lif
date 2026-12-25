import { Text } from '@/components/ui/text';
import type { ConflictBannerTexts, ConflictDifference } from './conflict-banner-model';
import { lineDiff, type LineOp } from './line-diff';

const MARK: Record<LineOp['kind'], string> = { same: ' ', removed: '−', added: '+', fold: '⋯' };
const TONE: Record<LineOp['kind'], string> = { same: '', removed: 'bg-status-danger-soft', added: 'bg-status-success-soft', fold: 'text-text-muted' };

type DifferenceListProps = {
  /** The changed fields: a label, the value on disk and the value the person wants. */
  differences: readonly ConflictDifference[];
  /** The words for the two sides and for a cut text. */
  texts: Pick<ConflictBannerTexts, 'disk' | 'pending' | 'cut'>;
};

/**
 * The fields a conflict touches, one under the other: the value on disk above the person's. A text of several lines is compared line by
 * line (a red line was on disk, a green one is the person's) up to the cap of `line-diff.ts`, and says where it is cut.
 */
export function DifferenceList({ differences, texts }: DifferenceListProps) {
  return (
    <dl data-testid="conflict-differences" className="grid gap-3 border-t border-border pt-3">
      {differences.map((difference) => {
        // Only a text of more than one line gets the line view; a one-line value reads better as two labelled values.
        const diff = difference.disk.includes('\n') || difference.pending.includes('\n') ? lineDiff(difference.disk, difference.pending) : undefined;
        return (
          <div key={difference.key} data-testid="conflict-difference" className="grid gap-1">
            <dt>
              <Text variant="label">{difference.label}</Text>
            </dt>
            {diff ? (
              <dd className="grid gap-1">
                {/* Says which side the red and the green lines are. */}
                <Text variant="meta">
                  − {texts.disk}&ensp;+ {texts.pending}
                </Text>
                <ul className="grid rounded-sm border border-border bg-canvas">
                  {diff.ops.map((op, index) => (
                    <li key={index} className={`flex gap-2 px-2 py-0.5 ${TONE[op.kind]}`}>
                      <Text variant="code" aria-hidden>
                        {MARK[op.kind]}
                      </Text>
                      <span className="min-w-0 whitespace-pre-wrap wrap-anywhere">
                        <Text variant="code">{op.text}</Text>
                      </span>
                    </li>
                  ))}
                </ul>
                {diff.cut && <Text variant="meta">{texts.cut}</Text>}
              </dd>
            ) : (
              <>
                <dd className="whitespace-pre-wrap wrap-anywhere">
                  <Text variant="description">{texts.disk}: </Text>
                  <Text variant="description" data-testid="difference-disk">
                    {difference.disk}
                  </Text>
                </dd>
                <dd className="whitespace-pre-wrap wrap-anywhere">
                  <Text variant="label">{texts.pending}: </Text>
                  <Text variant="body" data-testid="difference-pending">
                    {difference.pending}
                  </Text>
                </dd>
              </>
            )}
          </div>
        );
      })}
    </dl>
  );
}
