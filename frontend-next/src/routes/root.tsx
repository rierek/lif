import { Outlet, useRouter } from '@tanstack/react-router';
import { Suspense, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { AppShell } from '@/components/shell/app-shell';
import { BottomNavigation } from '@/components/shell/bottom-navigation';
import { DESTINATIONS } from '@/components/shell/destinations';
import { PageFooter } from '@/components/shell/page-footer';
import { Sidebar } from '@/components/shell/sidebar';
import { THEME } from '@/components/shell/theme';
import { TopNavigation } from '@/components/shell/top-navigation';
import { useApplyTheme } from '@/components/theme-control/theme-store';
import { LoadFailedNotice } from '@/components/ui/load-failed';
import { AppOverlaysContext, type AppOverlays, type FindingStep, type PaletteStep } from '@/lib/app-overlays';
import { useBreakpoint } from '@/lib/breakpoints';
import { loadCopy, useCopy, withCopy } from '@/lib/copy';
import { listenForItemMenu } from '@/lib/menu-at';
import { lazyPart } from '@/lib/lazy-part';
import { focusSearch } from '@/lib/focus-search';
import { PageNotices } from '@/routes/page-notices';
import { startWays, waysToWaves } from '@/lib/new-item';
import { dropNotice, useNotices } from '@/lib/notices';
import { useNavigationCollapsed } from '@/lib/use-navigation-collapsed';
import { dialogOpen, useShortcuts } from '@/lib/use-shortcuts';
import { holdSingleKeys } from '@/lib/single-keys';
import { undoButton } from '@/lib/undo-button';
import { endFocusMain } from '@/lib/use-return-focus';
import { readPage, type ViewSearch } from '@/lib/view-url';

// The help dialog (Base UI Dialog, about 24 kB gzip) loads on the first focus, hover or press of a Help button, or on `?`.
const loadHelp = () => import('@/components/shell/help-dialog');
const HelpDialog = lazyPart(() => loadHelp().then((m) => m.HelpDialog));
// The command palette, its search and the rest of the interaction map load on the first focus, hover, key or press, at the latest
// a moment after the page: it must open also when the server has gone meanwhile.
const loadPalette = () => import('@/routes/palette-flow');
const PaletteFlow = lazyPart(() => loadPalette().then((m) => m.default));
// Copy too: with its code there a server that is gone is reported as such.
const preloadPalette = () => void Promise.all([loadPalette(), loadCopy()]).catch(() => {});
/** Well after the first load, so that it neither counts into it nor slows it. */
const PRELOAD_AFTER_MS = 3000;

// The saved views load after the first paint, with their request.
const SavedViewSection = lazyPart(() => import('@/components/saved-views').then((m) => m.SavedViewSection));
const SavedViewMessage = lazyPart(() => import('@/components/saved-views').then((m) => m.SavedViewMessage));
const Toast = lazyPart(() => import('@/components/ui/toast').then((m) => m.Toast));
// The keys that need the items: with their code on the first press.
const itemKeys = () => import('@/lib/item-keys');

/** The keys of the shown view, for the help dialog. */
function shownView({ pathname, search }: { pathname: string; search: ViewSearch }) {
  if (pathname.endsWith('/start')) return 'start';
  if (pathname.endsWith('/archive')) return 'list';
  return pathname.endsWith('/items') ? readPage(search).view : undefined;
}

/**
 * The root route: the app shell for the width of the window, the current page in its main area. On a desktop and a tablet the
 * navigation is the Sidebar, expanded or collapsed (by width until the person chooses); a phone has the bottom bar once there
 * is more than one place to go to.
 */
export function Root() {
  useApplyTheme(THEME);
  const variant = useBreakpoint();
  const navigation = useNavigationCollapsed(variant);
  // Once opened (`false` then, not `undefined`), the dialog stays mounted: it animates out and gives the focus back.
  const [help, setHelp] = useState<boolean>();
  const router = useRouter();
  // `text`: what was typed on the search box; keys that arrive while the palette loads are added.
  const [palette, setPalette] = useState<{ open: boolean; text: string; from: Element | null; at?: { id?: string; step: PaletteStep; finding?: FindingStep } } | null>(null);
  const overlays = useMemo<AppOverlays>(
    () => ({
      openHelp: () => setHelp(true),
      preloadHelp: () => void loadHelp(),
      openStep: (step, from, id, finding) => {
        PaletteFlow.retry();
        setPalette({ open: true, text: '', from, at: { id, step, finding } });
      }
    }),
    []
  );
  const find = (text: string, from = document.activeElement) => {
    // After a load that failed, the next opening tries again.
    PaletteFlow.retry();
    // Opened again while the last one still has the focus on its way out: it acts from where that one did.
    setPalette((last) => (last?.open ? { ...last, text: last.text + text } : { open: true, text, from: last && from?.closest('[role="dialog"][data-closed]') ? last.from : from }));
  };
  const closePalette = () => setPalette((last) => last && { ...last, open: false });
  /** A key of an item: the palette opens at that step for what the focus is on; where it cannot act, at its first page. */
  const atStep = (step: PaletteStep) => () => {
    if (!clear()) return;
    PaletteFlow.retry();
    setPalette({ open: true, text: '', from: document.activeElement, at: { step } });
  };
  /** By a key: an open menu closes first, so that the palette acts from its button. */
  const openPalette = (tries = 30) => {
    const menu = document.activeElement?.closest('[role="menu"]');
    if (!menu) return find('');
    if (tries === 30) document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    if (tries > 0) requestAnimationFrame(() => openPalette(tries - 1));
  };
  useEffect(() => {
    const timer = setTimeout(() => (window.requestIdleCallback ?? setTimeout)(preloadPalette), PRELOAD_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);
  // Right click, Shift+F10 and the menu key open the menu of the row under them, also before anything else has loaded.
  useEffect(listenForItemMenu, []);
  // The count beside "Problems" is live from the first paint on; its feed stays out of the first load.
  useEffect(() => {
    let stop: (() => void) | undefined;
    let gone = false;
    void import('@/components/saved-views').then((m) => {
      if (!gone) stop = m.startIntegrityFeed();
    });
    return () => {
      gone = true;
      stop?.();
    };
  }, []);
  // Without its code there is no palette to open: it closes, and `LoadFailed` in its place says it.
  useEffect(() => PaletteFlow.onFail(closePalette), []);
  // An open palette has the keyboard also before the focus is in it (its code on the way, or the dialog just mounting): typed text
  // waits for its field, Escape closes it, and no key reaches the page behind it. A layout effect: it is gone with the commit that
  // closes the palette, so no key pressed after that is held back.
  useLayoutEffect(() => {
    if (!palette?.open) return;
    const keep = (event: KeyboardEvent) => {
      // The side sheet of an item is a dialog too; any other that has the focus now is the palette.
      if (document.activeElement?.closest('[role="dialog"]:not([data-swipe-direction])')) return;
      const { key } = event;
      if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing || (key.length > 1 && !/^(Escape|Backspace|Enter|Tab|Arrow.+)$/.test(key))) return;
      event.preventDefault();
      event.stopPropagation();
      if (key === 'Escape') return closePalette();
      setPalette((last) => last && { ...last, text: key === 'Backspace' ? last.text.slice(0, -1) : last.text + (key.length === 1 ? key : '') });
    };
    window.addEventListener('keydown', keep, true);
    return () => window.removeEventListener('keydown', keep, true);
  }, [palette?.open]);
  /** Neither the palette nor a question is in the way. */
  const free = () => !palette?.open && !dialogOpen();
  // `n`, `c` and `y` do nothing over the form of an item, an open popover or a menu.
  const clear = () => free() && !document.querySelector('form[data-save-key], [role="dialog"][data-side], [role="menu"]');
  const start = ({ key }: KeyboardEvent) => clear() && void startWays().then((m) => m.startByKey(router, key));
  /** `L` and `M`. The turn is taken at the press: the code and the view come later, and another key may have come first. */
  const showView = (view: 'list' | 'roadmap') => {
    if (!clear()) return;
    const turn = endFocusMain();
    void itemKeys().then((m) => m.showView(router, view, turn));
  };
  // Asked again when the code is there: a form may have opened meanwhile.
  const copyChord = () => clear() && withCopy((flow) => clear() && flow.startChord());
  useShortcuts({
    'app.help': () => free() && overlays.openHelp(),
    'go.start': () => clear() && void router.navigate({ to: '/start' }),
    'item.new': start,
    'item.create': start,
    'item.copy': copyChord,
    'go.waves': () => clear() && void waysToWaves().then((m) => m.showWavesByKey(router)),
    'app.list': () => showView('list'),
    'app.roadmap': () => showView('roadmap'),
    'app.search': () => clear() && !focusSearch() && find(''),
    'app.undo': () => clear() && undoButton()?.click(),
    'item.status': atStep('status'),
    'item.type': atStep('type'),
    'item.priority': atStep('priority'),
    'item.parent': atStep('parent'),
    'item.tags': atStep('tags'),
    // Until the form is there no single key acts: a step opened now would lie over it.
    'item.edit': () => {
      if (!clear()) return;
      let refused = false;
      holdSingleKeys(() => refused || document.querySelector('form[data-save-key]') !== null);
      void itemKeys().then(
        (m) => {
          if (clear() && !m.editByKey(router)) {
            refused = true;
            find('');
          }
        },
        () => (refused = true)
      );
    },
    // Pressed again it closes; `:` only opens. While another dialog asks something, nothing happens, in the browser neither.
    'app.palette': (event) => {
      if (palette?.open) {
        if (event.key !== ':') closePalette();
      } else if (!dialogOpen()) openPalette();
    }
  });
  // The answers to what the person has left behind (`lib/notices`): each a message of its own, on whatever page is open.
  const notices = useNotices();
  const copy = useCopy();
  return (
    <AppShell
      variant={variant}
      // The app settings stand in both navigations, and they open the help.
      navigation={
        <AppOverlaysContext value={overlays}>
          <Sidebar
            collapsed={navigation.collapsed}
            onToggle={navigation.toggle}
            views={
              <Suspense fallback={null}>
                <SavedViewSection collapsed={navigation.collapsed} />
              </Suspense>
            }
          />
        </AppOverlaysContext>
      }
      topNavigation={
        <AppOverlaysContext value={overlays}>
          <TopNavigation standalone={variant === 'phone'} onFind={find} onPreload={preloadPalette} />
        </AppOverlaysContext>
      }
      main={
        <AppOverlaysContext value={overlays}>
          <Outlet />
          <LoadFailedNotice />
          {/* Here, not beside the list: its ten seconds run on whatever page is open. */}
          <Suspense fallback={null}>
            <SavedViewMessage />
          </Suspense>
          {notices.map((notice) => (
            <Suspense key={notice.id} fallback={null}>
              <Toast message={notice.text} waits onDismiss={() => dropNotice(notice.id)} />
            </Suspense>
          ))}
        </AppOverlaysContext>
      }
      footer={<PageFooter />}
      bottomNavigation={DESTINATIONS.length > 1 && <BottomNavigation />}
      overlays={
        <Suspense fallback={null}>
          {help !== undefined && <HelpDialog open={help} onOpenChange={setHelp} trigger={false} view={shownView(router.state.location)} />}
          {palette && <PaletteFlow ask={palette} onClose={closePalette} onHelp={overlays.openHelp} />}
          {copy && <copy.CopyHost />}
          <PageNotices phone={variant === 'phone'} />
        </Suspense>
      }
    />
  );
}
