'use strict';
// Smudge Club server: serves /public and runs every room in memory.
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const { WebSocketServer } = require('ws');
const WORDS = require('./words');
const test = require('./testroom');
const PIN = String(process.env.DEV_PIN || require('./config').devPin || '');

const PORT = process.env.PORT || 3000;
const MAX_PLAYERS = 12;
const CHOOSE_MS = 15000, REVEAL_MS = 6000, DRAWER_AWAY_MS = 15000;
const SEAT_MS = { lobby: 300000, game: 120000 };   // how long an absent player keeps their seat
const MAX_POINTS = 80000, MAX_OPS = 2500;           // per drawing

// ---------- static files ----------
const PUB = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const files = new Map(fs.readdirSync(PUB).map(f => ['/' + f, f]));
files.set('/', 'index.html');
const server = http.createServer((req, res) => {
  const f = files.get(req.url.split('?')[0]);
  if (!f) { res.writeHead(404); return res.end('Not found'); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': f.endsWith('.woff2') ? 'max-age=31536000' : 'no-cache' });
  fs.createReadStream(path.join(PUB, f)).pipe(res);
});

// ---------- helpers ----------
const rooms = new Map();
const rnd = n => crypto.randomInt(n);
const int = (v, lo, hi, d) => Number.isFinite(+v) ? Math.min(hi, Math.max(lo, Math.round(+v))) : d;
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]/gu, '');
const isLetter = c => /[\p{L}\p{N}]/u.test(c);
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]; row[0] = i;
    for (let j = 1; j <= b.length; j++) { const t = row[j]; row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] !== b[j - 1])); prev = t; }
  }
  return row[b.length];
}
const isClose = (g, w) => w.length >= 4 && Math.abs(g.length - w.length) <= 2 && distance(g, w) <= (w.length >= 8 ? 2 : 1);
const send = (p, m) => { if (p.ws && p.ws.readyState === 1) p.ws.send(JSON.stringify(m)); };

class Room {
  constructor(code) {
    this.code = code; this.players = []; this.host = null; this.phase = 'lobby';
    this.settings = { rounds: 3, time: 80, choices: 3, hints: 2, difficulty: 2, adapt: true, custom: '', customOnly: false };
    this.round = 0; this.ops = []; this.points = 0; this.gallery = []; this.emptySince = Date.now();
    this.decks = {}; this.level = 2; this.tier = 0; this.shift = 0; this.resetTurn();
  }
  resetTurn() { this.drawer = null; this.word = null; this.choices = []; this.shown = new Set(); this.guessed = new Map(); this.votes = {}; this.gains = {}; this.why = ''; this.likes = 0; }
  on() { return this.players.filter(p => p.ws); }
  humans() { return this.on().filter(p => !p.bot); }
  get(id) { return this.players.find(p => p.id === id); }
  all(m, except) { const s = JSON.stringify(m); for (const p of this.players) if (p !== except && p.ws && p.ws.readyState === 1) p.ws.send(s); }
  note(text, kind = 'info') { this.all({ t: 'chat', kind, text }); }
  phaseTo(phase, ms, next) {
    clearTimeout(this.timer); (this.hintTimers || []).forEach(clearTimeout); this.hintTimers = [];
    this.phase = phase; this.dur = ms || 0; this.ends = ms ? Date.now() + ms : 0; this.next = ms ? next : null; this.held = ms || 0;
    if (ms && !(this.dev && this.dev.frozen)) this.timer = setTimeout(next, ms);
  }
  left() { return !this.ends ? 0 : this.dev && this.dev.frozen ? this.held : Math.max(0, this.ends - Date.now()); }
  freeze(on) { // test rooms only
    if (on) { this.held = this.left(); clearTimeout(this.timer); }
    else if (this.next) { this.ends = Date.now() + this.held; this.timer = setTimeout(this.next, this.held); }
    this.dev.frozen = on;
  }
  knows(p) { return p.id === this.drawer || this.guessed.has(p.id) || this.phase === 'reveal'; }
  mask() { return this.word ? [...this.word].map((c, i) => !isLetter(c) || this.shown.has(i) ? c : '_').join('') : ''; }
  push() {
    const base = {
      t: 'state', code: this.code, host: this.host, phase: this.phase, round: this.round, settings: this.settings,
      drawer: this.drawer, mask: this.mask(), dur: this.dur, left: this.left(), why: this.why, tier: this.tier, canVote: this.phase === 'reveal' && this.adapting(), likes: this.likes,
      players: this.players.map(p => ({ id: p.id, name: p.name, hue: p.hue, on: !!p.ws, score: p.score, got: this.guessed.has(p.id), gain: this.gains[p.id] || 0 })),
    };
    if (this.dev) base.dev = { ...this.dev, word: this.word, level: Math.round(this.level * 100) / 100, count: this.players.filter(p => p.bot).length };
    for (const p of this.on()) send(p, { ...base, you: p.id, vote: this.votes[p.id] || 0,
      word: this.word && this.knows(p) ? this.word : null,
      choices: this.phase === 'choosing' && p.id === this.drawer ? this.choices : null });
  }

