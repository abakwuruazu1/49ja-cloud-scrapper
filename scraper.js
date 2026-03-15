'use strict';
const EventEmitter = require('events');

const GAME_URL = 'https://logigames.bet9ja.com/Games/Launcher?gameId=11000&provider=0&pff=1&skin=201';
const RELOAD_MS = 35000;

function sig(balls) { return [...balls].sort((a,b)=>a-b).join(','); }
function isValid(b) {
  return Array.isArray(b) && b.length === 6 && b.every(x => Number.isInteger(x) && x >= 1 && x <= 49);
}

function extract(data) {
  if (!data || typeof data !== 'object') return null;
  if (Array.isArray(data)) {
    const n = data.map(x=>parseInt(x)).filter(x=>x>=1&&x<=49);
    if (n.length === 6) return n;
  }
  const flat = ['balls','numbers','drawn','draw','result','results','winningNumbers',
    'winning_numbers','drawnNumbers','drawn_numbers','drawBalls','Numbers','WinningNumbers',
    'Balls','DrawNumbers','ball_numbers','draw_numbers','winning','selection','picks'];
  for (const k of flat) {
    if (Array.isArray(data[k]) && data[k].length >= 5) {
      const n = data[k].map(x => typeof x === 'object'
        ? parseInt(x.number||x.value||x.ball||x.num||0) : parseInt(x))
        .filter(x => x >= 1 && x <= 49);
      if (n.length === 6) return n;
    }
  }
  for (const w of ['data','result','draw','game','current','latest','last','response','payload']) {
    if (data[w] && typeof data[w] === 'object' && !Array.isArray(data[w])) {
      const f = extract(data[w]); if (f) return f;
    }
  }
  for (const k of ['draws','results','history','items','records','entries','events']) {
    if (Array.isArray(data[k]) && data[k].length > 0) {
      const f = extract(data[k][0]); if (f) return f;
    }
  }
  return null;
}

function extractId(data) {
  if (!data || typeof data !== 'object') return null;
  const keys = ['drawId','draw_id','id','Id','DrawId','gameId','game_id','roundId',
    'round_id','eventId','event_id','drawNumber','draw_number','DrawNumber','sequenceId'];
  for (const k of keys) {
    const v = data[k];
    if (v != null && String(v).length >= 3) return String(v);
  }
  for (const w of ['data','result','draw','game']) {
    if (data[w] && typeof data[w] === 'object') {
      const id = extractId(data[w]); if (id) return id;
    }
  }
  return null;
}

class Scraper extends EventEmitter {
  constructor(db) {
    super();
    this.db = db;
    this.browser = null;
    this.page = null;
    this.running = false;
    this.capturedSigs = new Set();
    this.capturedIds  = new Set();
    this.totalCaptures = 0;
    this.lastCapture = null;
    this.errors = 0;
    this.reloadCount = 0;
    this.status = 'idle';
  }

