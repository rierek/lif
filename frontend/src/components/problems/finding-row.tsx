import { CircleAlert, TriangleAlert } from 'lucide-react';
import type { ItemNav } from '@/components/item-detail/item-link';
import { ItemLink } from '@/components/item-detail/item-link';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { plain, type Link, type Part, type Problem, type Way } from '@/lib/problems';
import { cn } from '@/lib/utils';

/** What a press on the button of a row asks for. A copy way is no fix: the button copies by itself. */
export type Fix = Exclude<Way, { kind: 'copy' } | { kind: 'loop' }>;

const LABEL = { unlink: 'Remove link', tag: 'Remove tag', unparent: 'Remove parent', edit: 'Edit' } as const;
const STEP_LABEL = { status: 'Set status…', type: 'Set type…', priority: 'Set priority…', parent: 'Move to parent…' } as const;

type FindingRowProps = {
  /** The finding with its sentence and way out. */
  problem: Problem;
  /** Where a linked title opens. */
  nav: Pick<ItemNav, 'href' | 'open'>;
  /** Why the button takes no press now. */
  off?: string;
  /** For a loop: why this link of it cannot be removed now. */
  offLink?: (link: Link) => string | undefined;
  /** For a loop: why this item cannot be moved now. */
  offMove?: (id: string) => string | undefined;
  /** Its write is on the way. */
  saving?: boolean;
  /** The row recedes: nothing can be written. */
  dim?: boolean;
  /** The button was pressed ("Copy" needs no one). */
  onFix: (fix: Fix) => void;
};

/** One finding: its glyph, one sentence and at most one way out. The button stands at the end; in a narrow list under the sentence. */
export function FindingRow({ problem, nav, off, offLink, offMove, saving = false, dim = false, onFix }: FindingRowProps) {
  const { sentence, detail, way, finding } = problem;
  const button = () => {
    if (!way) return null;
    if (way.kind === 'copy') return <CopyButton text={way.text} what={way.what} label={way.what === 'path' ? 'Copy path' : 'Copy text'} about={plain(sentence)} />;
    if (way.kind === 'loop') {
      // A loop of parents alone has no link to remove: its entries move an item.
      const press = way.links.length ? 'Remove a link' : 'Change a parent';
      const names = new Map(finding.items.map((item) => [item.id, item.title]));
      const of = (id: string) => `“${names.get(id) ?? id}”`;
      return (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button appearance="outline" disabled={!!off || saving} title={off} aria-label={`${press}: ${plain(sentence)}`}>
                {saving ? 'Removing…' : press}
              </Button>
            }
          />
          <DropdownMenuContent>
            {way.links.map((link) => (
              <DropdownMenuItem key={`${link.blocker} ${link.waiting}`} disabled={offLink?.(link) || undefined} onClick={() => onFix({ kind: 'unlink', link })}>
                {`${of(link.waiting)} no longer waits for ${of(link.blocker)}`}
              </DropdownMenuItem>
            ))}
            {way.moves.map((id) => (
              <DropdownMenuItem key={id} disabled={offMove?.(id) || undefined} onClick={() => onFix({ kind: 'step', step: 'parent', id })}>
                {`Move ${of(id)} to another parent…`}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      );
    }
    // A step opens the palette, which says itself that it writes.
    const label = way.kind === 'step' ? STEP_LABEL[way.step] : saving && way.kind !== 'edit' ? 'Removing…' : LABEL[way.kind];
    return (
      <Button appearance="outline" disabled={!!off || saving} title={off} aria-label={`${label}: ${plain(sentence)}`} onClick={() => onFix(way)}>
        {label}
      </Button>
    );
  };
  // An ID can be any text a file holds: it breaks rather than widen the page.
  const idText = (text: string, key: string | number) => (
    <span key={key} className="*:whitespace-normal">
      <Text variant="id">{text}</Text>
    </span>
  );
  const part = (piece: Part, index: number) => {
    if (typeof piece === 'string') return piece;
    if (piece.title === undefined) return idText(piece.id, index);
    return (
      <ItemLink key={index} nav={nav} id={piece.id} inline>
        {piece.title}
      </ItemLink>
    );
  };
  // The ID of each titled item follows the closing quote of its title.
  const pieces = sentence.flatMap((piece, index) => {
    const before = sentence[index - 1];
    const shown = [part(piece, index)];
    if (piece === '”' && before !== undefined && typeof before !== 'string') shown.push(' ', idText(before.id, `id${index}`));
    return shown;
  });
  return (
    <div data-problem={problem.key} className="flex flex-col items-start gap-2 py-1 @[40rem]:flex-row @[40rem]:items-center">
      <div className="flex min-w-0 flex-1 gap-2">
        <span className={cn('flex h-5 shrink-0 items-center', finding.warning ? 'text-status-warning' : 'text-status-danger')}>
          <Icon glyph={finding.warning ? TriangleAlert : CircleAlert} size="small" label={finding.warning ? 'Warning' : 'Error'} />
        </span>
        <div className="min-w-0 wrap-anywhere">
          <Text variant="body" tone={dim ? 'dim' : undefined} render={<p />}>
            {pieces}
          </Text>
          {detail && (
            <Text variant="meta" render={<p />}>
              {detail}
            </Text>
          )}
          {/* Said where a person reads it: a touch screen shows no tooltip. Writes off as a whole is said once above the rows. */}
          {off && !dim && !saving && <Text variant="meta">{off}</Text>}
        </div>
      </div>
      {way && <div className="shrink-0 pl-6 @[40rem]:pl-0">{button()}</div>}
    </div>
  );
}
