import { ChevronLeft, X } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { ItemList } from '@/components/item/item-list';
import { TagList } from '@/components/item/tag-list';
import { TypeGlyph } from '@/components/item/type-glyph';
import { ItemContent } from '@/components/item-detail/item-content';
import type { ItemNav } from '@/components/item-detail/item-link';
import { ItemMeta } from '@/components/item-detail/item-meta';
import { Breadcrumb } from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import type { Row } from '@/lib/live-store';
import { cn } from '@/lib/utils';
import { items } from '@/testing/items';

// Stacked item drawers (plan, beans-xfn3): what happens when a person follows a relation from one item to the next. Every step is the real
// ItemContent under a draft head; only the stack (which steps show in full, which as a spine or a strip) is draft code. The relation rows
// are the rows of ItemContent: a click on one opens that item as the next step.

/** The sample: the fixture, with three blocking links added so the item `ROOT` has a parent, 2 children, 2 blockers and 1 blocked item. */
const LINKS = [
  ['demo-t007', 'demo-e003'],
  ['demo-t013', 'demo-e003'],
  ['demo-e003', 'demo-f005']
] as const;
export const SAMPLE: Row[] = items.map((row) => ({
  ...row,
  blockedByIds: [...row.blockedByIds, ...LINKS.filter(([, blocked]) => blocked === row.id).map(([blocker]) => blocker)],
  blockingIds: [...row.blockingIds, ...LINKS.filter(([blocker]) => blocker === row.id).map(([, blocked]) => blocked)]
}));
const byId = new Map(SAMPLE.map((row) => [row.id, row]));
const rowOf = (id: string) => byId.get(id)!;

/** The item with a parent, two children, two blockers, one blocked item and a long title. */
const ROOT = 'demo-e003';
/** The way a person came: each step a relation of the one before (child, child, blocker). The last step is the open one. */
const TRAIL = ['demo-e002', 'demo-f005', 'demo-t013', ROOT];

/** A long title as a short trail label. The trail holds the steps before the open one; the open one is the title below it. */
const clip = (title: string) => (title.length > 30 ? `${title.slice(0, 29)}…` : title);

interface Stack {
  /** The item IDs, the first step first; the last is the open one. */
  path: readonly string[];
  /** Counts every change; the open step takes the focus when it changes. */
  moves: number;
  /** A relation row of step `from` was clicked: everything right of `from` goes, then the item is the next step. An item already in the path cuts back to it. */
  open: (id: string, from: number) => void;
  /** Keeps steps 0 to `index`; `-1` closes the stack. */
  cut: (index: number) => void;
  /** A row of the list: the item is the only step. */
  reset: (id: string) => void;
}

/** The path of steps. `replace` is today's sheet: an open item takes the place of the one shown, nothing stays behind it. */
function useStack(start: readonly string[], replace = false): Stack {
  const [path, setPath] = useState(start);
  const [moves, setMoves] = useState(0);
  const set = (next: (path: readonly string[]) => readonly string[]) => {
    setPath(next);
    setMoves((n) => n + 1);
  };
  return {
    path,
    moves,
    open: (id, from) =>
      set((p) => {
        if (replace) return [id];
        const kept = p.slice(0, from + 1);
        const at = kept.indexOf(id);
        return at >= 0 ? kept.slice(0, at + 1) : [...kept, id];
      }),
    cut: (index) => set((p) => p.slice(0, index + 1)),
    reset: (id) => set(() => [id])
  };
}

/** The frame of a stage: Escape closes the open step, from wherever the focus is inside. */
function Stage({ stack, className, children }: { stack: Stack; className: string; children: ReactNode }) {
  const escape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || stack.path.length === 0) return;
    event.preventDefault();
    stack.cut(stack.path.length - 2);
  };
  return (
    <div className="max-w-full overflow-x-auto">
      <div onKeyDown={escape} className={cn('relative flex overflow-hidden border border-border bg-canvas', className)}>
        {children}
      </div>
    </div>
  );
}

