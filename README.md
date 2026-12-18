<div align="center">

# Wristmas Rumble

**Two phones control the fighters. The crowd controls gravity.**

🥈 **Second prize** · [Codex Shipmas London](https://luma.com/codex-shipmas-ldn) · 17 December 2026

**[Play now](https://wristmas-rumble-shipmas-ldn.nobleshrew65.chatgpt.site/)** · **[Pair two phones](https://wristmas-rumble-shipmas-ldn.nobleshrew65.chatgpt.site/#pair)** · **[Watch the 29-second demo](https://www.gnaneshwarvanam.in/wristmas-rumble.mp4)**

[![Gameplay preview. Volt Regent fires lightning at Spud Almighty above a snowy London skyline. Watch the full match with sound.](docs/media/gameplay-preview.gif)](https://www.gnaneshwarvanam.in/wristmas-rumble.mp4)

[Download the MP4 with game audio](docs/media/wristmas-rumble.mp4?raw=true) · Recorded in the local game with scripted keyboard controls

</div>

You're playing a boxing potato. Your opponent can teleport. You've almost landed the winning shot when someone in the audience votes to turn the floor into ice.

I built Wristmas Rumble for a room full of people with phones and one big screen. A round lasts **60 seconds**. Anyone watching can change the fight, even if they never pick up a controller.

## Start a match

1. Open the [arena](https://wristmas-rumble-shipmas-ldn.nobleshrew65.chatgpt.site/#pair) on a laptop or TV. Each player scans a different QR code. Spectators scan **Audience**.
2. Pick Volt Regent, Spud Almighty, Lord Peck or King Cinder. You can also describe a fighter by voice or text. Equip two or three of the ten powers.
3. Hold the phone upright and tap **Enable motion**. Tilt to dodge, hold **Fire** to shoot, then hold **Power** and flick upward to cast. **Use touch** works without sensors.
4. Press **Start fight** on the big screen. Win by knockout or finish with more health. **Rematch** keeps the phones paired.

The crowd gets three chances to change the rules. Choose **Gravity flip**, **Meteor shower**, **Ricochet**, **Mega mode**, **Gale force** or **Black ice**.

| Pick your fighter | Watch out for Mega mode |
| :---: | :---: |
| [![Fighter selection with Volt Regent and Spud Almighty](docs/media/arena.png)](docs/media/arena.png) | [![A lightning strike hits Spud Almighty in a Mega mode duel](docs/media/battle.png)](docs/media/battle.png) |

### Playing on one device

Choose **Fight vs CPU** or **2 on keyboard** on the [home screen](https://wristmas-rumble-shipmas-ldn.nobleshrew65.chatgpt.site/). On a touchscreen, drag to move and tap to shoot or cast.

| Player | Move | Fire | Cast | Cycle powers |
| --- | --- | --- | --- | --- |
| Player 1 | W A S D | F | G | Q |
| Player 2 | Arrow keys | K | L | O |

Press **Esc** to pause.

## How it works

The big screen runs the match. Both players see the same collisions, knockback and projectiles because one browser simulates the world in fixed **1/120-second steps** and draws it on Canvas.

```mermaid
flowchart LR
    Phones["Two phones"] -->|Tilt, fire and powers via WebRTC| Arena["Arena browser<br/>Physics and Canvas"]
    Phones <-->|Pairing and HTTP fallback| Worker["ChatGPT Sites<br/>Cloudflare Worker"]
    Fans["Audience phones"] <-->|Votes and results| Worker
    Worker <-->|Room messages| Arena
    Worker <--> DB[("D1")]
    Artist["Optional Codex artist"] <-->|Jobs and artwork| Worker
```

- **Controllers** sample movement up to 30 times a second. WebRTC sends it straight to the arena. If the devices cannot connect directly, the same game continues over HTTPS.
- **Pairing** uses separate QR codes for each player and the audience. The host keeps its private room keys. Reloading the arena creates a fresh room.
- **Character creation** builds a playable pixel fighter from a description. An optional Codex process can generate custom art and commentary. The match can start while the portrait is being drawn.

## What 20 matches send to the server

I ran the same 60-second scenario twice with **20 arenas, 40 phones and 40 spectators**. Each run used the game transport and Worker against local SQLite with an assumed 80 ms round trip. The direct connections were simulated.

| One minute of play | WebRTC | HTTP fallback |
| --- | ---: | ---: |
| API requests | 12,280 | 44,424 |
| Average API requests per second | 204.7 | 740.4 |
| Power casts delivered | 280 / 280 | 280 / 280 |
| Audience twists applied | 60 / 60 | 60 / 60 |

The direct path used **72% fewer API requests**. Both runs completed with all 20 rooms connected. This measures traffic in a local simulation. Production capacity depends on the network, database latency and hosting quotas. [Reproduce the measurements](docs/measurements.md).

## Run locally

Use Node.js 22.16 or newer and npm.

```sh
git clone https://github.com/gnani4444/wristmas-rumble.git
cd wristmas-rumble
npm ci
npm start
```

Open [localhost on port 4173](http://127.0.0.1:4173). Click each player code to try the controllers in separate tabs on the same computer. For real phones, use the [hosted room](https://wristmas-rumble-shipmas-ldn.nobleshrew65.chatgpt.site/#pair). The default local game requires no API keys.

```sh
npm test
```

This builds the Worker and runs the tests for pairing, voting, request validation, rate limits and the optional artist. The tests mock model launches.

## Explore the code

| Start here | What it does |
| --- | --- |
| [Physics](public/combat.js) and [match loop](public/match.js) | Collisions, attacks, cooldowns, camera motion and the round clock |
| [Phone controller](public/controller.js) and [tilt input](public/tilt.js) | Calibration, motion, touch and voice input |
| [Room](public/site-room.js) and [transport](public/site-transport.js) | Pairing, votes, reconnects and WebRTC fallback |
| [Worker](wristmas-site/worker.js) and [database schema](wristmas-site/drizzle/0000_rumble.sql) | Message exchange, room access and request limits |
| [Pixel fighter generator](public/site-design.js) and [optional artist](site-artist.js) | Playable sprites, custom portraits and live commentary |

See [hosting and rate limits](docs/hosting.md) to run your own instance.

Built by [Gnaneshwar Vanam](https://www.gnaneshwarvanam.in/) at [Codex Shipmas London](https://luma.com/codex-shipmas-ldn).
