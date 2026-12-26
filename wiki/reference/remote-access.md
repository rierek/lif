---
title: "Remote access"
description: "Reach lif-serve from another machine: Tailscale, SSH tunnel, Caddy, nginx, TLS, and running it as a service."
---

`lif-serve` listens on `127.0.0.1` and needs no token there. To use it from a phone, a laptop or another server, pick one recipe on this page. Each recipe keeps the access token, the terminal gate and the agent gate of [Network and CORS](../web-server/#network-and-cors). The options are described on [Web server](../web-server/#starting-the-server).

Measured on macOS with Tailscale 1.102.4 and Caddy 2.11.7. The numbers in the recipes are HTTP status codes seen with `curl`. Every recipe below that is not marked "by review" ran once. Three parts were not run: the SSH tunnel (the test machine has no passwordless SSH login), nginx (not installed) and the systemd unit (needs Linux). Each is marked.

Pick a recipe:

| You have | Use | Needs a flag |
|---|---|---|
| Tailscale | [Tailscale serve](#tailscale-serve-recommended): HTTPS, nothing else to install | `--public-url` |
| Tailscale, no HTTPS needed | [`--host tailscale`](#--host-tailscale) | none |
| SSH access to the machine | [SSH tunnel](#ssh-tunnel) | none |
| Caddy or nginx | [Caddy](#caddy), [nginx](#nginx) | `--public-url` |
| A certificate | [TLS](#tls) | none |

## Tailscale serve (recommended)

`tailscale serve` is a reverse proxy of your tailnet. It ends TLS with a certificate for the machine name and passes the request to `lif-serve` on loopback, so only devices of your tailnet reach it.

```sh
lif-serve --port 8080 --public-url https://<machine>.<tailnet>.ts.net/lif
tailscale serve --bg --set-path /lif http://127.0.0.1:8080
```

`<machine>.<tailnet>.ts.net` is the name `tailscale status --json` reports as `Self.DNSName`, without the trailing dot. The server prints the address to open:

```text
[lif] Listening on 127.0.0.1:8080 (loopback only: reachable from this machine only)
[lif] Access: token required (--require-token or --public-url)
[lif] Access token: <token>
[lif] Open the UI: https://<machine>.<tailnet>.ts.net/lif/?token=<token>
```

Open that address once, **with the trailing slash**: the server signs the browser in and redirects to the page without the token. Measured with `curl` (since 0.24 the row with `?token=` needs `-H "Accept: text/html"`):

| Request | Answer |
|---|---|
| `GET https://<machine>.<tailnet>.ts.net/lif/` | `401`; a browser gets the sign-in page |
| `GET https://<machine>.<tailnet>.ts.net/lif/?token=<token>` | `303`, `Location: ./`, `Set-Cookie: lif_session_<hash>=…; Path=/lif; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax` |
| `POST …/lif/api/graphql` with `Authorization: Bearer <token>` (query `agentEnabled`) | `200`, `false` |
| `GET …/lif/api/terminal` | `403`, the terminal is disabled |

The status codes were measured before 0.24; the sign-in page and the cookie are those of 0.24, checked by the test suite behind a proxy that strips the prefix.

`tailscale serve` removes the `/lif` prefix before it calls the server, and the UI works under it: its files and API calls use paths relative to the page. The server needs no prefix setting. `--public-url` carries the prefix only to build the links in the log.

Without `--public-url` (or `--require-token`) the server refuses the request, because `tailscale serve` adds identity headers to it: `403` with `this request came through a proxy, but lif-serve runs without an access token. Start it with --public-url <url> or --require-token.`

`tailscale serve reset` removes the serve configuration again. Never use `tailscale funnel` for this: it puts the server on the public internet.

### An own port, for a phone

A browser does not separate two apps that share one address and differ only in the path: a page at `https://<machine>.<tailnet>.ts.net/other` can use lif at `/lif` with your sign-in. Give lif a port of its own when anything else runs under the name.

A port keeps the pages apart, not the cookies: a browser sends the session cookie of lif to every port of the host name when the path fits. A service there can take it and use lif as you. So run only services you trust under that name, or give lif a host name of its own.

```sh
lif-serve --port 8080 --token-file ~/.config/lif/serve-token --public-url https://<machine>.<tailnet>.ts.net:8490
tailscale serve --bg --https=8490 http://127.0.0.1:8080
```

By review: these two commands were not run together with a phone.

Keep the token with `--token-file`: with a random token every phone pairs again after a restart.

## Phones and other devices

A phone never needs the access token. It signs in with a pairing code and gets a session of its own, which you can end without touching the others.

**Pair a phone.** On the computer that signed in with the access token, open "App settings", "Devices" and press "Pair a phone". Scan the QR code with the phone camera, or open the address shown there on the phone, type the eight digits and press "Sign in". The code works once and for five minutes, and closing the dialog ends it.

Without a browser on that computer, ask for a code with `curl`. Open `url` of the answer on the phone, or the address of lif, and type the eight digits:

```sh
curl -X POST -H "Authorization: Bearer $TOKEN" <address>/api/pairing-code
```

To install lif, tap Share in Safari, then "Add to Home Screen". The installed app may ask for a code of its own.

A phone may end a page in the background. When a tab loads again, the text of a form that was not saved is there again. The text is kept for that tab only, and "Sign out" removes it.

**Remove a phone.** On the Devices page, press "Remove" beside it. Its open pages stop within a second, and it must pair again. A paired phone sees only its own row there, with "Sign out". One browser can stand in the list more than once, for example when it signed in under two addresses, and the installed app can have a row of its own: remove every row of a lost phone.

With `curl`, list the devices and remove one by its `id`:

```sh
curl -H "Authorization: Bearer $TOKEN" <address>/api/devices
curl -X DELETE -H "Authorization: Bearer $TOKEN" <address>/api/devices/<id>
```

With `--allow-remote-terminal` or `--allow-remote-agent` that is not enough: the phone could do everything the account that runs `lif-serve` can. Sign everyone out as well, and check the machine for programs and files it left.

**Sign everyone out.** Delete the token file and restart the server. Do this when the token has leaked. A new token makes every device, also this computer, sign in again.

**Stay signed in.** A device stays signed in for 30 days after its last use. The details are on [Web server](../web-server/#sign-in-and-devices).

Open lif under the address of `--public-url`, on the computer too. `http://127.0.0.1:8080/` works as well and needs a sign-in of its own. With an `https://` public URL the cookie is `Secure`, and Safari does not keep it on a plain `http://` address; the sign-in page then says so and names the public address.

## `--host tailscale`

```sh
lif-serve --host tailscale --port 8080
```

The server binds the first IPv4 address of this machine on the tailnet (from `tailscale status --json`), not the LAN and not loopback, and prints links with the MagicDNS name:

```text
[lif] Listening on 100.x.y.z:8080 (non-loopback address: reachable from the network)
[lif] Open the UI: http://<machine>.<tailnet>.ts.net:8080/?token=<token>
```

Measured: without the token `401`, with `?token=` in a browser `303` to `./`, with `Authorization: Bearer` `200`. The server is a listener beyond loopback, so the token is required, and the terminal and the agent are off.

Tailscale encrypts the traffic between your devices (WireGuard), but the page itself is plain `http://`. The session cookie is not `Secure`, and features that browsers allow only on `https://` pages are off. Use [Tailscale serve](#tailscale-serve-recommended) or [TLS](#tls) when you want HTTPS.

The server fails at start when it cannot get the address: `--host tailscale: Tailscale is not running (state …)`, `--host tailscale: no tailnet IPv4 address`, or `--host tailscale: tailscale CLI not found`.

## SSH tunnel

```sh
# on the machine that runs lif-serve
lif-serve

# on your laptop
ssh -L 8080:127.0.0.1:8080 user@host
```

Then open `http://localhost:8080/` on the laptop. By review: this recipe was not run, because the test machine has no passwordless SSH login; a plain `curl` to loopback without proxy headers, which is what the tunnel end does, gets the loopback answers (no token). The tunnel makes a connection to loopback of the remote machine, which adds no proxy header, so the server stays in its loopback mode: no token, and terminal and agent on if the config file [turns the hub on](../web-server/#files-only-mode). Only users who can log in to the machine by SSH reach it. The local port may differ (`-L 9090:127.0.0.1:8080`): the host check ignores the port.

This is the smallest setup, and the right one when you already use SSH. It does not help on a phone. Every other local user of the remote machine can still use the port, as on any loopback server.

## Caddy

Caddy ends TLS and removes the prefix with `handle_path`:

```caddyfile
box.example.org {
	handle_path /lif/* {
		reverse_proxy 127.0.0.1:8080
	}
}
```

```sh
lif-serve --port 8080 --public-url https://box.example.org/lif
```

Caddy passes WebSocket upgrades (GraphQL subscriptions, the terminal) without extra settings. Measured with Caddy 2.11.7 on `:8793` (plain HTTP) and `--public-url http://localhost:8793/lif`:

| Request | Answer |
|---|---|
| `GET localhost:8793/lif/` | `401` |
| `GET localhost:8793/lif/?token=<token>` | `303`, `Location: ./` |
| `GET localhost:8793/lif/planning` with `Authorization: Bearer` | `200` |
| WebSocket upgrade of `localhost:8793/lif/api/graphql` with `Authorization: Bearer` | `101` |
| `GET localhost:8793/lif` (no trailing slash) | `200` with an empty body: `handle_path /lif/*` does not match it |

Without `--public-url` and without `--require-token` every request through Caddy gets `403` with `this request came through a proxy…`: Caddy adds `X-Forwarded-For`. Always start the server with `--public-url`. Caddy writes the query string to its access log; the token is in it on the first request (see [Threat model](#threat-model-summary)).

## nginx

By review: nginx is not installed on the test machine, so this recipe was not run.

```nginx
location = /lif { return 301 /lif/$is_args$args; }

location /lif/ {
    proxy_pass http://127.0.0.1:8080/;
    proxy_http_version 1.1;
    proxy_set_header Host $http_host;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 3600s;
}
```

```sh
lif-serve --port 8080 --public-url https://box.example.org/lif
```

The slash at the end of `proxy_pass http://127.0.0.1:8080/;` is what removes the `/lif/` prefix; without it the server sees `/lif/…` and answers with the page for an unknown path. The `Upgrade` lines are for WebSockets. Every proxy must pass on the `Host` the browser sent; nginx does so only with the `Host` line. Without it lif does not see the public address, and its cookie goes to every path of the host name instead of `/lif` alone. `proxy_read_timeout` keeps idle WebSockets open longer than the 60 s default.

**`--public-url` or `--require-token` is mandatory with nginx, and the web UI needs `--public-url`:** `--require-token` alone is not enough for it. The proxy guard of the server recognises a proxy by the headers `X-Forwarded-For`, `X-Forwarded-Host`, `X-Forwarded-Proto`, `Forwarded` and `Tailscale-User-Login`. nginx adds none of them unless you write `proxy_set_header X-Forwarded-For …`. A loopback server without the flag would then serve every client of the proxy with no token and with a terminal, and nothing would warn you.

## TLS

`lif-serve` can serve HTTPS itself:

```sh
lif-serve --host 0.0.0.0 --port 8443 --tls-cert cert.pem --tls-key key.pem
```

Both files are PEM. With TLS the cookie is `Secure`, the own origin of the UI is `https://…`, and the log drops the clear-text warning. Plain HTTP to the port is refused with `400`.

For a real certificate on a tailnet, `tailscale cert <machine>.<tailnet>.ts.net` writes a certificate and a key for the MagicDNS name (HTTPS must be enabled for the tailnet first, see the Tailscale documentation). Use `--host tailscale --tls-cert <machine>.<tailnet>.ts.net.crt --tls-key <machine>.<tailnet>.ts.net.key` and open `https://<machine>.<tailnet>.ts.net:8080/`. Not run here.

For a test, a self-signed certificate does it. This recipe ran with both the LibreSSL 3.3.6 that macOS ships (`/usr/bin/openssl`) and OpenSSL 4.0.3, and `lif-serve` loaded both results:

```sh
openssl ecparam -name prime256v1 -genkey -noout -out key.pem
openssl req -x509 -new -key key.pem -out cert.pem -days 30 -subj /CN=localhost
lif-serve --host 0.0.0.0 --port 8443 --tls-cert cert.pem --tls-key key.pem
```

Measured with `--host 0.0.0.0` and `curl -k`: without the token `401`; with `?token=<token>` in a browser `303` and `Set-Cookie: lif_session_<hash>=…; HttpOnly; Secure; SameSite=Lax`; with `Authorization: Bearer` `200`; `http://` to the same port `400`. The browser warns about a self-signed certificate, as it should.

## Run as a service

Two service files are in the repository under `extras/`. Both start `lif-serve` on port 8080 in the project directory with `--token-file`, which keeps the token across restarts and is created with mode `0600` on first start.

**systemd** (Linux, user unit), `extras/systemd/lif-serve.service`:

```sh
mkdir -p ~/.config/systemd/user
cp extras/systemd/lif-serve.service ~/.config/systemd/user/
# edit WorkingDirectory and ExecStart, then:
systemctl --user daemon-reload
systemctl --user enable --now lif-serve
loginctl enable-linger $USER   # keeps it running after you log out
```

By review: the unit was not started, because systemd needs Linux and the test machine runs macOS. It uses only `WorkingDirectory`, `ExecStart`, `Restart=on-failure` and `WantedBy=default.target`, with `%h` for the home directory.

**launchd** (macOS, user agent), `extras/launchd/org.lif.serve.plist`:

```sh
cp extras/launchd/org.lif.serve.plist ~/Library/LaunchAgents/
# replace CHANGE-ME and the path of lif-serve, then:
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/org.lif.serve.plist
launchctl kickstart -k gui/$(id -u)/org.lif.serve   # restart
launchctl bootout gui/$(id -u)/org.lif.serve        # stop
```

Measured with a copy of the file (label `org.lif.serve.test`, port 8794, `--require-token` added): `plutil -lint` passed; after `bootstrap` the server answered `401` without and `200` with the token from the token file (mode `-rw-------`); after `kickstart -k` the process had a new PID and the same token still gave `200`; after `kill` of the process launchd started it again (`KeepAlive`, after its 10 s throttle) and the token still gave `200`.

A service has no terminal to print the token to. Read it from the token file when you open the UI: `…/?token=$(cat ~/.config/lif/serve-token)`. The token file only applies when the server asks for a token, so add the flag of your recipe (`--public-url …`, `--require-token`, or `--host …`) to the command line of the service. On loopback without such a flag the file is ignored. If you also give `--allow-remote-terminal` or `--allow-remote-agent`, the token that opens the server is derived from the one in the file, and the log shows it: `Access token: <token> (derived from <path> for the remote opt-ins)`.

## Threat model summary

- **The token is the protection beyond loopback.** It has 32 random bytes, or the 32 characters or more you bring with `--token-file` or `LIF_SERVE_TOKEN`. A script sends it with every request; a browser trades it once for a session of its own. Anyone who has it can read and change every item of the store. Treat the token file and the log like a password.
- **The token is in the first address.** The server removes it from its own access log, but a reverse proxy logs the query string of `/?token=<token>` unless you configure it not to. Open the link once, and rotate the token (delete the token file, restart) if a log leaked.
- **A lost phone.** Remove it from the device list. It never held the token and could not pair another device, unless the server runs with a remote terminal or agent (see "Terminal and agent" below). What is on its screen stays there while it is offline.
- **Other apps under the same address.** The path is no protection; a port of its own is (see [An own port](#an-own-port-for-a-phone)).
- **Terminal and agent are separate gates.** Both exist only when the config file sets `agent.enabled: true`. Then, beyond loopback, and behind a proxy with `--require-token` or `--public-url`, the terminal is off until `--allow-remote-terminal` and agent sessions, worktrees, file changes and the editor are off until `--allow-remote-agent`. Both are flags and have no config key, so a committed `.lif.yml` cannot turn them on. Every signed-in device, also a paired phone, then runs commands as the user that runs `lif-serve`: the terminal is a shell, and an agent session in act mode runs commands without asking.
- **`createWorktree` runs commands too.** It runs the `worktree.setup` commands of `.lif.yml` in the new worktree. The client does not choose them, but a repository you cloned may contain them. Beyond loopback the server refuses `createWorktree` unless you pass `--allow-remote-agent`; that flag also opens the other worktree, file-change (including discarding changes) and editor operations. Check `worktree.setup` before you pass it for a repository you do not trust, and know that a token holder can then trigger the commands.
- **Loopback is open.** Without a token every local user and program of the machine can use the port. The host and origin checks keep web pages out; they do not keep programs out. A proxy makes that matter: forward only with `--public-url` or `--require-token`.
- **A forwarded request without the flag is refused.** The server refuses `X-Forwarded-*`, `Forwarded` and `Tailscale-User-Login` while it runs without a token. nginx sends none of them by default, so the flag is mandatory there.
- **Do not use `tailscale funnel`.** It publishes the server on the internet, with the token as the only protection.