/** The items page list, behind the drawers: a row opens its item as the only step. */
function ListColumn({ stack, className }: { stack: Stack; className?: string }) {
  return (
    <section aria-label="Items" className={cn('min-w-0 flex-1 overflow-y-auto p-2', className)}>
      <ItemList label="Items" entries={SAMPLE.slice(0, 12).map((row) => ({ row }))} onOpen={stack.reset} />
    </section>
  );
}

// The heading takes the focus by script; it shows the ring only for keyboard focus (as the side sheet does).
const HEADING = 'not-focus-visible:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring';

interface StepProps {
  id: string;
  /** The place in the path. */
  index: number;
  stack: Stack;
  /** The open step: it takes the focus after a move. */
  top: boolean;
  /** The way back in the head: a chevron beside the type, a chevron with the title of the step before, or none (spines or a trail show it). */
  back: 'icon' | 'text' | 'none';
  /** Sizing and position of the frame. */
  className: string;
  /** The content keeps a readable width in the middle (the expanded view). */
  readable?: boolean;
  /** Above the head: the trail of the path. */
  trail?: ReactNode;
}

/** One step: the head (way back, type, priority, ID, Close, title, tags) over the real content of the item. */
function Step({ id, index, stack, top, back, className, readable = false, trail }: StepProps) {
  const row = rowOf(id);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (top && stack.moves > 0) heading.current?.focus();
  }, [top, stack.moves]);
  const nav: ItemNav = { href: (to) => `#${to}`, open: (to) => stack.open(to, index), scope: () => {} };
  const before = index > 0 ? rowOf(stack.path[index - 1]).title : null;
  const inner = readable ? 'mx-auto w-full max-w-304' : undefined;
  const backButton =
    back === 'none' ? null : back === 'icon' ? (
      index > 0 && <Button appearance="ghost" size="small" icon={ChevronLeft} label={`Back to ${before}`} onClick={() => stack.cut(index - 1)} />
    ) : (
      <Button appearance="ghost" icon={ChevronLeft} label={before === null ? 'Back to the list' : `Back to ${before}`} className="min-w-0 flex-1 justify-start" onClick={() => stack.cut(index - 1)}>
        <span className="truncate">{before ?? 'Items'}</span>
      </Button>
    );
  return (
    <section
      aria-label={row.title}
      data-testid="step"
      onPointerDownCapture={top ? undefined : () => stack.cut(index)}
      className={cn('flex min-h-0 flex-col border-l border-border bg-drawer', className)}
    >
      <div className="border-b border-border px-4 py-3">
        <div className={inner}>
          {trail}
          <div className="flex items-start gap-1">
            {backButton}
            {back !== 'text' && (
              <div className="min-w-0 flex-1">
                <ItemMeta id={id} row={row} />
              </div>
            )}
            <Button appearance="ghost" size="small" icon={X} label="Close" onClick={() => stack.cut(-1)} />
          </div>
          {back === 'text' && <ItemMeta id={id} row={row} />}
          <div className="mt-1 wrap-break-word">
            <Text variant="heading" render={<h2 ref={heading} tabIndex={-1} className={HEADING} />}>
              {row.title}
            </Text>
          </div>
          {row.tags.length > 0 && (
            <div className="mt-1">
              <TagList tags={row.tags} />
            </div>
          )}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-4">
        <div className={inner}>
          <ItemContent key={id} id={id} nav={nav} />
        </div>
      </div>
    </section>
  );
}

/** An older step as a narrow strip at the left: the type glyph and the title written downward. A click goes back to that step. */
function Spine({ id, index, stack }: { id: string; index: number; stack: Stack }) {
  const row = rowOf(id);
  return (
    <Button
      data-testid="spine"
      appearance="ghost"
      label={`Go to ${row.title}`}
      onClick={() => stack.cut(index)}
      className="h-full w-11.5 shrink-0 flex-col justify-start gap-2 rounded-none border-l border-border bg-shell px-0 py-3"
    >
      <TypeGlyph type={row.type} />
      <span className="min-h-0 flex-1 truncate [writing-mode:vertical-rl]">{row.title}</span>
    </Button>
  );
}

