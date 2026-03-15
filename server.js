// server.js — Express web server + scraper runner
'use strict';

const express = require('express');
const db      = require('./db');
const Scraper = require('./scraper');

const app  = express();
const PORT = process.env.PORT || 3000;
const scraper = new Scraper(db);

// ── Start the scraper ─────────────────────────────────────────────────────────
scraper.launch();
scraper.on('draw', d => {
  console.log(`[Server] New draw saved: ${(d.balls||[]).join(' ')}`);
});

// ── Colour map helpers ────────────────────────────────────────────────────────
const CM = {};
for (let b = 1; b <= 49; b++) CM[b] = ((b-1)%3===0)?'RED':((b-1)%3===1)?'BLUE':'GREEN';
CM[49] = 'YELLOW';
const HEX = {RED:'#ff3b5c',GREEN:'#00e676',BLUE:'#3d8aff',YELLOW:'#ffd600',NONE:'#9ca3af'};
function winner(balls) {
  const cc={RED:0,GREEN:0,BLUE:0};
  (balls||[]).forEach(b=>{if(cc[CM[b]]!==undefined)cc[CM[b]]++;});
  if(cc.RED>=3)return'RED';if(cc.GREEN>=3)return'GREEN';if(cc.BLUE>=3)return'BLUE';return'NONE';
}
function rng(s){return s>=152?'HI':s<=148?'LO':'MID';}
function rngColor(r){return r==='HI'?'#ff9100':r==='MID'?'#ffe600':'#3d8aff';}

// ── Routes ────────────────────────────────────────────────────────────────────

