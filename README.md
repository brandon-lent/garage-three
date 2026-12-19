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
- Weights and reps prefilled from the last time you did that lift **on the same day** (Monday's heavy lunges never prefill Friday's lighter ones), with a "Last: …" recap on each card.
- A thumb-zone "Up next" dock: one big **✓ Done** button logs the next set in superset order, then runs carries and finishing.
- Timers are stored as wall-clock end times, so they stay correct when Safari is backgrounded or the phone locks; the screen is kept awake during a workout where iOS supports it.
- Export / import a JSON backup from the History tab (uses the iOS share sheet → Save to Files when available). Imports are validated and repaired row by row.

Data lives in `localStorage` under `garage-three`. An in-progress workout is saved as you go, so a Safari reload doesn't drop the sets you already logged.
