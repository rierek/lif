import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CONNECT_MAX_MS,
  CONNECT_MS,
  PROBE_MS,
  SILENCE_MS,
  StaleError,
  WAKE_MS,
  createConnection,
  keepSubscribed,
  type Sink,
  type Socket
} from './connection';

type Event = Parameters<Socket['on']>[0];

function fakes() {
  const listeners = new Map<Event, Set<() => void>>();
  const socket = {
    on: vi.fn((event: Event, fn: () => void) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(fn);
      return () => listeners.get(event)!.delete(fn);
    }),
    terminate: vi.fn(),
    ping: vi.fn()
  };
  const page = Object.assign(new EventTarget(), { hidden: false });
  const emit = (event: Event) => listeners.get(event)?.forEach((fn) => fn());
  const setHidden = (hidden: boolean) => {
    page.hidden = hidden;
    page.dispatchEvent(new Event('visibilitychange'));
  };
  const connection = createConnection(socket, page);
  return { socket, emit, setHidden, connection };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('state', () => {
  it('is stale until the first INITIAL_SNAPSHOT, then live', () => {
    const { connection } = fakes();
    expect(connection.getState()).toBe('stale');
    connection.frame(false);
    expect(connection.getState()).toBe('stale');
    connection.frame(true);
    expect(connection.getState()).toBe('live');
  });

  it.each(['closed', 'error'] as const)('goes stale on %s and stays stale until the next snapshot', (event) => {
    const { connection, emit } = fakes();
    connection.frame(true);
    emit(event);
    expect(connection.getState()).toBe('stale');
    connection.frame(false); // a delta alone does not close the gap
    expect(connection.getState()).toBe('stale');
    connection.frame(true);
    expect(connection.getState()).toBe('live');
  });

  it('notifies listeners once per change', () => {
    const { connection } = fakes();
    const seen = vi.fn();
    connection.subscribe(seen);
    connection.frame(true);
    connection.frame(true);
    expect(seen).toHaveBeenCalledTimes(1);
  });
});

describe('writes', () => {
  it('shows read-only after a refused write and live again after an accepted one', () => {
    const { connection } = fakes();
    connection.frame(true);
    for (const status of [401, 403]) {
      connection.wrote(status);
      expect(connection.getState()).toBe('read-only');
      connection.wrote(200);
      expect(connection.getState()).toBe('live');
    }
    connection.wrote(500); // a server error is not a refusal
    expect(connection.getState()).toBe('live');
  });

  it('shows stale, not read-only, while the rows may be old', () => {
    const { connection, emit } = fakes();
    connection.frame(true);
    connection.wrote(403);
    emit('closed');
    expect(connection.getState()).toBe('stale');
    connection.frame(true);
    expect(connection.getState()).toBe('read-only');
  });

  it('refuses to send a mutation only while stale', () => {
    const { connection, emit } = fakes();
    expect(() => connection.assertWritable()).toThrow(StaleError);
    connection.frame(true);
    expect(() => connection.assertWritable()).not.toThrow();
    connection.wrote(403);
    expect(() => connection.assertWritable()).not.toThrow(); // the server judges and refuses
    emit('closed');
    expect(() => connection.assertWritable()).toThrow(StaleError);
  });
});

describe('silence', () => {
  it('closes a socket that sends nothing for 25 s, and shows stale', () => {
    const { connection, socket, emit } = fakes();
    emit('connected');
    connection.frame(true);
    vi.advanceTimersByTime(SILENCE_MS - 1);
    expect(socket.terminate).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(socket.terminate).toHaveBeenCalledTimes(1);
    expect(connection.getState()).toBe('stale');
  });

  it('counts a ping or a frame as sign of life', () => {
    const { connection, socket, emit } = fakes();
    emit('connected');
    connection.frame(true);
    vi.advanceTimersByTime(SILENCE_MS - 5_000);
    emit('message');
    vi.advanceTimersByTime(SILENCE_MS - 5_000);
    expect(socket.terminate).not.toHaveBeenCalled();
    expect(connection.getState()).toBe('live');
  });

  it('does not watch a closed socket', () => {
    const { socket, emit } = fakes();
    emit('connected');
    emit('closed');
    vi.advanceTimersByTime(SILENCE_MS * 2);
    expect(socket.terminate).not.toHaveBeenCalled();
  });
});

describe('connecting', () => {
  it('closes a socket that is not acknowledged within 5 s', () => {
    const { connection, socket, emit } = fakes();
    emit('connecting');
    vi.advanceTimersByTime(CONNECT_MS - 1);
    expect(socket.terminate).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(socket.terminate).toHaveBeenCalledTimes(1);
    expect(connection.getState()).toBe('stale');
  });

  it('gives each next socket twice as long, up to a cap, and starts again after a connect', () => {
    const { socket, emit } = fakes();
    for (const wait of [CONNECT_MS, 2 * CONNECT_MS, CONNECT_MAX_MS, CONNECT_MAX_MS]) {
      socket.terminate.mockClear();
      emit('connecting');
      vi.advanceTimersByTime(wait - 1);
      expect(socket.terminate).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(socket.terminate).toHaveBeenCalledTimes(1);
    }
    emit('connecting');
    emit('connected');
    socket.terminate.mockClear();
    emit('connecting');
    vi.advanceTimersByTime(CONNECT_MS);
    expect(socket.terminate).toHaveBeenCalledTimes(1);
  });

  it('leaves a socket that connects in time, and one that fails at once', () => {
    const { socket, emit } = fakes();
    emit('connecting');
    emit('connected');
    emit('connecting');
    emit('closed');
    vi.advanceTimersByTime(CONNECT_MS);
    expect(socket.terminate).not.toHaveBeenCalled();
  });
});

