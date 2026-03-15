# 49JA Draw Scraper — Cloud Deployment Guide

A headless browser that auto-captures 49ja draw results 24/7 and serves
a web dashboard + CSV/Excel export. No Chrome needed on your device.

---

## Option 1: Railway (Recommended — Free)

1. Create account at https://railway.app (free, no credit card)
2. Click **New Project → Deploy from GitHub repo**
   - Or use the Railway CLI: `npm i -g @railway/cli && railway up`
3. Set environment variable: `PORT=3000`
4. Railway gives you a URL like `https://49ja-xxxx.railway.app`
5. That URL shows your live dashboard — accessible from any browser, phone, or PC

**Railway free tier:** 500 hours/month (enough for ~21 days continuous run)
Upgrade to $5/month for unlimited uptime.

---

## Option 2: Render (Free)

1. Create account at https://render.com
2. New → Web Service → Connect your GitHub repo
3. Build command: `npm install`
4. Start command: `node server.js`
5. Free tier sleeps after 15min inactivity — use uptimerobot.com (free) to ping it every 5 min

---

## Option 3: Fly.io (Free)

1. Install flyctl: `curl -L https://fly.io/install.sh | sh`
2. `fly auth login`
3. `fly launch` (in this folder)
4. `fly deploy`

---

## Option 4: Run locally (never closes)

Install Node.js (https://nodejs.org), then:
```bash
npm install
npm start
```
Open http://localhost:3000

Keep the terminal open (or use `pm2 start server.js` to run as a background service)

---

## Dashboard features

- Live capture count, uptime, status
- Last 200 draws shown with colour-coded balls, winner, sum, range
- **Export CSV** — opens directly in Excel
- **Export JSON** — raw data for other uses
- Auto-refreshes every 10 seconds
- API endpoint: `/api/draws` (JSON, last 1000 draws)

---

## How it works

1. Launches headless Chrome on the server
2. Loads `logigames.bet9ja.com/Games/Launcher?gameId=11000...` every 35 seconds
3. Intercepts every network request/response the game makes
4. Extracts 6-ball draw results from API responses and WebSocket frames
5. Saves to `draws.json` — persists between restarts
6. Deduplicates by both ball signature AND draw ID