/** An older step as a line above the open sheet (the phone's bottom sheet stack). */
function Strip({ id, index, stack }: { id: string; index: number; stack: Stack }) {
  const row = rowOf(id);
  return (
    <Button
      data-testid="strip"
      appearance="ghost"
      label={`Go to ${row.title}`}
      onClick={() => stack.cut(index)}
      className="w-full shrink-0 justify-start gap-2 rounded-none border-t border-border bg-shell px-4"
    >
      <TypeGlyph type={row.type} />
      <span className="truncate">{row.title}</span>
    </Button>
  );
}

export type SideMode = 'today' | 'D1' | 'D2';

/** Beside the list on a desk: today's single sheet, one full step with spines for the older ones (D1), or two full steps (D2). */
export function SideStage({ mode }: { mode: SideMode }) {
  const stack = useStack(mode === 'today' ? [ROOT] : TRAIL, mode === 'today');
  const full = mode === 'D2' ? 2 : 1;
  const firstFull = Math.max(0, stack.path.length - full);
  return (
    <Stage stack={stack} className="h-160 w-352">
      <ListColumn stack={stack} />
      {stack.path.map((id, index) =>
        index < firstFull ? (
          <Spine key={id} id={id} index={index} stack={stack} />
        ) : (
          <Step key={id} id={id} index={index} stack={stack} top={index === stack.path.length - 1} back={mode === 'today' ? 'none' : 'icon'} className="w-112 shrink-0" />
        )
      )}
    </Stage>
  );
}

export type ExpandedMode = 'today' | 'F1' | 'F2';

/** The expanded view: the open step takes the whole width. Today shows no way back; F1 a path above the content; F2 spines at the left. */
export function ExpandedStage({ mode }: { mode: ExpandedMode }) {
  const stack = useStack(mode === 'today' ? [ROOT] : TRAIL, mode === 'today');
  const last = stack.path.length - 1;
  const trail = (
    <div className="mb-2">
      <Breadcrumb
        label="Path"
        items={stack.path.slice(0, -1).map((id, index) => ({ id, label: clip(rowOf(id).title), onSelect: () => stack.cut(index) }))}
      />
    </div>
  );
  return (
    <Stage stack={stack} className="h-160 w-352">
      {mode === 'F2' && stack.path.slice(0, -1).map((id, index) => <Spine key={id} id={id} index={index} stack={stack} />)}
      {last >= 0 && <Step key={stack.path[last]} id={stack.path[last]} index={last} stack={stack} top back="none" readable className="min-w-0 flex-1" trail={mode === 'F1' && last > 0 ? trail : undefined} />}
    </Stage>
  );
}

export type PhoneMode = 'today' | 'P1' | 'P2';

/** On a phone (390 px): today's edge sheet, a full-screen step with a back button (P1), or a bottom sheet with strips of the older steps (P2). */
export function PhoneStage({ mode }: { mode: PhoneMode }) {
  const stack = useStack(mode === 'today' ? [ROOT] : TRAIL, mode === 'today');
  const last = stack.path.length - 1;
  const top = last >= 0 ? stack.path[last] : null;
  return (
    <Stage stack={stack} className="h-211 w-97.5 flex-col">
      <ListColumn stack={stack} />
      {top !== null && (
        <>
          <div aria-hidden className="absolute inset-0 bg-scrim" />
          {mode === 'today' && <Step id={top} index={last} stack={stack} top back="none" className="absolute inset-y-0 right-0 w-80" />}
          {mode === 'P1' && <Step id={top} index={last} stack={stack} top back="text" className="absolute inset-0 border-l-0" />}
          {mode === 'P2' && (
            <div className="absolute inset-x-0 top-12 bottom-0 flex flex-col border-t border-border bg-shell">
              {stack.path.slice(0, -1).map((id, index) => (
                <Strip key={id} id={id} index={index} stack={stack} />
              ))}
              <Step id={top} index={last} stack={stack} top back="none" className="flex-1 border-t border-l-0 border-border" />
            </div>
          )}
        </>
      )}
    </Stage>
  );
}