// Dashboard UI
app.get('/', (req, res) => {
  const draws   = db.getAll();
  const stats   = scraper.getStats();
  const today   = new Date(); today.setHours(0,0,0,0);
  const todayCt = draws.filter(d => d.captured_at >= today.getTime()).length;
  const last    = draws[draws.length - 1];

  const rows = draws.slice().reverse().slice(0, 200).map((d, i) => {
    const b    = d.balls || [];
    const w    = winner(b);
    const s    = b.reduce((a,x)=>a+x, 0);
    const r    = rng(s);
    const time = new Date(d.captured_at).toLocaleTimeString('en-NG',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
    const date = new Date(d.captured_at).toLocaleDateString('en-GB');
    const balls = b.map(x =>
      `<div style="background:${HEX[CM[x]]||'#6b7290'};width:26px;height:26px;border-radius:50%;
       display:inline-flex;align-items:center;justify-content:center;font-size:9px;font-weight:700;color:#fff;margin:1px">${x}</div>`
    ).join('');
    return `<tr style="border-bottom:1px solid #1a1d2e">
      <td style="padding:6px 8px;font-family:monospace;font-size:11px;color:#6b7290">${draws.length - i}</td>
      <td style="padding:6px 8px;font-family:monospace;font-size:11px;color:#7c4dff">${d.draw_id||'—'}</td>
      <td style="padding:6px 8px;font-size:11px;color:#6b7290">${date}</td>
      <td style="padding:6px 8px;font-size:11px;color:#6b7290">${time}</td>
      <td style="padding:4px 8px">${balls}</td>
      <td style="padding:6px 8px;font-weight:700;font-size:12px;color:${HEX[w]||'#9ca3af'}">${w}</td>
      <td style="padding:6px 8px;font-family:monospace;font-size:11px;color:${rngColor(r)};font-weight:700">${s} (${r})</td>
      <td style="padding:6px 8px;font-size:10px;color:#3a3d55">${d.src||''}</td>
    </tr>`;
  }).join('');

  const statusColor = stats.status === 'watching' ? '#00e676' : stats.status.includes('error') ? '#ff3b5c' : '#ffd600';
  const uptimeMin   = Math.floor(stats.uptime / 60);

  res.send(`<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>49JA Draw Scraper</title>
<meta http-equiv="refresh" content="10">
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Segoe UI',sans-serif;background:#07080f;color:#eef0f8;font-size:14px}
.hdr{background:#12152a;padding:16px 24px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #ffffff14}
.logo{font-size:20px;font-weight:800;letter-spacing:1px}
.logo em{color:#7c4dff;font-style:normal}
.pill{font-size:11px;padding:4px 12px;border-radius:20px;font-weight:700}
.sg{display:flex;gap:16px;padding:16px 24px;border-bottom:1px solid #ffffff10;flex-wrap:wrap}
.sc{background:#12152a;border-radius:10px;padding:14px 18px;min-width:120px;text-align:center;border:1px solid #ffffff0e}
.sn{font-size:26px;font-weight:800;color:#7c4dff;line-height:1}
.sl{font-size:10px;color:#6b7290;font-weight:700;text-transform:uppercase;letter-spacing:.8px;margin-top:4px}
.btns{padding:14px 24px;display:flex;gap:10px;flex-wrap:wrap;border-bottom:1px solid #ffffff10}
.btn{padding:9px 20px;border:none;border-radius:7px;font-size:12px;font-weight:700;cursor:pointer;letter-spacing:.5px;text-decoration:none;display:inline-block}
.bg{background:#217346;color:#fff}.bb{background:#1a5ba6;color:#fff}
table{width:100%;border-collapse:collapse}
th{background:#12152a;padding:8px;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.8px;color:#6b7290;text-align:left}
tr:hover{background:#0d0f1c10}
.wrap{padding:0 24px 24px;overflow-x:auto}
</style>
</head>
<body>
<div class="hdr">
  <div class="logo"><em>49</em>JA Draw Scraper</div>
  <div>
    <span class="pill" style="background:${statusColor}25;color:${statusColor}">
      ${stats.status.toUpperCase()}
    </span>
    <span style="font-size:10px;color:#6b7290;margin-left:10px">Auto-refreshes every 10s</span>
  </div>
</div>
<div class="sg">
  <div class="sc"><div class="sn">${draws.length}</div><div class="sl">Total Draws</div></div>
  <div class="sc"><div class="sn">${todayCt}</div><div class="sl">Today</div></div>
  <div class="sc"><div class="sn" style="color:${last?HEX[winner(last.balls)]:'#7c4dff'};font-size:16px">${last?winner(last.balls):'—'}</div><div class="sl">Last Winner</div></div>
  <div class="sc"><div class="sn" style="font-size:16px">${stats.reloadCount}</div><div class="sl">Reloads</div></div>
  <div class="sc"><div class="sn" style="font-size:16px">${uptimeMin}m</div><div class="sl">Uptime</div></div>
  <div class="sc"><div class="sn" style="font-size:16px;color:${stats.errors>0?'#ff3b5c':'#00e676'}">${stats.errors}</div><div class="sl">Errors</div></div>
</div>
<div class="btns">
  <a class="btn bg" href="/export/csv">⬇ Export CSV</a>
  <a class="btn bb" href="/export/json">⬇ Export JSON</a>
  <a class="btn" style="background:#7c4dff;color:#fff" href="/api/draws" target="_blank">API JSON</a>
  <a class="btn" style="background:#2c2c2c;color:#eef0f8" href="/api/stats" target="_blank">Stats</a>
</div>
<div class="wrap">
  <table>
    <thead><tr>
      <th>#</th><th>Draw ID</th><th>Date</th><th>Time</th><th>Balls</th>
      <th>Winner</th><th>Sum / Range</th><th>Source</th>
    </tr></thead>
    <tbody>${rows || '<tr><td colspan="8" style="text-align:center;padding:40px;color:#6b7290">No draws captured yet — scraper is loading the game...</td></tr>'}</tbody>
  </table>
</div>
</body>
</html>`);
});

// CSV export
app.get('/export/csv', (req, res) => {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="49ja_draws_${Date.now()}.csv"`);
  res.send(db.toCSV());
});

// JSON export
app.get('/export/json', (req, res) => {
  res.setHeader('Content-Disposition', `attachment; filename="49ja_draws_${Date.now()}.json"`);
  res.json(db.getAll());
});

// API endpoints
app.get('/api/draws', (req, res) => {
  const limit = parseInt(req.query.limit) || 1000;
  const draws = db.getAll().slice(-limit);
  res.json({ count: draws.length, draws });
});

app.get('/api/latest', (req, res) => {
  const all = db.getAll();
  res.json(all[all.length - 1] || null);
});

app.get('/api/stats', (req, res) => {
  res.json({ ...scraper.getStats(), totalStored: db.count() });
});

// Health check for cloud platforms
app.get('/health', (req, res) => res.json({ ok: true, ts: Date.now() }));

// ── Start server ──────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`[Server] 49JA Draw Scraper running on port ${PORT}`);
  console.log(`[Server] Dashboard: http://localhost:${PORT}`);
});
