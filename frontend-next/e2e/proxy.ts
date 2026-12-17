import { createServer, request } from 'node:http';
import { connect, type AddressInfo } from 'node:net';
import type { Duplex } from 'node:stream';

export const PREFIX = '/lif';

/**
 * A reverse proxy that mounts lif-serve under /lif and strips the prefix, as
 * `tailscale serve --set-path /lif`, nginx `proxy_pass http://…/;` and Caddy
 * `handle_path` do. Everything else goes through unchanged (Host included),
 * WebSocket upgrades too. It adds no X-Forwarded-* header.
 */
export async function startStrippingProxy(targetPort: number) {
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
      socket.pipe(upstream);
      upstream.pipe(socket);
    });
    tunnels.add(socket).add(upstream);
    upstream.on('error', () => socket.destroy());
    socket.on('error', () => upstream.destroy());
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    port: (server.address() as AddressInfo).port,
    close: () =>
      new Promise<void>((resolve) => {
        tunnels.forEach((socket) => socket.destroy());
        server.closeAllConnections();
        server.close(() => resolve());
      })
  };
}
