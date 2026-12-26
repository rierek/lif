import { beforeEach, describe, expect, it, vi } from 'vitest';
import { startLiveStore } from './live';
import { createLiveStore } from './live-store';

const { connection, subscribe } = vi.hoisted(() => ({ connection: { frame: vi.fn(), lost: vi.fn() }, subscribe: vi.fn() }));
vi.mock('./client', () => ({ connection, wsClient: { subscribe } }));

type Sink = { next: (result: { data: unknown }) => void; error: (error: unknown) => void; complete: () => void };
/** Opens a feed; answers its variables and the sink the server would write to. */
function open(onlyArchived: boolean) {
  subscribe.mockReturnValue(() => {});
  const stop = startLiveStore(createLiveStore(), onlyArchived);
  const [payload, sink] = subscribe.mock.calls.at(-1) as [{ variables: unknown }, Sink];
  return { variables: payload.variables, sink, stop };
}

beforeEach(() => vi.clearAllMocks());

describe('startLiveStore', () => {
  it('asks the main feed for no archived row and the archive feed for those alone', () => {
    expect(open(false).variables).toEqual({ onlyArchived: false });
    expect(open(true).variables).toEqual({ onlyArchived: true });
  });

  it('lets the archive feed say nothing about the connection of the app', () => {
    const { sink, stop } = open(true);
    sink.next({ data: { itemChanged: { type: 'INITIAL_SNAPSHOT', itemId: '', items: [] } } });
    sink.error(new Error('gone'));
    stop();
    expect(connection.frame).not.toHaveBeenCalled();
    expect(connection.lost).not.toHaveBeenCalled();
  });
});