  // ---------- game flow ----------
  start() {
    if (this.on().length < 2) return;
    this.players.forEach(p => { p.score = 0; p.drew = 0; p.liked = ''; });
    this.gallery = []; this.round = 1; this.level = this.settings.difficulty; this.tier = 0; this.shift = 0; delete this.decks.custom;
    this.nextTurn();
  }
  pull(key, words) { // each list is dealt like a deck of cards, so words don't repeat until it runs out
    if (!this.decks[key] || !this.decks[key].length) this.decks[key] = shuffle([...words]);
    return this.decks[key].pop();
  }
  pickWords() {
    const s = this.settings, n = s.choices, out = [];
    const custom = [...new Set(s.custom.split(/[,\n]/).map(w => clean(w, 30)).filter(w => norm(w)))];
    if (this.customWas !== s.custom) { this.customWas = s.custom; delete this.decks.custom; }
    const only = s.customOnly && custom.length >= n;
    const low = Math.floor(this.level); // level 2.3 means mostly medium words, with a 30% chance of a hard turn
    this.tier = only ? 0 : Math.min(3, low + (rnd(1000) / 1000 < this.level - low ? 1 : 0));
    for (let tries = 0; out.length < n && tries < 200; tries++) {
      const mine = only || (custom.length && !(this.decks.custom && !this.decks.custom.length) && rnd(4) === 0); // mixed in: once each per game
      const w = mine ? this.pull('custom', custom) : this.pull(this.tier, [WORDS.easy, WORDS.medium, WORDS.hard][this.tier - 1]);
      if (!out.includes(w)) out.push(w);
    }
    return out;
  }
  divider() { const d = this.get(this.drawer); return { t: 'chat', kind: 'turn', text: `Round ${this.round} \u00b7 ${d ? d.name : 'Someone'} draws` }; }
  adapting() { return this.settings.adapt && this.tier > 0; }
  measure(others) { // 0 = nobody got it, 1 = everybody got it instantly
    if (!this.guessed.size && !this.ops.length) return 0; // nothing was drawn, so it says nothing about the word
    const ease = [...this.guessed.values()].reduce((a, left) => a + left, 0) / others;
    if (ease > 0.55) return 0.15 + (ease - 0.55) * 0.5;
    if (ease < 0.3) return -0.1 - (0.3 - ease) * 0.7;
    return 0;
  }
  adapt() {
    if (!this.adapting()) return;
    const v = Object.values(this.votes), vote = v.reduce((a, b) => a + b, 0) / Math.max(1, this.humans().length) * 0.5;
    const before = Math.round(this.level);
    this.level = Math.min(3, Math.max(1, this.level + this.shift + vote));
    const now = Math.round(this.level); this.shift = 0;
    if (now !== before) return (now > before ? 'Stepping it up: harder words from here.' : 'Easing off: simpler words from here.');
    return '';
  }
  nextTurn() {
    const shifted = this.adapt(); this.resetTurn(); this.ops = []; this.points = 0;
    if (this.on().length < 2) return this.toLobby('Not enough players left, so it\u2019s back to the lobby.');
    let d = this.on().find(p => p.drew < this.round);
    if (this.dev) d = test.drawer(this, d);
    if (!d) { this.round++; if (this.round > this.settings.rounds) return this.finish(); d = this.on().find(p => p.drew < this.round); }
    d.drew = this.round; this.drawer = d.id; this.choices = this.pickWords();
    this.all({ t: 'sync', ops: [] });
    this.all(this.divider()); if (shifted) this.note(shifted);
    this.phaseTo('choosing', CHOOSE_MS, () => this.choose(rnd(this.choices.length)));
    if (this.dev) test.act(this);
    this.push();
  }
  choose(i) {
    this.word = this.choices[i]; if (!this.word) return;
    const ms = this.settings.time * 1000;
    this.phaseTo('drawing', ms, () => this.endTurn('time'));
    const spots = shuffle([...this.word].map((c, k) => isLetter(c) ? k : -1).filter(k => k >= 0));
    const n = Math.min(this.settings.hints, Math.floor(spots.length / 2));
    for (let h = 0; h < n; h++) this.hintTimers.push(setTimeout(() => { this.shown.add(spots[h]); this.push(); }, ms * (0.4 + 0.5 * h / n)));
    if (this.dev) test.act(this);
    this.push();
  }
  guess(p, text) {
    if (this.phase !== 'drawing') return this.all({ t: 'chat', kind: 'say', from: p.id, name: p.name, text });
    if (this.knows(p)) { const m = { t: 'chat', kind: 'secret', from: p.id, name: p.name, text }; return this.on().filter(q => this.knows(q)).forEach(q => send(q, m)); }
    const g = norm(text), w = norm(this.word);
    if (g === w) {
      const frac = this.left() / this.dur;
      const pts = 50 + Math.round(20 * frac) * 10 + (this.guessed.size === 0 ? 50 : 0);
      this.guessed.set(p.id, frac); this.gains[p.id] = pts; p.score += pts;
      this.all({ t: 'chat', kind: 'got', from: p.id, name: p.name, text: 'got it!' });
      if (!this.checkDone()) this.push();
      return;
    }
    if (isClose(g, w)) return send(p, { t: 'chat', kind: 'close', text: `\u201c${text}\u201d is really close` }); // kept private so it isn't a free hint
    this.all({ t: 'chat', kind: 'say', from: p.id, name: p.name, text });
  }
  checkDone() {
    if (this.phase !== 'drawing') return false;
    const left = this.on().filter(p => p.id !== this.drawer && !this.guessed.has(p.id));
    if (left.length || !this.guessed.size) return false;
    this.endTurn('all'); return true;
  }
  endTurn(why) {
    const d = this.get(this.drawer), others = Math.max(1, this.players.filter(p => p.id !== this.drawer && (p.ws || this.guessed.has(p.id))).length);
    if (d && this.guessed.size && why !== 'left') {
      const sum = [...this.guessed.keys()].reduce((a, id) => a + (this.gains[id] || 0), 0);
      const pts = Math.round(sum / others * 0.8 / 10) * 10; this.gains[d.id] = pts; d.score += pts;
    }
    this.why = why; this.shot = null;
    this.shift = why === 'left' ? 0 : this.measure(others);
    if (this.ops.length) { this.shot = { id: this.gallery.length, name: d ? d.name : 'Someone', word: this.word, ops: this.ops, likes: this.likes }; this.gallery.push(this.shot); }
    this.note(`The word was \u201c${this.word}\u201d`);
    this.phaseTo('reveal', REVEAL_MS, () => this.nextTurn());
    this.push();
  }
  finish() {
    this.resetTurn(); this.phaseTo('over'); this.round = this.settings.rounds;
    this.all({ t: 'gallery', items: this.gallery }); this.push();
  }
  toLobby(msg) {
    this.resetTurn(); this.phaseTo('lobby'); this.round = 0; this.ops = []; this.players.forEach(p => { p.score = 0; });
    this.players = this.players.filter(p => p.ws || Date.now() - p.gone < 60000);
    this.push(); if (msg) this.all({ t: 'toast', text: msg });
  }

