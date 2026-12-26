/** The Undo button a person sees: the one of the message, else the one of the bulk bar. */
export const undoButton = (): HTMLElement | null =>
  [...document.querySelectorAll<HTMLElement>('[data-undo], [data-bar="undo"]')]
    .sort((a, b) => Number(b.hasAttribute('data-undo')) - Number(a.hasAttribute('data-undo')))
    .find((button) => button.checkVisibility()) ?? null;
