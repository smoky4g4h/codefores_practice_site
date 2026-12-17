# CF Daily — Codeforces Consistency Tracker

A full-stack competitive programming consistency tracker powered by the official Codeforces API, built with **React + Vite + Tailwind CSS + Recharts** on the frontend and **Node.js + Express + SQLite** on the backend.

---

## Features Overview

- **Onboarding & Rating Range Control**: Validate any Codeforces handle via `user.info`, choose **Manual** (dual-handle slider + presets `800–1000` to `1800–2000`) or **Auto** (`currentRating + offsetMin` to `+ offsetMax`), and preview how many unsolved problems are available.
- **Daily Problem Generator**: Generates a persistent daily set spread across warm-up, core, stretch, and weak-tag slots, with up to 2 rerolls/day, tag spoiler toggle (hidden by default), and countdown to local day reset.
- **Auto-Tracking, Streaks & 365-Day Heatmap**: Syncs `user.status` manually or automatically (every 10 minutes + on tab focus), tracks time taken and attempts, computes current/longest streaks, weekly goal progress, and renders a Monday-start 365-day heatmap.
- **XP, Levels, Gems, Achievements & Shop**: Earn XP (with hidden-tag, first-try, full-day, and streak bonuses) and Gems, unlock 24 achievements (including secret badges), and buy/use inventory Streak Freezes (with optional auto-use).
- **Spreadsheet Sheet View & Revisit Queue**: Filterable, sortable, paginated history of all assigned problems with inline auto-saving notes, CSV export (UTF-8 BOM), and an auto-populated Revisit queue.
- **Weekly Summary, Upcoming Contests & PWA**: 7-day comparison report with PDF/print export, upcoming Codeforces contests with 1-hour browser reminders, light/dark theme toggle, keyboard shortcuts (`?`), and offline-friendly PWA shell.

> **Screenshots**
> - `[Screenshot placeholder: Dashboard & Daily Problems]`
> - `[Screenshot placeholder: 365-Day Heatmap & Streaks]`
> - `[Screenshot placeholder: Sheet View & Revisit Queue]`

---

## Folder Structure

```text
cf-daily/
├── .env.example              # Environment variable template
├── package.json              # Root scripts (dev, build)
├── client/                   # React + Vite + Tailwind CSS frontend
│   ├── public/               # PWA manifest, icon, service worker
│   └── src/
│       ├── api/              # Fetch client for /api endpoints
│       ├── components/       # Dashboard, Sheet, Revisit, WeeklySummary, Settings, Shop, Achievements
│       └── utils/            # CF rank colors, theme, browser notifications
└── server/                   # Node.js + Express + SQLite backend
    ├── config/
    │   ├── rewards.js        # XP formulas, level curve, gem prices/rewards
    │   └── achievements.js   # Achievement definitions & unlock conditions
    ├── src/
    │   ├── cfClient.js       # Rate-limited (~2.1s) & cached Codeforces API client
    │   ├── db.js             # SQLite schema & safe migrations (node:sqlite)
    │   ├── dailyService.js   # Range-aware daily problem generator & rerolls
    │   ├── syncService.js    # Submission sync engine
    │   ├── streakService.js  # Streak calculation, heatmap, freeze inventory
    │   ├── rewardService.js  # Idempotent XP/gem ledger & achievement evaluator
    │   ├── sheetService.js   # Sheet filtering, sorting, pagination, CSV export
    │   ├── revisitService.js # Auto & manual revisit queue
    │   ├── summaryService.js # Weekly summary & coach recommendations
    │   ├── dataService.js    # JSON backup export/import & progress reset
    │   ├── backupService.js  # Automatic daily SQLite backup (keeps last 7)
    │   └── routes/api.js     # Express REST API
    └── tests/                # Node built-in test runner suites
```

---

## Setup & Running Locally

### Prerequisites
- **Node.js v22+** (built-in `node:sqlite` is used; verified on Node v25.2.1)
- **npm**

### 1. Install Dependencies
```bash
npm install
npm install --prefix server
npm install --prefix client
```