  // ---------- drawing ----------
  draw(p, m) {
    if (p.id !== this.drawer || this.phase !== 'drawing') return;
    const last = this.ops[this.ops.length - 1];
    const pts = a => { const o = []; if (Array.isArray(a)) for (let i = 0; i + 1 < a.length && i < 2000; i += 2) o.push(int(a[i], -200, 1200, 0), int(a[i + 1], -200, 1200, 0)); return o; };
    let out;
    if (m.k === 'u') { if (!last) return; this.ops.pop(); out = { k: 'u' }; }
    else if (this.ops.length >= MAX_OPS || this.points >= MAX_POINTS) return;
    else if (m.k === 's') { const q = pts(m.p); if (q.length < 2) return; out = { k: 's', c: int(m.c, 0, 17, 1), w: int(m.w, 0, 3, 1), p: q }; this.points += q.length; this.ops.push({ ...out, p: [...q] }); }
    else if (m.k === 'm') { if (!last || last.k !== 's') return; const q = pts(m.p); this.points += q.length; for (const v of q) last.p.push(v); out = { k: 'm', p: q }; }
    else if (m.k === 'e') { out = { k: 'e' }; }
    else if (m.k === 'f') { out = { k: 'f', c: int(m.c, 0, 17, 1), x: int(m.x, 0, 999, 0), y: int(m.y, 0, 999, 0) }; this.ops.push(out); }
    else if (m.k === 'c') { if (!last || last.k === 'c') return; out = { k: 'c' }; this.ops.push(out); }
    else return;
    this.all({ t: 'd', o: out }, p);
  }

