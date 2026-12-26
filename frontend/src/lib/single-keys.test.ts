import { afterEach, describe, expect, it, vi } from 'vitest';
import { arrowKey, holdSingleKeys, setSingleKeys, singleKeyOff } from './single-keys';
import { undoButton } from './undo-button';

const press = (key: string, more: Partial<Parameters<typeof arrowKey>[0]> = {}) => ({ key, code: `Key${key.toUpperCase()}`, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...more });

afterEach(() => {
  setSingleKeys(true);
  vi.unstubAllGlobals();
});

describe('the twins of the arrows', () => {
  it('move as the arrows, h does not', () => {
    expect(['i', 'k', 'j', 'l', 'h'].map((key) => arrowKey(press(key)))).toEqual(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'h']);
  });

  it('keep their key with a modifier down', () => {
    for (const held of ['ctrlKey', 'metaKey', 'altKey', 'shiftKey'] as const) expect(arrowKey(press('k', { [held]: true }))).toBe('k');
  });

  it('move by the place of the key on a layout without Latin letters', () => {
    // The Cyrillic sign on the key `K`.
    expect(arrowKey(press('л', { code: 'KeyK' }))).toBe('ArrowDown');
  });

  it('keep their key with the switch off; the arrows stay', () => {
    setSingleKeys(false);
    expect([arrowKey(press('k')), arrowKey(press('ArrowDown'))]).toEqual(['k', 'ArrowDown']);
  });
});

describe('a single key', () => {
  it('is left alone with the switch off; Mod, named keys and Space are not single keys', () => {
    expect(singleKeyOff(press('s'))).toBe(false);
    setSingleKeys(false);
    expect([press('s'), press('/'), press('1'), press('[', { ctrlKey: true, altKey: true })].map(singleKeyOff)).toEqual([true, true, true, true]);
    expect([press('k', { ctrlKey: true }), press('k', { metaKey: true }), press('Enter'), press(' ')].map(singleKeyOff)).toEqual([false, false, false, false]);
  });

  it('is held while a form is on its way, and free once it is there', () => {
    const frames: (() => void)[] = [];
    vi.stubGlobal('requestAnimationFrame', (run: () => void) => frames.push(run));
    let there = false;
    holdSingleKeys(() => there);
    expect(singleKeyOff(press('s'))).toBe(true);
    expect(arrowKey(press('k'))).toBe('k');
    frames.shift()!();
    expect(singleKeyOff(press('s'))).toBe(true);
    there = true;
    frames.shift()!();
    expect(singleKeyOff(press('s'))).toBe(false);
  });
});

describe('the Undo that u presses', () => {
  const button = (name: string, message: boolean, visible = true) => ({ name, hasAttribute: () => message, checkVisibility: () => visible });
  const page = (...buttons: ReturnType<typeof button>[]) => vi.stubGlobal('document', { querySelectorAll: () => buttons });

  it('is the one of the message before the one of the bulk bar, and only a visible one', () => {
    page(button('bar', false), button('message', true));
    expect(undoButton()).toMatchObject({ name: 'message' });
    page(button('bar', false), button('message', true, false));
    expect(undoButton()).toMatchObject({ name: 'bar' });
    page();
    expect(undoButton()).toBeNull();
  });
});
