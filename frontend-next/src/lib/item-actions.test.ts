import { describe, expect, it, vi } from 'vitest';
import { itemActions } from './item-actions';

describe('itemActions', () => {
  it('offers Scope and Delete, Delete last, only for the verbs the host has', () => {
    const verbs = { scope: vi.fn(), remove: vi.fn() };
    expect(itemActions('a', verbs).map((a) => a.id)).toEqual(['scope', 'delete']);
    expect(itemActions('a', { remove: verbs.remove }).map((a) => a.id)).toEqual(['delete']);
    expect(itemActions('a', {})).toEqual([]);
  });

  it('hands the menu button to the host when Delete runs', () => {
    const remove = vi.fn();
    const button = {} as HTMLElement;
    itemActions('a', { remove }).at(-1)!.run(button);
    expect(remove).toHaveBeenCalledWith('a', button);
  });

  it.each([
    ['stale', 'The list may be out of date. Changes are paused.'],
    ['read-only', 'The server refuses changes.']
  ] as const)('turns Delete off with the reason while the connection is %s', (connection, reason) => {
    const delete_ = itemActions('a', { remove: vi.fn(), connection }).at(-1)!;
    expect(delete_.disabled).toBe(reason);
  });

  it('keeps Delete on while the connection is live, and Scope on whatever the connection is', () => {
    expect(itemActions('a', { remove: vi.fn(), connection: 'live' }).at(-1)!.disabled).toBeUndefined();
    expect(itemActions('a', { scope: vi.fn(), connection: 'stale' })[0]!.disabled).toBeUndefined();
  });
});
