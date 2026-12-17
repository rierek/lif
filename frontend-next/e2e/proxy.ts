import { createServer, request } from 'node:http';
import { connect, type AddressInfo } from 'node:net';
import { Transform, type Duplex } from 'node:stream';

export const PREFIX = '/lif';

/**
 * A reverse proxy that mounts lif-serve under /lif and strips the prefix, as
 * `tailscale serve --set-path /lif`, nginx `proxy_pass http://…/;` and Caddy
 * `handle_path` do. Everything else goes through unchanged (Host included),
 * WebSocket upgrades too. It adds no X-Forwarded-* header. `socketBytesPerSecond`
 * slows the server-to-page direction of the WebSocket tunnels (a slow link).
 */
/** Delivers each chunk when its last byte would have crossed a link of `bytesPerSecond`. */
function slowLink(bytesPerSecond: number) {
  let free = Date.now();
  return new Transform({
    transform(chunk: Buffer, _encoding, done) {
      const now = Date.now();
      free = Math.max(free, now) + (chunk.length * 1000) / bytesPerSecond;
      setTimeout(() => done(null, chunk), free - now);
    }
  });
}

/** Passes chunks on until `frozen()` turns true; then it drops them without closing anything (a half-open socket). */
function dropWhen(frozen: () => boolean) {
  return new Transform({
    transform(chunk: Buffer, _encoding, done) {
      done(null, frozen() ? null : chunk);
    }
  });
}

export async function startStrippingProxy(targetPort: number, opts: { socketBytesPerSecond?: number } = {}) {
  const strip = (url?: string) => (url?.startsWith(PREFIX + '/') ? url.slice(PREFIX.length) : null);

  const server = createServer((req, res) => {
    const path = strip(req.url);
    if (path === null) {
      res.writeHead(404).end();
      return;
    }
    const upstream = request(
      { host: '127.0.0.1', port: targetPort, method: req.method, path, headers: req.headers },
      (up) => {
        res.writeHead(up.statusCode ?? 502, up.headers);
        up.pipe(res);
      }
    );
    upstream.on('error', () => res.writeHead(502).end());
    req.pipe(upstream);
  });

  // An upgraded connection leaves the HTTP server's own bookkeeping, so the
  // proxy keeps the sockets of its WebSocket tunnels to close them itself.
  const tunnels = new Set<Duplex>();
  let frozen = false;

  server.on('upgrade', (req, socket, head) => {
    const path = strip(req.url);
    if (path === null) {
      socket.destroy();
      return;
    }
    const upstream = connect(targetPort, '127.0.0.1', () => {
      let raw = `${req.method} ${path} HTTP/1.1\r\n`;
      for (let i = 0; i < req.rawHeaders.length; i += 2) {
        raw += `${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}\r\n`;
      }
      upstream.write(raw + '\r\n');
      upstream.write(head);
      socket.pipe(dropWhen(() => frozen)).pipe(upstream);
      // Only WebSocket traffic from the server to the page is slowed: that is the item stream.
      const down = upstream.pipe(dropWhen(() => frozen));
      (opts.socketBytesPerSecond ? down.pipe(slowLink(opts.socketBytesPerSecond)) : down).pipe(socket);
    });
    tunnels.add(socket).add(upstream);
    upstream.on('error', () => socket.destroy());
    socket.on('error', () => upstream.destroy());
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    port: (server.address() as AddressInfo).port,
    /** From now on WebSocket traffic in both directions vanishes; the TCP connections stay open. */
    freeze: () => {
      frozen = true;
    },
    thaw: () => {
      frozen = false;
    },
    close: () =>
      new Promise<void>((resolve) => {
        tunnels.forEach((socket) => socket.destroy());
        server.closeAllConnections();
        server.close(() => resolve());
      })
  };
}