  // ---------- people ----------
  drop(p, reason) {
    const i = this.players.indexOf(p); if (i < 0) return;
    this.players.splice(i, 1); clearTimeout(p.away);
    if (p.ws) { send(p, { t: 'bye', text: reason || '' }); const w = p.ws; p.ws = null; w.player = w.room = null; w.close(); }
    this.note(`${p.name} left`);
    this.fixHost();
    if (p.id === this.drawer && (this.phase === 'choosing' || this.phase === 'drawing')) this.phase === 'drawing' ? this.endTurn('left') : this.nextTurn();
    else if (!this.checkDone()) this.push();
  }
  fixHost() { const h = this.get(this.host); if (!h || !h.ws) { const n = this.humans()[0]; if (n) this.host = n.id; } }
  lost(p) {
    p.ws = null; p.gone = Date.now();
    if (!this.humans().length) this.emptySince = Date.now();
    if (p.id === this.drawer) p.away = setTimeout(() => { if (!p.ws && p.id === this.drawer) { if (this.phase === 'drawing') this.endTurn('left'); else if (this.phase === 'choosing') this.nextTurn(); } }, DRAWER_AWAY_MS);
    if (!this.checkDone()) this.push();
  }
}

function newCode() { const A = 'ABCDEFGHJKMNPQRSTUVWXYZ'; let c; do c = Array.from({ length: 4 }, () => A[rnd(A.length)]).join(''); while (rooms.has(c)); return c; }

// ---------- sockets ----------
const wss = new WebSocketServer({ server, maxPayload: 64 * 1024 });
wss.on('connection', ws => {
  ws.alive = true; ws.budget = 200;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  ws.on('close', () => { if (ws.player && ws.player.ws === ws) ws.room.lost(ws.player); });
  ws.on('message', raw => {
    if (--ws.budget < 0) return;
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    try { handle(ws, m); } catch (e) { console.error('message failed:', e); }
  });
});
const avatarOk = a => typeof a === 'string' && a.length < 30000 && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(a) ? a : '';

// ten wrong PINs locks test mode for five minutes, so it can't be guessed by trying them all
let wrong = 0, lockedUntil = 0;
function pinProblem(pin) {
  if (Date.now() < lockedUntil) return 'Too many wrong PINs. Try again in five minutes.';
  if (PIN && String(pin ?? '') === PIN) { wrong = 0; return ''; }
  if (++wrong >= 10) { wrong = 0; lockedUntil = Date.now() + 300000; }
  return 'That PIN isn\u2019t right.';
}