describe('wake', () => {
  function live() {
    const f = fakes();
    f.emit('connected');
    f.connection.frame(true);
    return f;
  }
  // Keep the socket alive in the background so only the wake test can close it.
  const beat = (emit: () => void, ms: number) => {
    for (let t = 0; t < ms; t += 5_000) {
      vi.advanceTimersByTime(5_000);
      emit();
    }
  };

  it('pings after the page was hidden 30 s, and closes the socket if no answer comes', () => {
    const { connection, socket, emit, setHidden } = live();
    setHidden(true);
    beat(() => emit('message'), WAKE_MS);
    setHidden(false);
    expect(socket.ping).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(PROBE_MS);
    expect(socket.terminate).toHaveBeenCalledTimes(1);
    expect(connection.getState()).toBe('stale');
  });

  it('keeps the socket when the pong answers the probe', () => {
    const { connection, socket, emit, setHidden } = live();
    setHidden(true);
    beat(() => emit('message'), WAKE_MS);
    setHidden(false);
    emit('message'); // the pong
    vi.advanceTimersByTime(PROBE_MS * 2);
    expect(socket.terminate).not.toHaveBeenCalled();
    expect(connection.getState()).toBe('live');
  });

  it('does not ping after a short hide', () => {
    const { socket, emit, setHidden } = live();
    setHidden(true);
    beat(() => emit('message'), WAKE_MS - 5_000);
    setHidden(false);
    expect(socket.ping).not.toHaveBeenCalled();
  });

  it('pings after a sleep: timers stop, the clock jumps', () => {
    const { connection, socket } = live();
    vi.setSystemTime(Date.now() + 40_000);
    vi.advanceTimersByTime(5_000);
    expect(socket.ping).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(PROBE_MS);
    expect(socket.terminate).toHaveBeenCalledTimes(1);
    expect(connection.getState()).toBe('stale');
  });
});

describe('keepSubscribed', () => {
  beforeEach(() => void vi.spyOn(Math, 'random').mockReturnValue(0)); // no jitter unless a test asks for it
  afterEach(() => vi.mocked(Math.random).mockRestore());

  function harness() {
    const f = fakes();
    const sinks: Sink<{ snapshot: boolean }>[] = [];
    const cancels: ReturnType<typeof vi.fn>[] = [];
    const data = vi.fn();
    const stop = keepSubscribed<{ snapshot: boolean }>(
      f.connection,
      (sink) => {
        sinks.push(sink);
        const cancel = vi.fn();
        cancels.push(cancel);
        return cancel;
      },
      data,
      (d) => d.snapshot
    );
    return { ...f, sinks, cancels, data, stop };
  }

  it('subscribes at once and goes live with the snapshot', () => {
    const { connection, sinks, data } = harness();
    expect(sinks).toHaveLength(1);
    sinks[0].next({ data: { snapshot: true } });
    expect(connection.getState()).toBe('live');
    expect(data).toHaveBeenCalledWith({ snapshot: true });
  });

  it.each([4400, 4401, 4500, 1011])('subscribes again after the fatal close %i, stale until the snapshot', (code) => {
    const { connection, sinks, cancels } = harness();
    sinks[0].next({ data: { snapshot: true } });
    sinks[0].error({ code, reason: 'fatal' });
    expect(connection.getState()).toBe('stale');
    expect(cancels[0]).toHaveBeenCalled();
    vi.advanceTimersByTime(250);
    expect(sinks).toHaveLength(2);
    expect(connection.getState()).toBe('stale');
    sinks[1].next({ data: { snapshot: true } });
    expect(connection.getState()).toBe('live');
  });

  it('subscribes again after the server completes the subscription', () => {
    const { connection, sinks } = harness();
    sinks[0].next({ data: { snapshot: true } });
    sinks[0].complete();
    expect(connection.getState()).toBe('stale');
    vi.advanceTimersByTime(250);
    expect(sinks).toHaveLength(2);
  });

  it('adds up to half of the wait as jitter', () => {
    vi.mocked(Math.random).mockReturnValue(0.8);
    const { sinks } = harness();
    sinks[0].error(new Error('x'));
    vi.advanceTimersByTime(349);
    expect(sinks).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(sinks).toHaveLength(2);
  });

  it('waits longer after each failure without data, and starts over after data', () => {
    const { sinks } = harness();
    sinks[0].error(new Error('x'));
    vi.advanceTimersByTime(250);
    sinks[1].error(new Error('x'));
    vi.advanceTimersByTime(499);
    expect(sinks).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(sinks).toHaveLength(3);
    sinks[2].next({ data: { snapshot: true } });
    sinks[2].error(new Error('x'));
    vi.advanceTimersByTime(250);
    expect(sinks).toHaveLength(4);
  });

  it('stops for good when told to', () => {
    const { sinks, cancels, stop } = harness();
    sinks[0].error(new Error('x'));
    stop();
    vi.advanceTimersByTime(10_000);
    expect(sinks).toHaveLength(1);
    expect(cancels[0]).toHaveBeenCalled();
  });
});
