import { Fragment } from 'react';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

export type DependencyBarState =
  /** A person draws from `from`; `over` is the card they point at: what drawing there would do. */
  | { kind: 'drawing'; from: string; over?: { title: string; verdict: 'draw' | 'loop' | 'exists' } }
  /** An arrow is selected. `lifted`: it says what items inside the two do; `off`: why nothing can be written. */
  | { kind: 'selected'; from: string; to: string; lifted: boolean; off?: string }
  /** A change is on its way. */
  | { kind: 'saving' };

interface DependencyBarProps {
  /** What the bar speaks of, with the titles of the items. */
  state: DependencyBarState;
  /** "Draw": the dependency to the card pointed at. */
  onDraw: () => void;
  /** "Remove": the selected arrow. */
  onRemove: () => void;
  /** "Cancel": stop drawing. */
  onCancel: () => void;
  /** "Close": leave the arrow. */
  onClose: () => void;
}

/** A sentence in parts; `{ title }` is a title, quoted and cut with an ellipsis on its own. */
function sentence(state: DependencyBarState): (string | { title: string })[] {
  if (state.kind === 'saving') return ['Saving…'];
  const from = { title: state.from };
  if (state.kind === 'selected') {
    const to = { title: state.to };
    return state.lifted ? ['Items inside ', from, ' block items inside ', to, '. Open one of them to change it.'] : [from, ' blocks ', to, '.'];
  }
  if (!state.over) return [from, ' blocks … Choose the item that waits.'];
  const over = { title: state.over.title };
  if (state.over.verdict === 'loop') return [over, ' waiting for ', from, ' would make a loop.'];
  return [over, state.over.verdict === 'exists' ? ' already waits for ' : ' waits for ', from, '.'];
}

/**
 * What a person reads while they draw or remove a dependency: one sentence with both titles and the buttons for it, the buttons
 * right behind the sentence. A narrow bar takes more lines and puts the buttons below; each title is cut on its own. It stands in the
 * Waves line, so no card is covered. Its host announces it (`role="status"`).
 */
export function DependencyBar({ state, onDraw, onRemove, onCancel, onClose }: DependencyBarProps) {
  const parts = sentence(state);
  const full = parts.map((part) => (typeof part === 'string' ? part : `“${part.title}”`)).join('');
  return (
    <div data-dependency-bar data-testid="dependency-bar" className="@container min-w-0 flex-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {/* `flex`: the text sets its own line height, so the cut titles stand on its baseline. It must still shrink to the bar. */}
        <div className="flex max-w-full min-w-0 *:min-w-0">
          <Text variant="body" title={full}>
            {parts.map((part, at) =>
              typeof part === 'string' ? (
                <Fragment key={at}>{part}</Fragment>
              ) : (
                // Narrow, the first title leaves room for the verb beside it.
                <span
                  key={at}
                  className={cn('inline-block max-w-80 truncate align-bottom', parts.findIndex((other) => typeof other !== 'string') === at ? '@max-[30rem]:max-w-[calc(100%-5rem)]' : '@max-[30rem]:max-w-[calc(100%-0.5rem)]')}
                >
                  “{part.title}”
                </span>
              )
            )}
          </Text>
        </div>
        {state.kind !== 'saving' && (
          <div className="flex shrink-0 gap-2">
            {state.kind === 'drawing' && (
              <>
                {state.over && state.over.verdict !== 'exists' && (
                  <Button appearance="outline" data-bar-primary onClick={onDraw}>
                    Draw
                  </Button>
                )}
                <Button onClick={onCancel}>Cancel</Button>
              </>
            )}
            {state.kind === 'selected' && (
              <>
                {!state.lifted && (
                  <Button appearance="outline" data-bar-primary disabled={!!state.off} title={state.off} onClick={onRemove}>
                    Remove
                  </Button>
                )}
                <Button data-bar-primary={state.lifted || undefined} onClick={onClose}>
                  Close
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
