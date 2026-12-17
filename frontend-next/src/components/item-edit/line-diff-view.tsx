import type { ConflictBannerTexts, ConflictDifference } from './conflict-banner';
import { lineDiff, type LineOp } from './line-diff';

const MARK: Record<LineOp['kind'], string> = { same: ' ', removed: '-', added: '+' };
const TONE: Record<LineOp['kind'], string> = {
  same: 'text-text-muted',
  removed: 'bg-status-danger-soft text-status-danger',
  added: 'bg-status-warning-soft text-text'
};
// Only text of more than a line gets the line view; a one-line value reads better as two labelled values.
const multiline = (d: ConflictDifference) => d.disk.includes('\n') || d.pending.includes('\n');

/** The changed fields of a conflict: the value on disk and the pending one, a text of several lines compared line by line. */
export default function Differences({ differences, texts }: { differences: readonly ConflictDifference[]; texts: Pick<ConflictBannerTexts, 'disk' | 'pending' | 'cut'> }) {
  return (
    <dl data-testid="conflict-differences" className="grid gap-2 text-xs">
      {differences.map((d) => {
        const diff = multiline(d) ? lineDiff(d.disk, d.pending) : undefined;
        return (
          <div key={d.key} data-testid="conflict-difference" className="grid gap-0.5">
            <dt className="font-medium">{d.label}</dt>
            {diff ? (
              <dd>
                <pre className="overflow-x-auto font-mono whitespace-pre-wrap">
                  {diff.ops.map((op, i) => (
                    <span key={i} className={`block ${TONE[op.kind]}`}>
                      {MARK[op.kind]} {op.text}
                    </span>
                  ))}
                </pre>
                {diff.cut && <p className="text-text-muted">{texts.cut}</p>}
              </dd>
            ) : (
              <>
                <dd className="wrap-anywhere">
                  <span className="text-text-muted">{texts.disk}: </span>
                  <span data-testid="difference-disk">{d.disk}</span>
                </dd>
                <dd className="wrap-anywhere">
                  <span className="text-text-muted">{texts.pending}: </span>
                  <span data-testid="difference-pending">{d.pending}</span>
                </dd>
              </>
            )}
          </div>
        );
      })}
    </dl>
  );
}
