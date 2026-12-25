import { useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { Button } from './button';

type DisclosureProps = {
  /** The content; in the `lines` form it is text that keeps its line breaks. */
  children: ReactNode;
  /**
   * `lines` (default): two lines, the button shows the rest in place (Show more, Show less). `preview`: about twelve lines that fade
   * out, the button calls `onOpen` (the whole in a dialog); from a wide container (`@columns`) the whole shows and the button is gone.
   */
  form?: 'lines' | 'preview';
  /** `preview`: opens the whole elsewhere. */
  onOpen?: () => void;
  /** `preview`: the name of the button. */
  openLabel?: string;
  /** `preview`: the button, where the focus returns when the dialog closes. */
  openRef?: Ref<HTMLButtonElement>;
};

/** Content cut to a preview, with a button for the rest; the button shows only when something is cut. */
export function Disclosure({ children, form = 'lines', onOpen, openLabel = 'Show all', openRef }: DisclosureProps) {
  const box = useRef<HTMLDivElement & HTMLSpanElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [cut, setCut] = useState(false);
  const [more, setMore] = useState(false);

  // Measured while the content is cut: it follows a resize of the box and a change of the content (an image that loads).
  useLayoutEffect(() => {
    const outer = box.current;
    if (!outer || more) return;
    // The preview measures the layout height of its content: the hit area a small button adds below itself is no content.
    const measure = () => setCut((inner.current?.offsetHeight ?? outer.scrollHeight) > outer.clientHeight + 1);
    const watch = new ResizeObserver(measure);
    watch.observe(outer);
    if (inner.current) watch.observe(inner.current);
    measure();
    return () => watch.disconnect();
  }, [more]);

  if (form === 'lines') {
    return (
      <>
        <span ref={box} className={more ? 'block whitespace-pre-wrap wrap-anywhere' : 'line-clamp-2 whitespace-pre-wrap wrap-anywhere'}>
          {children}
        </span>
        {(cut || more) && (
          <Button appearance="link" size="small" aria-expanded={more} onClick={() => setMore(!more)}>
            {more ? 'Show less' : 'Show more'}
          </Button>
        )}
      </>
    );
  }
  return (
    <div className="grid grid-cols-1 gap-2">
      <div ref={box} className="relative max-h-72 overflow-hidden @columns:max-h-none @columns:overflow-visible">
        <div ref={inner}>{children}</div>
        {cut && <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-drawer to-transparent @columns:hidden" />}
      </div>
      {cut && (
        <div className="justify-self-start @columns:hidden">
          <Button ref={openRef} appearance="outline" size="small" onClick={onOpen}>
            {openLabel}
          </Button>
        </div>
      )}
    </div>
  );
}