  async launch() {
    try {
      const puppeteer = require('puppeteer-core');

      // Find chromium — works on Railway nixpacks, Render, local Linux/Mac
      const { execSync } = require('child_process');
      let chromePath;
      const candidates = [
        process.env.CHROMIUM_PATH,
        process.env.CHROME_PATH,
        '/nix/store/chromium/bin/chromium',  // Railway nixpacks path
      ];
      // Try which chromium / google-chrome
      for (const cmd of ['chromium','chromium-browser','google-chrome','google-chrome-stable']) {
        try {
          const p = execSync(`which ${cmd} 2>/dev/null`).toString().trim();
          if (p) { candidates.push(p); break; }
        } catch(e) {}
      }
      // Also try nix store glob
      try {
        const nixPath = execSync('ls /nix/store/*/bin/chromium 2>/dev/null | head -1').toString().trim();
        if (nixPath) candidates.push(nixPath);
      } catch(e) {}

      const fs = require('fs');
      chromePath = candidates.find(p => p && fs.existsSync(p));
      if (!chromePath) throw new Error('Chromium not found. Set CHROMIUM_PATH env var.');

      console.log('[Scraper] Using chromium at:', chromePath);

      this.browser = await puppeteer.launch({
        executablePath: chromePath,
        headless: true,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-gpu',
          '--disable-web-security',
          '--disable-features=IsolateOrigins,site-per-process',
          '--window-size=1280,800',
          '--single-process',
        ],
      });

      this.page = await this.browser.newPage();
      await this.page.setViewport({ width: 1280, height: 800 });

      // Block heavy resources to save memory
      await this.page.setRequestInterception(true);
      this.page.on('request', req => {
        const rt = req.resourceType();
        if (['image','font','stylesheet','media'].includes(rt)) req.abort();
        else req.continue();
      });

      // Intercept JSON responses
      this.page.on('response', async resp => {
        try {
          const ct = resp.headers()['content-type'] || '';
          if (!ct.includes('json') && !ct.includes('text/plain')) return;
          const text = await resp.text().catch(() => '');
          if (!text || (text[0] !== '{' && text[0] !== '[')) return;
          const data = JSON.parse(text);
          const balls = extract(data);
          if (balls) this._save(balls, extractId(data), 'api');
        } catch(e) {}
      });

      // Intercept WebSocket
      const client = await this.page.createCDPSession();
      await client.send('Network.enable');
      client.on('Network.webSocketFrameReceived', ({ response }) => {
        try {
          const d = response.payloadData;
          if (!d || (d[0] !== '{' && d[0] !== '[')) return;
          const data = JSON.parse(d);
          const balls = extract(data);
          if (balls) this._save(balls, extractId(data), 'ws');
        } catch(e) {}
      });

      this.running = true;
      this.status = 'running';
      console.log('[Scraper] Browser ready. Starting capture loop...');
      this._loop();
    } catch(e) {
      this.status = 'error';
      this.errors++;
      console.error('[Scraper] Launch failed:', e.message);
      setTimeout(() => this.launch(), 30000);
    }
  }

  async _loop() {
    if (!this.running) return;
    try {
      // Load dedup cache from DB on first run
      if (this.capturedSigs.size === 0) {
        this.db.getAll().forEach(d => {
          if (d.balls) this.capturedSigs.add(sig(d.balls));
          if (d.draw_id) this.capturedIds.add(String(d.draw_id));
        });
        console.log(`[Scraper] Dedup cache loaded: ${this.capturedSigs.size} entries`);
      }

      this.reloadCount++;
      this.status = 'loading';
      console.log(`[Scraper] Reload #${this.reloadCount}...`);

      await this.page.goto(GAME_URL, { waitUntil: 'networkidle2', timeout: 30000 });

      // DOM scan after load
      await this._domScan();
      this.status = 'watching';
    } catch(e) {
      this.errors++;
      this.status = 'reload-error';
      console.error('[Scraper] Loop error:', e.message);
    }
    setTimeout(() => this._loop(), RELOAD_MS);
  }

  async _domScan() {
    try {
      const balls = await this.page.evaluate(() => {
        const sels = ['.draw-result-numbers .number','.result-numbers span',
          '.drawn-numbers span','.balls span','.numbers span',
          '[class*="result"][class*="number"] span','td.number','td.ball'];
        for (const s of sels) {
          const els = [...document.querySelectorAll(s)];
          if (els.length >= 6) {
            const nums = [];
            for (const e of els) {
              const n = parseInt(e.textContent.replace(/\D/g,''));
              if (n >= 1 && n <= 49) nums.push(n);
              if (nums.length === 6) break;
            }
            if (nums.length === 6) return nums;
          }
        }
        return null;
      });
      if (balls) this._save(balls, null, 'dom');
    } catch(e) {}
  }

  _save(balls, drawId, src) {
    if (!isValid(balls)) return;
    const s = sig(balls);
    const idStr = drawId ? String(drawId) : null;
    if (this.capturedSigs.has(s)) return;
    if (idStr && this.capturedIds.has(idStr)) return;
    this.capturedSigs.add(s);
    if (idStr) this.capturedIds.add(idStr);
    const entry = { draw_id: idStr, balls, captured_at: Date.now(), src };
    this.db.save(entry);
    this.totalCaptures++;
    this.lastCapture = entry;
    console.log(`[Scraper] ✓ #${idStr||'?'} ${balls.join(' ')} [${src}] total=${this.totalCaptures}`);
    this.emit('draw', entry);
  }

  getStats() {
    return {
      status: this.status, totalCaptures: this.totalCaptures,
      reloadCount: this.reloadCount, errors: this.errors,
      lastCapture: this.lastCapture, uptime: Math.floor(process.uptime()),
    };
  }
}

module.exports = Scraper;
