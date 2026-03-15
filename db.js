// db.js — simple JSON file database (no external dependency)
'use strict';

const fs   = require('fs');
const path = require('path');

const DB_FILE = path.join(__dirname, 'draws.json');

class DB {
  constructor() {
    this._data = [];
    this._load();
  }

  _load() {
    try {
      if (fs.existsSync(DB_FILE)) {
        this._data = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      }
    } catch(e) { this._data = []; }
  }

  _write() {
    try { fs.writeFileSync(DB_FILE, JSON.stringify(this._data)); } catch(e) {}
  }

  save(entry) {
    this._data.push(entry);
    if (this._data.length > 10000) this._data.splice(0, this._data.length - 10000);
    this._write();
  }

  getAll() { return [...this._data]; }
  count()   { return this._data.length; }

  toCSV() {
    const CM = {};
    for (let b = 1; b <= 49; b++) CM[b] = ((b-1)%3===0)?'RED':((b-1)%3===1)?'BLUE':'GREEN';
    CM[49] = 'YELLOW';

    function winner(balls) {
      const cc = {RED:0,GREEN:0,BLUE:0};
      balls.forEach(b => { if(cc[CM[b]]) cc[CM[b]]++; });
      if(cc.RED>=3) return 'RED';
      if(cc.GREEN>=3) return 'GREEN';
      if(cc.BLUE>=3) return 'BLUE';
      return 'NONE';
    }
    function rng(s) { return s>=152?'HI':s<=148?'LO':'MID'; }

    const rows = ['\uFEFF#,Draw ID,Date,Time,Ball1,Ball2,Ball3,Ball4,Ball5,Ball6,C1,C2,C3,C4,C5,C6,Winner,Sum,Range'];
    this._data.forEach((d, i) => {
      const b = d.balls || [];
      const dt = new Date(d.captured_at);
      const date = dt.toLocaleDateString('en-GB');
      const time = dt.toLocaleTimeString('en-NG',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
      const cols = b.map(x => CM[x] || '?');
      const sum  = b.reduce((a,x)=>a+x, 0);
      rows.push([i+1, d.draw_id||'', date, time, ...b, ...cols, winner(b), sum, rng(sum)].join(','));
    });
    return rows.join('\r\n');
  }
}

module.exports = new DB();
