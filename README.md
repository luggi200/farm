# Atlas Farm Studio

A polished isometric farming game with Atlas learning missions, crop cycles, a farm shop, animals, orders, local progress, online 1v1 geography duels and a server leaderboard.

## Deploy to Fly.io

This project is designed as a Node.js app, not a static ZIP site.

1. Create a GitHub repository and upload **all files and folders** from this project.
2. Install and sign in to `flyctl`.
3. In the project folder run:

```bash
fly launch --no-deploy
```

If Fly asks whether to overwrite the existing `fly.toml`, keep the supplied configuration and ensure the app name in `fly.toml` is unique.
4. Create the persistent save volume:

```bash
fly volumes create farm_data --region ams --size 1
```

5. Deploy:

```bash
fly deploy
```

The app uses port `8080`. Player progress and leaderboard data are stored in `/data/farm-world.json` on the Fly volume.

## Local test

```bash
npm install
npm start
```

Open `http://localhost:8080`.

## Notes

- Online 1v1 pairs two people who are searching at the same time.
- Server leaderboard and player saves are stored server-side.
- The browser game is a custom 2.5D/isometric-style farm, not a copy of Hay Day assets.
- This is a substantial playable starter release. It is not a claim of a finished AAA-scale game; production-grade moderation, anti-cheat, account authentication, backups and scaling would need further work.
