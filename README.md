# Windscar · The Salt Pass

A 3D browser game built with TypeScript and Three.js. Duel a friend online, ride sandworms or lead a 50-on-50 assault.

[Play Windscar](https://windscar.vercel.app/) · [Controls](docs/Guide.md#controls) · [Game modes and development notes](docs/Guide.md)

## Play with a friend

Open [Online duel](https://windscar.vercel.app/#online), choose **Create room** and share the invite link. Once both players are ready, you have 90 seconds to win by blade or remaining health.

## Play locally

Use Node.js 22.12 or newer and a desktop browser with WebGL 2. Run these commands from the repository root.

```sh
npm ci
npm run play
```

Open the address printed in the terminal. Use WASD to move, left-click to strike and right-click to guard.

[Multiplayer hosting](docs/V15.md) · [Combat mechanics](docs/War.md) · [Texture credits](public/world/CREDITS.md) · [Third-party licences](public/credits)
