/** What the person sees: rows are current (`live`), rows may be old (`stale`), or the server refuses writes (`read-only`). */
export type ConnectionState = 'live' | 'stale' | 'read-only';

/** What a state that turns writes off means, in one sentence: the tooltip of the indicator and the reason of a write control that is off. */
export const WRITES_OFF = { stale: 'The list may be out of date. Changes are paused.', 'read-only': 'The server refuses changes.' } as const;

/** The part of the graphql-ws client the connection needs. `client.ts` adapts the real client to it. */
export interface Socket {
  on(event: 'connecting' | 'message' | 'connected' | 'closed' | 'error', listener: () => void): () => void;
  /** Closes the socket at once; graphql-ws reconnects (close 4499 is not fatal). */
  terminate(): void;
  /** Sends a protocol ping; the server answers with a pong, which arrives as a `message`. */
  ping(): void;
}

/** The part of `document` the connection watches. */
export type PageVisibility = Pick<Document, 'hidden' | 'addEventListener' | 'removeEventListener'>;

/** No message (frames, pings, pongs) for this long means a half-open socket. The server pings every 10 s. */
export const SILENCE_MS = 25_000;
/** A page hidden or asleep for this long tests its socket when it comes back. */
export const WAKE_MS = 30_000;
/** A socket must be open and acknowledged within this time; a dead path can hang a handshake for minutes. */
export const CONNECT_MS = 5_000;
/** Each socket that missed the time gives the next twice as long, up to this: a slow phone link gets to connect. */
export const CONNECT_MAX_MS = 20_000;
/** A probe ping must be answered within this time, else the socket is dead. */
export const PROBE_MS = 3_000;
const TICK_MS = 5_000;

export class StaleError extends Error {
  constructor() {
    super('The list may be out of date; the change was not sent.');
  }
}

export interface Connection {
  getState(): ConnectionState;
  subscribe(fn: () => void): () => void;
  /** A subscription frame arrived; an INITIAL_SNAPSHOT makes the connection live. */
  frame(initialSnapshot: boolean): void;
  /** The subscription ended or failed without a socket event (completion, fatal close, error). */
  lost(): void;
  /** Call before sending a mutation; throws `StaleError` while the rows may be old. */
  assertWritable(): void;
  /** Report the HTTP status of a mutation: 401 and 403 mean the server refuses writes. */
  wrote(status: number): void;
  dispose(): void;
}

/**
 * Tracks whether the rows on screen are current.
 *
 * - `stale` from the start and after every close, error, completion or dead socket; `live` again only when an
 *   INITIAL_SNAPSHOT arrives, because only that replaces the rows after a gap.
 * - `read-only` while a write was refused (401 or 403) and no write has been accepted since. `stale` wins over it.
 * - A watchdog closes a socket that stays silent for `SILENCE_MS`. After the page was hidden or the device slept for
 *   `WAKE_MS` a ping tests the socket first.
 */
export function createConnection(socket: Socket, page: PageVisibility = document): Connection {
  let stale = true;
  let refused = false;
  let missed = 0; // sockets in a row that did not connect in time
  let state: ConnectionState = 'stale';
  const listeners = new Set<() => void>();

  let silence: ReturnType<typeof setTimeout> | undefined;
  let probe: ReturnType<typeof setTimeout> | undefined;
  let connecting: ReturnType<typeof setTimeout> | undefined;
  let hiddenAt = 0;
  let lastTick = Date.now();

  function update(): void {
    const next: ConnectionState = stale ? 'stale' : refused ? 'read-only' : 'live';
    if (next === state) return;
    state = next;
    listeners.forEach((fn) => fn());
  }

  function setStale(value: boolean): void {
    stale = value;
    if (value) {
      clearTimeout(connecting);
      clearTimeout(silence);
      clearTimeout(probe);
    }
    update();
  }

  function dead(): void {
    setStale(true);
    socket.terminate();
  }

  /** Any message proves the socket works; the clock starts again. */
  function heard(): void {
    missed = 0;
    clearTimeout(connecting);
    clearTimeout(probe);
    clearTimeout(silence);
    silence = setTimeout(dead, SILENCE_MS);
  }

  function test(): void {
    if (stale) return; // a closed socket is already being replaced
    socket.ping();
    clearTimeout(probe);
    probe = setTimeout(dead, PROBE_MS);
  }

  function onVisibility(): void {
    if (page.hidden) hiddenAt = Date.now();
    else if (hiddenAt && Date.now() - hiddenAt >= WAKE_MS) test();
  }

  // A sleeping device stops timers; the gap between two ticks shows the sleep.
  const tick = setInterval(() => {
    const now = Date.now();
    if (now - lastTick >= WAKE_MS) test();
    lastTick = now;
  }, TICK_MS);

  const stops = [
    socket.on('connecting', () => {
      clearTimeout(connecting);
      connecting = setTimeout(() => {
        missed++;
        dead();
      }, Math.min(CONNECT_MS * 2 ** missed, CONNECT_MAX_MS));
    }),
    socket.on('message', heard),
    socket.on('connected', heard),
    socket.on('closed', () => setStale(true)),
    socket.on('error', () => setStale(true))
  ];
  page.addEventListener('visibilitychange', onVisibility);

  return {
    getState: (): ConnectionState => state,
    subscribe(fn: () => void): () => void {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    frame(initialSnapshot: boolean): void {
      if (initialSnapshot) setStale(false);
    },
    lost: () => setStale(true),
    assertWritable(): void {
      if (stale) throw new StaleError();
    },
    wrote(status: number): void {
      refused = status === 401 || status === 403;
      update();
    },
    dispose(): void {
      stops.forEach((stop) => stop());
      page.removeEventListener('visibilitychange', onVisibility);
      clearInterval(tick);
      clearTimeout(connecting);
      clearTimeout(silence);
      clearTimeout(probe);
    }
  };
}

/** Delays before a new subscription after the old one ended; the last one repeats. */
const RETRY_MS = [250, 500, 1_000, 2_000];

/** A feed that says nothing about the connection of the app: its snapshot must not call old main rows live, nor its end pause the writes. */
export const ASIDE: Pick<Connection, 'frame' | 'lost'> = { frame: () => {}, lost: () => {} };

export interface Sink<T> {
  next(result: { data?: T | null }): void;
  error(error: unknown): void;
  complete(): void;
}

/**
 * Keeps one subscription alive. graphql-ws reconnects and resubscribes after a retriable close by itself; this
 * covers what it ends instead: fatal closes (4400, 4401, 4500, 1011 ...), errors and completion. Returns the stop.
 */
export function keepSubscribed<T>(
  connection: Pick<Connection, 'frame' | 'lost'>,
  subscribe: (sink: Sink<T>) => () => void,
  onData: (data: T) => void,
  isSnapshot: (data: T) => boolean
): () => void {
  let stopped = false;
  let attempt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancel = () => {};

  function ended(): void {
    if (stopped) return;
    connection.lost();
    cancel();
    // Jitter: tabs and devices that lost the server together do not come back together.
    timer = setTimeout(run, RETRY_MS[Math.min(attempt++, RETRY_MS.length - 1)] * (1 + Math.random() / 2));
  }

  function run(): void {
    cancel = subscribe({
      next(result) {
        if (!result.data) return;
        attempt = 0;
        connection.frame(isSnapshot(result.data));
        onData(result.data);
      },
      error: ended,
      complete: ended
    });
  }

  run();
  return () => {
    stopped = true;
    clearTimeout(timer);
    cancel();
  };
}
