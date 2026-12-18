# What the arena sends over the network

A phone samples motion up to 30 times per second. Sending every sample through a shared database would leave the server doing work that only the two players and the screen need. The game uses a direct data channel when it can. The fallback keeps the most recent motion sample while a request is in flight.

## Repeat the experiment

Run the following commands from the repository root with Node.js 22.16 or later. Each scenario takes just over a minute.

```sh
npm ci
npm run build:site
node scripts/estimate-games.mjs 20 rtc 2 80
node scripts/estimate-games.mjs 20 http 2 80
```

The arguments specify the number of matches, connection type, spectators per match and simulated round-trip time in milliseconds. The [harness](../scripts/estimate-games.mjs) replaces network requests with calls to the built Worker and uses an in-memory SQLite database. All participants share one simulated network address. It makes no requests to the public game or a model provider.

The script pairs the phones and spectators before it starts the 60-second measurement. Each phone moves 30 times per second, fires four times per second and casts every eight seconds. The spectators vote before the three scheduled twists. A simulated WebRTC data channel delivers controls in the direct run. The fallback run uses the real HTTP polling logic against the local Worker.

## Results from 18 December 2026

| Metric across 20 games | Simulated WebRTC | HTTP fallback |
| --- | ---: | ---: |
| Requests | 12,280 | 44,424 |
| Requests per second | 204.7 | 740.4 |
| SQL read statements | 12,180 | 44,307 |
| SQL write statements | 1,160 | 30,436 |
| Movement updates delivered | 70,920 | 19,280 |
| Power casts delivered | 280 | 280 |
| Audience twists applied | 60 | 60 |
| Throttled requests | 0 | 0 |
| Request errors | 0 | 0 |
| Rooms still paired | 20 | 20 |

The reduction in requests is (44,424 − 12,280) ÷ 44,424, or **72.4%**. HTTP coalesces movement while preserving discrete actions such as casts. SQL statement totals include opportunistic cleanup and can vary slightly between runs. A statement may affect multiple rows.

These measurements describe API demand. The harness does not render frames, model radio interference, reproduce remote D1 write latency, measure real WebRTC negotiation or call Codex. It cannot establish a production concurrency guarantee.
