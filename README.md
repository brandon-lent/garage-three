# Garage Three

Mobile-first workout tracker for a 3-day garage strength plan. It runs entirely in the browser, stores sessions on the phone, and deploys to GitHub Pages.

**Live:** https://brandon-lent.github.io/garage-three/

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:5173/garage-three/ (the `/garage-three/` base matches GitHub Pages).

```bash
npm test
npm run build
npm run preview
```

## On an iPhone

1. Open the Pages URL in Safari.
2. Share → Add to Home Screen.
3. Launch Garage Three from the icon. It works offline after the first load.

## What's inside

- Monday, Wednesday, and Friday lifting sessions with superset pairing and an optional 5-minute warm-up.
- Rest timer (75s inside a pair, 2:00 between pairs) with presets, ±15s, pause, skip, and an auto-start toggle.
- Farmer-carry rounds: 5s get ready, 30s or 40s carry, 60s rest. Stopping early saves the time you actually held.
- Session clock against the ~30 minute target.
- FightCamp, easy run, and walk quick logs, plus a Monday–Sunday strip.
- Weights and reps prefilled from the last time you did that lift.
- Export / import a JSON backup from the History tab.

Data lives in `localStorage` under `garage-three`. An in-progress workout is saved as you go, so a Safari reload doesn't drop the sets you already logged.
