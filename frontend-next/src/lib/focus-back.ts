import { focusList } from '@/lib/use-return-focus';

/** The title of the drawer on top, the place for the focus where the button that asked is gone. */
export const drawerTitle = () => [...document.querySelectorAll<HTMLElement>('[data-swipe-direction] h2')].at(-1);

/** Once the screen shows what a command did: the focus goes to `opener`, else, with `drawer`, to the open drawer's title, else to the list. */
export const focusBack = (id: string, opener: HTMLElement | null, drawer: boolean) =>
  requestAnimationFrame(() => {
    const target = opener?.isConnected ? opener : drawer ? drawerTitle() : undefined;
    if (target) target.focus();
    else focusList(id);
  });