### 2. Configure Environment
Copy `.env.example` to `.env` and adjust if needed:
```bash
cp .env.example .env
```

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3001` | Backend Express port |
| `NODE_ENV` | `development` | Set to `production` to serve `client/dist` from Express |
| `DB_PATH` | `./server/data/cf_daily.sqlite` (repo-root-relative) | SQLite database file path. Relative paths resolve against the **repo root**, so every launch style (repo root, `npm --prefix server`, Render) uses the same file — no more accidental second, empty database |
| `BACKUP_DIR` | `./server/backups` | Daily SQLite backup directory (last 7 kept), also repo-root-relative |
| `CF_API_BASE` | `https://codeforces.com/api` | Official Codeforces API base URL |
| `CF_MIN_INTERVAL_MS` | `2100` | Minimum delay between Codeforces API requests |
| `CORS_ORIGIN` | `http://localhost:5173` | Allowed frontend origin(s) |
| `RATE_LIMIT_MAX` | `120` | Max `/api` requests per minute per client |

### 3. Run in Development
```bash
npm run dev
```
- Frontend: `http://localhost:5173`
- Backend: `http://localhost:3001`

### 4. Build & Run in Production (Single-Server)
```bash
npm run build
NODE_ENV=production npm start --prefix server
```

---

## Tuning XP, Gems & Achievements

All reward values live in two config files:
- **`server/config/rewards.js`**:
  - `XP_CONFIG`: base XP (`round(rating / 10)`), hidden-tag bonus (`+10%`), first-try bonus (`+15%`), full-day bonus (`+50 XP`), revisit completion (`+20 XP`), streak multiplier (`+2%/day`, cap `+30%`).
  - `cumulativeXpForLevel(level)`: `100 * (level - 1)^1.5` curve and `LEVEL_TITLES`.
  - `GEM_CONFIG`: gem rewards (`+10` full day, `+25` level up, `+20` per 7-day streak) and Streak Freeze shop price (`50` gems, max `3` held).
- **`server/config/achievements.js`**:
  - Add or edit entries with `{ id, name, description, icon, xpReward, gemReward, secret, target, getProgress, check }`.

---

## How the Daily Problem Generator Works

1. Filters `problemset.problems` (cached 24h) to `[minRating, maxRating]`, excluding problems solved/attempted in `user.status`, previously assigned problems, avoided tags, and problems with `< 50` solves.
2. Spreads slots across the range (e.g., for 4 problems: 1 warm-up near the low end, 2 core near the middle, 1 stretch near the high end; if `min === max`, all at that rating).
3. Reserves 1 slot for your weakest tag (lowest solve ratio) when you have `>= 30` solved problems on Codeforces.
4. Warns you instead of failing silently if the filtered pool is smaller than your daily goal.

---

## Running Tests

```bash
npm test --prefix server
```
Covers daily generation & persistence, sync & streak/timezone boundaries, XP/gems/achievements/shop ledger idempotency, sheet filtering/sorting/pagination/CSV escaping, revisit rules, weekly summary, and JSON backup/restore.

---

## Deployment Guide (Free Hosting)

- **Option A — Single Server (Render / Railway)**:
  1. Build command: `npm install && npm install --prefix server && npm install --prefix client && npm run build`
  2. Start command: `NODE_ENV=production node server/src/index.js` (run from the repo root)
  3. **Important**: SQLite stores data on disk (`DB_PATH`, repo-root-relative by default). On **Render's free plan** the container filesystem survives restarts and sleeps, but is **wiped on every redeploy** — keep using the JSON backup (`Settings → Data → Export`) as an off-machine copy, or move to a paid service and attach a **persistent disk** (~$0.25/GB/month, free services can't have one), then point `DB_PATH`/`BACKUP_DIR` at the mount. On **Railway**, attach a **Volume** and do the same.
- **Option B — Split Hosting (Vercel/Netlify for `client/` + Render/Railway for `server/`)**:
  - Set `CORS_ORIGIN` on the backend to your Vercel/Netlify URL and proxy `/api` requests to the backend.

---

## Known Limitations

- **Browser Notifications**: Browser `Notification` API reminders (daily reminder, streak-at-risk, 1h contest alert) only fire while the app tab or installed PWA is open/running. Full background push notifications when the app is completely closed would require a Web Push server (`VAPID` keys) and email reminders would require an SMTP service (left out to keep setup zero-config).

---

## Troubleshooting

- **Invalid handle error**: Verify your handle spelling on `codeforces.com/profile/<handle>`. Codeforces API requires exact existing handles.
- **Rate limit (`503` / `429`)**: The backend queues CF API calls at `~2.1s` intervals and caches responses. Wait a few seconds and retry if Codeforces is under heavy contest load.
- **Empty range warning**: Widen `[minRating, maxRating]` or remove restrictive preferred/avoided tags in **Settings → Generation**, then click **Regenerate Unsolved**.
- **Sync not updating**: Ensure you are online (check the offline banner) and that your `OK` submission was made **after** the problem's `assigned_at` timestamp.
