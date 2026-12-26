import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { awaitMenuParts, placeMenuParts, setMenuParts } from '@/lib/menu-at';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** Whether `wait` has ended, after everything that is due by now ran. */
const ended = async (wait: Promise<unknown>, after = 0) => {
  let done = false;
  void wait.then(() => (done = true));
  await vi.advanceTimersByTimeAsync(after);
  return done;
};

describe('what a menu waits for', () => {
  it('goes on to wait for the other parts when one fails', async () => {
    let arrive = () => {};
    setMenuParts(() => [Promise.reject(new Error('no code')), new Promise<void>((resolve) => (arrive = resolve))]);
    const wait = placeMenuParts();
    expect(await ended(wait)).toBe(false);
    arrive();
    expect((await wait).map((end) => end.status)).toEqual(['rejected', 'fulfilled']);
  });

  it('is no longer than half a second, however long a part hangs', async () => {
    const wait = awaitMenuParts([new Promise(() => {})]);
    expect(await ended(wait, 499)).toBe(false);
    expect(await ended(wait, 1)).toBe(true);
  });
});
