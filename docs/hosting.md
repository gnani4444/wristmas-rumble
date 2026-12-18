# Hosting a match

A single display tab owns the world and draws every frame. Keep that tab open throughout the match. The phone and spectator pages use separate room links. Treat those links as invitations and avoid sharing a live pairing screen outside the room.

## Local preview

`npm start` runs a loopback Node server on port 4173. The preview uses WebSockets for controller and audience messages. Click the QR codes to test the flow in separate tabs on the same machine. Built-in characters and the local pixel generator work without a model account.

Two optional modes change the trust boundary of the local demo.

- `npm run phones` starts a temporary public HTTPS relay to the controller port through SSH and localhost.run. The arena stays local. Use this only when you intend to expose the controllers. Stop the process after the match.
- `WRISTMAS_LOCAL_CODEX=1 npm start` allows a local preview to launch the signed-in Codex CLI for fighter design and commentary. This can consume your account's usage. Keep this mode on a trusted machine with trusted players.

## Hosted game

The public game runs on ChatGPT Sites. The Worker serves the browser assets, including the QR renderer. Its D1 database holds short-lived messages for pairing, reconnects, votes and optional artist jobs. A direct WebRTC data channel carries fast controls when available. The HTTPS path supports players whose browsers cannot establish a direct connection.

To deploy a separate copy, use a Site you control.

1. Install dependencies with `npm ci` on Node.js 22.16 or later.
2. Link your own Worker project in `wristmas-site/` and configure its D1 binding as `DB`. Keep the generated `.openai/hosting.json` private. The repository omits the original project's identity.
3. Run `npm run build:site` from the repository root. The build optimizes `public/` into `wristmas-site/client/`, bundles the QR renderer and font, and writes the Worker to `wristmas-site/dist/server/index.js`. The build and tests also work without a hosting manifest.
4. Apply the ordered [D1 migrations](../wristmas-site/drizzle/) to your own database and deploy the resulting bundle to the linked Site. Open its HTTPS origin with `/#pair` and check that all three invitations point at your domain.

Hosted pairing does not require a local web server or an SSH tunnel.

## Optional live artist

The [artist](../site-artist.js) polls your Site over outbound HTTPS. The match can start with a pixel fighter while Codex draws the portrait. When no artist is running, the pixel fighter and audience voting still work.

1. Set a fresh random value for `WRISTMAS_ARTIST` as a **secret** in your own Site environment and deploy. Keep it out of source files, browser code and shell history.
2. On a trusted machine signed in to the Codex CLI, replace the example origin below with your Site's HTTPS origin. Verify the domain before entering any secret.

```sh
WRISTMAS_SITE_URL=https://your-site.example npm run artist
```

3. Enter the same secret at the hidden prompt. The artist stops taking new jobs after 75 minutes, with a session maximum of 20 designs and 60 commentary jobs. Stop polling early with Ctrl+C. Rotate the secret between events.

## Rate limits

The Worker checks public API requests before they reach D1. Static files and direct WebRTC controls use no API budget. A limited request receives HTTP 429 with a Retry-After header. The controller waits before reconnecting and keeps the latest motion sample. The counters are local to each Worker isolate, so restarts and traffic split across instances can allow additional requests.

| Scope | Sustained tokens per second | Burst |
| --- | ---: | ---: |
| Phone session or arena channel | 40 | 90 |
| Spectator session | 10 | 24 |
| Guest traffic per channel | 400 | 900 |
| Sync traffic per network | 900 | 1,800 |
| First use of a channel on each side per network | 30 | 240 |
| Fighter design per network | 2 | 40 |
| Fighter design per player channel | 0.1 | 1 |
| Round commentary per network | 4 | 40 |
| Portrait polling per job | 2 | 6 |

A normal poll costs one token. Larger packets and batched spectator messages can cost more. Network limits use the connecting address supplied by the host, with a shared fallback when it is unavailable. The optional live artist also has a shared D1 limit of two accepted jobs of each kind every ten seconds. Pixel fighters and local voting keep working when the artist is unavailable.

Live character generation requires a private host key and recent traffic from both sides of that player channel. Each artist process allows up to 12 sprite launches and 12 portrait launches per rolling minute. Failed launches count. The existing 20-design limit per event session still applies. These limits count Codex launches. They do not track individual model tokens or charges.

In a direct fight the arena and controllers check for server messages once per second. Movement, firing and powers go through WebRTC immediately. HTTP fallback polls 55 ms after a response and the lobby and voting pages wait 400 ms.

For a measured comparison of the two transports, see [the local 20-match experiment](measurements.md).
