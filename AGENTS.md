# Wristmas Rumble

This is a browser fighting game. The arena owns the physics, two phones send controls and audience devices vote on a shared rule change. Read [README.md](README.md) for the play flow.

- Edit browser code in `public/`. Keep input and rendering separate from the fixed-step physics in `public/combat.js`.
- The hosted path uses `public/site-room.js`, `public/site-transport.js` and `wristmas-site/worker.js`. The local preview uses `server.js` and `show.js`. Check both paths when changing the message format.
- Use Node.js 22.16 or newer. Run `npm ci` and `npm test`. The build regenerates `wristmas-site/client/` and `wristmas-site/dist/`. Keep these directories out of commits.
- For a browser check, use `npm start`, open both player links and one audience link, choose touch controls, start a match and check that a vote takes effect.
- Keep pairing links, artist secrets and hosting metadata private. Local checks should work without model access. Use the [offline harness](docs/measurements.md) for traffic comparisons.
