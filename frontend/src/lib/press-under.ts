/**
 * A modal sheet lies over the header of a phone, and a press there would not reach it. A control marked `data-over-sheet` under the
 * point takes the press instead, so that it can be used on what the sheet shows.
 */
export function pressUnder(event: Event): boolean {
  const { clientX, clientY } = 'changedTouches' in event ? (event as TouchEvent).changedTouches[0]! : (event as MouseEvent);
  const under = [...document.querySelectorAll<HTMLElement>('[data-over-sheet]')].find((element) => {
    const box = element.getBoundingClientRect();
    return clientX >= box.left && clientX <= box.right && clientY >= box.top && clientY <= box.bottom;
  });
  under?.click();
  return under !== undefined;
}
