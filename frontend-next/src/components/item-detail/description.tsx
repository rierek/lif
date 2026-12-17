import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { GatedMarkdown } from './gated-markdown';

const DescriptionModal = lazy(() => import('./description-modal'));

/**
 * The description. In a narrow container it shows a preview of about 12 lines that fades out, and "Read full description" opens it in a
 * modal; a short one shows whole with no button. From the `@3xl` container width on, it shows whole and the preview and button are gone.
 */
export function Description({ title, source }: { title: string; source: string }) {
  const [loaded, setLoaded] = useState<ReadonlySet<string>>(() => new Set());
  const load = useCallback((key: string) => setLoaded((prev) => new Set(prev).add(key)), []);
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [cut, setCut] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const [outer, content] = [box.current, inner.current];
    if (!outer || !content) return;
    const measure = () => setCut(outer.scrollHeight > outer.clientHeight + 1);
    const watch = new ResizeObserver(measure);
    watch.observe(outer);
    watch.observe(content);
    measure();
    return () => watch.disconnect();
  }, []);

  return (
    <div className="grid grid-cols-1 gap-2">
      <div ref={box} className="relative max-h-72 overflow-hidden @3xl:max-h-none @3xl:overflow-visible">
        <div ref={inner}>
          <GatedMarkdown source={source} loaded={loaded} onLoad={load} />
        </div>
        {cut && <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-drawer to-transparent @3xl:hidden" />}
      </div>
      {cut && (
        <button
          ref={button}
          type="button"
          onClick={() => setOpen(true)}
          className="justify-self-start rounded-sm border border-border-strong px-2 py-1 text-xs @3xl:hidden"
        >
          Read full description
        </button>
      )}
      {open && (
        <Suspense fallback={null}>
          <DescriptionModal title={title} source={source} loaded={loaded} onLoad={load} onClose={() => setOpen(false)} returnTo={button} />
        </Suspense>
      )}
    </div>
  );
}