function handle(ws, m) {
  if (m.t === 'ping') return ws.send('{"t":"pong"}');
  if (m.t === 'join') {
    if (ws.player) return;
    let room; const refuse = text => ws.send(JSON.stringify({ t: 'err', text }));
    if (m.test && !(m.code && m.token)) { const bad = pinProblem(m.pin); if (bad) return refuse(bad); }
    if (m.code) {
      room = rooms.get(clean(m.code, 8).toUpperCase());
      if (room && room.dev && !m.test && !room.players.some(q => q.token && q.token === m.token)) room = null; // test rooms stay invisible
      if (!room) return ws.send(JSON.stringify({ t: 'err', text: 'That room doesn\u2019t exist any more. Check the code, or start a new one.' }));
    } else { if (rooms.size > 200) return; const code = newCode(); rooms.set(code, room = new Room(code));
      if (m.test) { room.dev = test.defaults(); for (let i = 0; i < 3; i++) test.addBot(room); } }
    let p = m.token && room.players.find(q => q.token === m.token);
    const back = !!p;
    if (!p && room.dev) { const bad = pinProblem(m.pin); if (bad) return refuse(bad); }
    if (!p) {
      if (room.players.length >= MAX_PLAYERS) return ws.send(JSON.stringify({ t: 'err', text: `That room is full (${MAX_PLAYERS} players).` }));
      let name = clean(m.name, 14) || 'Player', base = name, n = 2;
      while (room.players.some(q => q.name.toLowerCase() === name.toLowerCase())) name = `${base.slice(0, 12)} ${n++}`;
      const used = room.players.map(q => q.hue), hue = [...Array(MAX_PLAYERS).keys()].find(h => !used.includes(h)) || 0;
      p = { id: crypto.randomBytes(4).toString('hex'), token: crypto.randomBytes(16).toString('hex'), name, hue, score: 0, drew: Math.max(0, room.round - 1), avatar: avatarOk(m.avatar) };
      room.players.push(p);
    } else if (p.ws) { const old = p.ws; old.player = null; try { old.send('{"t":"bye","text":"You opened this game somewhere else."}'); } catch {} old.close(); }
    clearTimeout(p.away);
    p.ws = ws; ws.player = p; ws.room = room;
    if (!room.get(room.host)) room.host = p.id;
    send(p, { t: 'joined', code: room.code, id: p.id, token: p.token });
    room.players.forEach(q => send(p, { t: 'av', id: q.id, src: q.avatar }));
    if (!back) { room.all({ t: 'av', id: p.id, src: p.avatar }, p); room.note(`${p.name} joined`); }
    if (room.drawer) send(p, room.divider());
    send(p, { t: 'sync', ops: room.ops });
    if (room.phase === 'over') send(p, { t: 'gallery', items: room.gallery });
    return room.push();
  }
  const p = ws.player, r = ws.room; if (!p) return;
  const host = p.id === r.host;
  switch (m.t) {
    case 'd': if (m.o) r.draw(p, m.o); break;
    case 'say': { const s = clean(m.text, 80); if (s) r.guess(p, s); break; }
    case 'pick': if (r.phase === 'choosing' && p.id === r.drawer) r.choose(int(m.i, 0, r.choices.length - 1, 0)); break;
    case 'react': {
      const e = ['\u2764\uFE0F', '\uD83D\uDE02', '\uD83D\uDD25', '\uD83E\uDD28'][m.i];
      if (!e || p.id === r.drawer || !(r.phase === 'drawing' || r.phase === 'reveal') || Date.now() - (p.reacted || 0) < 250) break;
      p.reacted = Date.now();
      if (m.i === 0 && p.liked !== r.drawer + ':' + r.round) { p.liked = r.drawer + ':' + r.round; r.likes++; if (r.phase === 'reveal' && r.shot) r.shot.likes = r.likes; }
      r.all({ t: 'react', e }); break;
    }
    case 'vote': if (r.phase === 'reveal' && r.adapting()) { const v = m.v > 0 ? 1 : -1; if (r.votes[p.id] === v) delete r.votes[p.id]; else r.votes[p.id] = v; r.push(); } break;
    case 'set': if (host && r.phase === 'lobby' && m.s) {
      const s = r.settings;
      r.settings = { rounds: int(m.s.rounds, 1, 10, s.rounds), time: int(m.s.time, 20, 240, s.time), choices: int(m.s.choices, 1, 5, s.choices), hints: int(m.s.hints, 0, 5, s.hints), difficulty: int(m.s.difficulty, 1, 3, s.difficulty), adapt: !!m.s.adapt,
        custom: String(m.s.custom ?? '').slice(0, 5000), customOnly: !!m.s.customOnly };
      r.push();
    } break;
    case 'start': if (host && r.phase === 'lobby') r.start(); break;
    case 'again': if (host && r.phase === 'over') r.toLobby(); break;
    case 'kick': { const q = r.get(m.id); if (host && q && q !== p) r.drop(q, 'The host removed you from the room.'); break; }
    case 'dev': if (r.dev) test.command(r, p, m); break;
    case 'leave': r.drop(p); break;
  }
}

// ---------- housekeeping ----------
setInterval(() => { for (const ws of wss.clients) ws.budget = Math.min(200, ws.budget + 80); }, 1000);
setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.ping(); } }, 20000);
setInterval(() => {
  const now = Date.now();
  for (const r of rooms.values()) {
    if (!r.humans().length) { if (now - r.emptySince > 600000) { clearTimeout(r.timer); r.hintTimers?.forEach(clearTimeout); rooms.delete(r.code); } continue; }
    const h = r.get(r.host); if (!h || (!h.ws && now - h.gone > 45000)) { r.fixHost(); r.push(); }
    const keep = r.phase === 'lobby' || r.phase === 'over' ? SEAT_MS.lobby : SEAT_MS.game;
    for (const p of [...r.players]) if (!p.ws && now - p.gone > keep) r.drop(p);
  }
}, 10000);

server.listen(PORT, () => {
  console.log(`\nSmudge Club is running.\n  On this computer:      http://localhost:${PORT}`);
  for (const list of Object.values(os.networkInterfaces())) for (const n of list) if (n.family === 'IPv4' && !n.internal) console.log(`  Phones on same Wi-Fi:  http://${n.address}:${PORT}`);
  console.log('');
});
