'use strict';
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const store = { get(k) { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
const seat = { get(c) { try { return sessionStorage.getItem('seat-' + c) || ''; } catch { return ''; } }, set(c, v) { try { sessionStorage.setItem('seat-' + c, v); } catch {} } };
const COLORS = ['#ffffff', '#c4c9c6', '#f04438', '#ff8a1f', '#ffd21f', '#34b24a', '#19b5c9', '#2d6be0', '#9b45d6',
                '#111111', '#6b726f', '#8c1c1c', '#b5541b', '#f7c9a0', '#12633a', '#0b4f6c', '#ff7fb2', '#6e4123'];
const SIZES = [7, 16, 34, 72];
const HUES = ['#ffc83d', '#ff8a9b', '#8fd3ff', '#a6e07a', '#c9a7ff', '#ffb27a', '#6fe0c6', '#ff9fe0', '#e6e08a', '#9fb4ff', '#f2b8a0', '#b9d6c4'];
const touch = matchMedia('(pointer:coarse)').matches;

let ws, S = null, avatars = {}, room = null, retry = 0, wantOut = false, ends = 0, joinMsg = null;
const isDrawer = () => S && S.drawer === S.you;

// ---------- keep the layout inside the visible area (above the phone keyboard) ----------
const vv = window.visualViewport; let tall = {};
function fit() {
  const h = Math.round(vv ? vv.height : innerHeight), key = innerWidth;
  const typing = document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName);
  if (!typing) tall[key] = h; else tall[key] = Math.max(tall[key] || 0, h);
  $('app').style.setProperty('--h', h + 'px');
  $('app').style.transform = vv && vv.offsetTop ? `translateY(${vv.offsetTop}px)` : '';
  document.body.classList.toggle('kb', !!(touch && typing && tall[key] - h > 120));
  $('feed').scrollTop = 1e9; fitWord();
}
if (vv) { vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit); }
addEventListener('resize', fit); document.addEventListener('focusin', fit); document.addEventListener('focusout', () => setTimeout(fit, 50));
document.addEventListener('gesturestart', e => e.preventDefault());   // no accidental pinch zoom on iPhone

// ---------- painting ----------
// Every phone paints on the same 1000x1000 sheet, so fills land identically for everyone.
const rgb = COLORS.map(c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)));
class Painter {
  constructor(canvas) { this.x = canvas.getContext('2d', { willReadFrequently: true }); this.ops = []; this.wipe(); }
  wipe() { this.x.fillStyle = '#fff'; this.x.fillRect(0, 0, 1000, 1000); }
  load(ops) { this.ops = ops.map(o => ({ ...o, p: o.p && [...o.p] })); this.redraw(); }
  redraw() {
    this.wipe();
    let from = 0; this.ops.forEach((o, i) => { if (o.k === 'c') from = i + 1; });
    for (const o of this.ops.slice(from)) { if (o.k === 'f') this.flood(o); else if (o.k === 's') { this.dot(o); this.seg(o, 1); this.tail(o); } }
  }
  apply(o) {
    const last = this.ops[this.ops.length - 1];
    if (o.k === 's') { const s = { ...o, p: [...o.p] }; this.ops.push(s); this.dot(s); this.seg(s, 1); }
    else if (o.k === 'm') { if (!last || last.k !== 's') return; const n = last.p.length / 2; last.p.push(...o.p); this.seg(last, n); }
    else if (o.k === 'e') { if (last && last.k === 's') this.tail(last); }
    else if (o.k === 'f') { this.ops.push(o); this.flood(o); }
    else if (o.k === 'c') { this.ops.push(o); this.wipe(); }
    else if (o.k === 'u') { this.ops.pop(); this.redraw(); }
  }
  pen(s) { const x = this.x; x.strokeStyle = x.fillStyle = COLORS[s.c]; x.lineWidth = SIZES[s.w]; x.lineCap = x.lineJoin = 'round'; }
  dot(s) { this.pen(s); this.x.beginPath(); this.x.arc(s.p[0], s.p[1], SIZES[s.w] / 2, 0, 7); this.x.fill(); }
  seg(s, i) { // smooth curve through midpoints, from point i onwards
    this.pen(s); const p = s.p, x = this.x;
    for (; i * 2 < p.length; i++) {
      const ax = p[i * 2 - 2], ay = p[i * 2 - 1], bx = p[i * 2], by = p[i * 2 + 1];
      const sx = i > 1 ? (p[i * 2 - 4] + ax) / 2 : ax, sy = i > 1 ? (p[i * 2 - 3] + ay) / 2 : ay;
      x.beginPath(); x.moveTo(sx, sy); x.quadraticCurveTo(ax, ay, (ax + bx) / 2, (ay + by) / 2); x.stroke();
    }
  }
  tail(s) { const p = s.p, n = p.length; if (n < 4) return; this.pen(s); this.x.beginPath(); this.x.moveTo((p[n - 4] + p[n - 2]) / 2, (p[n - 3] + p[n - 1]) / 2); this.x.lineTo(p[n - 2], p[n - 1]); this.x.stroke(); }
  flood({ x: X, y: Y, c }) {
    const W = 1000, img = this.x.getImageData(0, 0, W, W), d = new Uint32Array(img.data.buffer), b = img.data;
    const [r, g, bl] = rgb[c], px = (255 << 24 | bl << 16 | g << 8 | r) >>> 0, at = (Y * W + X) * 4, R = b[at], G = b[at + 1], B = b[at + 2];
    if (d[Y * W + X] === px) return;
    const hit = new Uint8Array(W * W), ok = i => !hit[i] && Math.abs(b[i * 4] - R) + Math.abs(b[i * 4 + 1] - G) + Math.abs(b[i * 4 + 2] - B) < 110;
    const stack = [Y * W + X];
    while (stack.length) {
      let i = stack.pop(); if (!ok(i)) continue;
      const row = i - i % W; let l = i, e = i;
      while (l > row && ok(l - 1)) l--; while (e < row + W - 1 && ok(e + 1)) e++;
      let up = false, dn = false;
      for (let k = l; k <= e; k++) {
        hit[k] = 1;
        if (k >= W) { const o = ok(k - W); if (o && !up) stack.push(k - W); up = o; }
        if (k < W * (W - 1)) { const o = ok(k + W); if (o && !dn) stack.push(k + W); dn = o; }
      }
    }
    // recolour the soft edge pixels: swap the old background's share for the new colour, keep the line's share
    const old = new Uint8ClampedArray(b), done = new Uint8Array(W * W);
    const far = (i, r2, g2, b2) => Math.abs(old[i * 4] - r2) + Math.abs(old[i * 4 + 1] - g2) + Math.abs(old[i * 4 + 2] - b2);
    const edge = (i, step, room) => {
      if (hit[i] || done[i]) return; done[i] = 1;
      const l = (room ? i + step : i) * 4, L0 = old[l], L1 = old[l + 1], L2 = old[l + 2], span = Math.abs(L0 - R) + Math.abs(L1 - G) + Math.abs(L2 - B);
      const t = span ? Math.min(1, far(i, L0, L1, L2) / span) : 0;
      b[i * 4] = L0 + (r - L0) * t; b[i * 4 + 1] = L1 + (g - L1) * t; b[i * 4 + 2] = L2 + (bl - L2) * t;
    };
    for (let i = 0; i < W * W; i++) if (hit[i]) {
      d[i] = px; const m = i % W;
      if (m) edge(i - 1, -1, m > 1); if (m < W - 1) edge(i + 1, 1, m < W - 2);
      if (i >= W) edge(i - W, -W, i >= 2 * W); if (i < W * (W - 1)) edge(i + W, W, i < W * (W - 2));
    }
    this.x.putImageData(img, 0, 0);
  }
}
const cv = $('cv'), art = new Painter(cv);

// ---------- drawing with a finger, stylus or mouse ----------
const tool = { mode: 'pen', c: 9, w: 1 };
let active = null, pend = [], lastPt = null, flushT = 0;
const sendOp = o => send({ t: 'd', o });
const spot = e => { const r = cv.getBoundingClientRect(); return [Math.round((e.clientX - r.left) / r.width * 1000), Math.round((e.clientY - r.top) / r.height * 1000)]; };
const flush = () => { flushT = 0; if (pend.length) { sendOp({ k: 'm', p: pend }); pend = []; } };
const canDraw = () => isDrawer() && S.phase === 'drawing' && ws && ws.readyState === 1;
for (const t of ['touchstart', 'touchmove', 'touchend']) cv.addEventListener(t, e => { if (e.cancelable) e.preventDefault(); }, { passive: false }); // stops iPhone scrolling, zooming and the magnifier
cv.addEventListener('pointerdown', e => {
  if (!canDraw() || e.button > 0) return;
  if (active !== null) { if (!e.isPrimary) return; lift(); } // ignore a resting palm, but never let a lost finger block the next line
  const [x, y] = spot(e);
  if (tool.mode === 'fill') { const o = { k: 'f', c: tool.c, x: Math.min(999, Math.max(0, x)), y: Math.min(999, Math.max(0, y)) }; art.apply(o); return sendOp(o); }
  active = e.pointerId; try { cv.setPointerCapture(active); } catch {}
  const o = { k: 's', c: tool.mode === 'eraser' ? 0 : tool.c, w: tool.w, p: [x, y] }; lastPt = [x, y]; art.apply(o); sendOp(o);
});
cv.addEventListener('pointermove', e => {
  if (e.pointerId !== active) return;
  const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [], add = [];
  for (const q of list.length ? list : [e]) { const [x, y] = spot(q); if (Math.hypot(x - lastPt[0], y - lastPt[1]) < 3) continue; lastPt = [x, y]; add.push(x, y); }
  if (!add.length) return;
  art.apply({ k: 'm', p: add }); pend.push(...add); if (!flushT) flushT = setTimeout(flush, 33);
});
function lift(e) { if (e && e.pointerId !== active) return; if (active === null) return; active = null; clearTimeout(flushT); flush(); art.apply({ k: 'e' }); sendOp({ k: 'e' }); }
cv.addEventListener('pointerup', lift); cv.addEventListener('pointercancel', lift); cv.addEventListener('lostpointercapture', lift);
addEventListener('blur', () => lift()); document.addEventListener('visibilitychange', () => { if (document.hidden) lift(); });

const ICON = { pen: 'M4 20l1-5L16 4l4 4L9 19z', fill: 'M4 12l8-8 8 8-8 8zM4 12h16M21 16v4', eraser: 'M9 20l-5-5L14 5l6 6-9 9zM9 10l6 6M9 20h11', undo: 'M9 6L4 11l5 5M4 11h10a5 5 0 010 10h-2', clear: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13' };
const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
function buildTools() {
  const box = $('tools'), names = ['White', 'Light grey', 'Red', 'Orange', 'Yellow', 'Green', 'Cyan', 'Blue', 'Purple', 'Black', 'Grey', 'Dark red', 'Rust', 'Peach', 'Dark green', 'Navy', 'Pink', 'Brown'];
  COLORS.forEach((c, i) => { const b = el('button', 'sw'); b.style.setProperty('--c', c); b.ariaLabel = names[i]; b.onclick = () => { tool.c = i; if (tool.mode === 'eraser') tool.mode = 'pen'; mark(); }; box.append(b); });
  const add = (label, html, fn, cls = 'tool') => { const b = el('button', cls); b.innerHTML = html; b.ariaLabel = label; b.onclick = fn; box.append(b); return b; };
  ['pen', 'fill', 'eraser'].forEach(m => { add(m, svg(ICON[m]), () => { tool.mode = m; mark(); }).dataset.m = m; });
  SIZES.forEach((_, i) => { const b = add('Size ' + (i + 1), '', () => { tool.w = i; if (tool.mode === 'fill') tool.mode = 'pen'; mark(); }, 'tool dot'); b.style.setProperty('--d', [5, 10, 17, 26][i] + 'px'); b.dataset.w = i; });
  add('Undo', svg(ICON.undo), () => { if (canDraw() && active === null && art.ops.length) { art.apply({ k: 'u' }); sendOp({ k: 'u' }); } });
  add('Clear (undo brings it back)', svg(ICON.clear), () => { const l = art.ops[art.ops.length - 1]; if (canDraw() && active === null && l && l.k !== 'c') { art.apply({ k: 'c' }); sendOp({ k: 'c' }); } });
  function mark() {
    [...box.querySelectorAll('.sw')].forEach((b, i) => b.ariaPressed = String(tool.c === i));
    box.querySelectorAll('[data-m]').forEach(b => b.ariaPressed = String(b.dataset.m === tool.mode));
    box.querySelectorAll('[data-w]').forEach(b => b.ariaPressed = String(+b.dataset.w === tool.w));
  }
  tool.reset = () => { Object.assign(tool, { mode: 'pen', c: 9, w: 1 }); mark(); }; mark();
}
buildTools();
['\u2764\uFE0F', '\uD83D\uDE02', '\uD83D\uDD25', '\uD83E\uDD28'].forEach((e, i) => { const b = el('button', '', e); b.ariaLabel = 'React ' + e; b.onpointerdown = ev => ev.preventDefault(); b.onclick = () => send({ t: 'react', i }); $('reacts').append(b); });

// ---------- your face ----------
const face = $('face'), fx = face.getContext('2d'); let faceDown = null, faceUsed = false;
{ const saved = store.get('face'); if (saved) { const im = new Image(); im.onload = () => { fx.drawImage(im, 0, 0, 160, 160); faceUsed = true; }; im.src = saved; } }
const fpt = e => { const r = face.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 160, (e.clientY - r.top) / r.height * 160]; };
for (const t of ['touchstart', 'touchmove']) face.addEventListener(t, e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
face.onpointerdown = e => { faceDown = fpt(e); try { face.setPointerCapture(e.pointerId); } catch {} faceUsed = true; face.onpointermove(e); };
face.onpointermove = e => { if (!faceDown) return; const p = fpt(e); fx.strokeStyle = '#17302b'; fx.lineWidth = 7; fx.lineCap = 'round'; fx.beginPath(); fx.moveTo(...faceDown); fx.lineTo(p[0] + .1, p[1]); fx.stroke(); faceDown = p; };
face.onpointerup = face.onpointercancel = () => { faceDown = null; store.set('face', face.toDataURL('image/png')); };
$('faceclear').onclick = () => { fx.clearRect(0, 0, 160, 160); faceUsed = false; store.set('face', ''); };
function avatar(p) { const a = el('span', 'av' + (p.on === false ? ' off' : '')); a.style.background = HUES[p.hue % HUES.length]; if (avatars[p.id]) { const i = new Image(); i.src = avatars[p.id]; i.alt = ''; a.append(i); } else a.textContent = [...p.name][0].toUpperCase(); return a; }

// ---------- connection ----------
const send = m => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); };
let pongT;
function connect() {
  if (ws) { ws.onclose = null; ws.close(); }
  clearTimeout(pongT);
  ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);
  ws.onopen = () => { retry = 0; send(room ? { ...joinMsg, code: room, token: seat.get(room) } : joinMsg); };
  ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } on[m.t] && on[m.t](m); };
  ws.onclose = () => { if (wantOut || !joinMsg) return; active = null; pend = []; toast('Reconnecting\u2026', 4000); setTimeout(connect, Math.min(5000, 400 * 2 ** retry++)); };
}
function join(code, extra) {
  const name = $('name').value.trim(); if (!name) { $('name').focus(); return toast('Add your name first'); }
  store.set('name', name); beep(0); wantOut = false; room = code || null;
  joinMsg = { t: 'join', name, avatar: faceUsed ? face.toDataURL('image/png') : '', ...extra };
  if (document.activeElement) document.activeElement.blur();
  connect();
}
function goHome(text) { wantOut = true; joinMsg = null; room = null; S = null; if (ws) { ws.onclose = null; ws.close(); } for (const d of ['menu', 'devpanel']) if ($(d).open) $(d).close(); history.replaceState(null, '', '/'); linkCode(''); show('home'); if (text) toast(text, 4500); }
// phones freeze background tabs: check the line the moment we come back
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !joinMsg) return; awake();
  if (!ws || ws.readyState > 1) return connect();
  send({ t: 'ping' }); clearTimeout(pongT); pongT = setTimeout(connect, 2500);
});
let lock; async function awake() { try { if (S && S.phase !== 'lobby' && navigator.wakeLock && (!lock || lock.released)) lock = await navigator.wakeLock.request('screen'); } catch {} }

const on = {
  pong() { clearTimeout(pongT); },
  joined(m) { room = m.code; seat.set(room, m.token); history.replaceState(null, '', '/?r=' + room); $('feed').textContent = ''; },
  err(m) { const t = joinMsg && joinMsg.test; goHome(t ? '' : m.text); if (t) openPin(m.text); },
  bye(m) { goHome(m.text); },
  toast(m) { toast(m.text, 4000); },
  av(m) { avatars[m.id] = /^data:image\/png;base64,/.test(m.src) ? m.src : ''; },
  sync(m) { active = null; pend = []; art.load(m.ops); },
  d(m) { art.apply(m.o); },
  gallery(m) { drawGallery(m.items); },
  react(m) { const s = el('span', '', m.e); s.style.left = 8 + Math.random() * 76 + '%'; $('floaters').append(s); setTimeout(() => s.remove(), 1700); },
  chat(m) {
    const p = el('p', m.kind), f = $('feed'); if (m.name) p.append(el('b', '', m.name + ' ')); p.append(m.text); f.append(p);
    while (f.children.length > 80) f.firstChild.remove(); f.scrollTop = 1e9;
    if (m.kind === 'got') { beep(m.from === (S && S.you) ? 2 : 1); if (S && m.from === S.you) navigator.vibrate?.([40, 40, 80]); }
    if (m.kind === 'close') navigator.vibrate?.(30);
  },
  state(m) { const was = S; S = m; ends = m.left ? performance.now() + m.left : 0; render(was); },
};

// ---------- screens ----------
function show(id) { for (const s of ['home', 'lobby', 'game', 'over']) $(s).hidden = s !== id; }
function render(was) {
  const turn = !was || was.phase !== S.phase || was.drawer !== S.drawer;
  show(S.phase === 'lobby' ? 'lobby' : S.phase === 'over' ? 'over' : 'game');
  if ($('menu').open) drawMenu();
  document.body.classList.toggle('dev', !!S.dev); if ($('devpanel').open) drawDev();
  if (S.phase === 'lobby') return drawLobby();
  if (S.phase === 'over') return drawOver(turn);
  const mine = isDrawer(), name = (S.players.find(p => p.id === S.drawer) || { name: 'Someone' }).name, me = S.players.find(p => p.id === S.you) || {};
  document.body.classList.toggle('drawing', mine);
  if (turn) {
    awake();
    if (S.phase === 'choosing') { tool.reset(); $('guess').value = ''; }
    if (mine) { $('guess').blur(); if (S.phase === 'choosing') { beep(2); navigator.vibrate?.(120); } }
  }
  $('tools').hidden = !mine;
  $('reacts').hidden = mine || S.phase === 'choosing' || !(me.got || S.phase === 'reveal');
  $('guess').placeholder = me.got && S.phase === 'drawing' ? 'Chat with others who got it' : S.phase === 'drawing' ? 'Type your guess' : 'Say something';
  // the word
  const w = $('word'); w.textContent = ''; w.className = '';
  if (S.phase === 'choosing') { w.className = 'plain'; w.append(mine ? 'Your turn!' : 'Get ready'); }
  else if (S.word) { w.className = 'plain'; w.append(S.word); }
  else for (const c of S.mask) w.append(el('i', c === '_' ? '' : /[\p{L}\p{N}]/u.test(c) ? 'f' : 'sp', c === '_' ? '' : c));
  const lens = S.mask.split(/[^\p{L}\p{N}_]+/u).filter(Boolean).map(x => x.length).join(' + ');
  $('sub').textContent = `Round ${S.round} of ${S.settings.rounds}` + (S.phase === 'drawing' ? (mine ? ' \u00b7 draw this' : S.word ? ' \u00b7 you got it' : ` \u00b7 ${lens} letters`) : S.tier ? ` \u00b7 ${['easy', 'medium', 'hard'][S.tier - 1]} word` : '');
  fitWord();
  // players, best first
  const strip = $('strip'); strip.textContent = '';
  for (const p of [...S.players].sort((a, b) => b.score - a.score)) { const li = el('li', p.id === S.drawer ? 'pen' : p.got ? 'got' : ''); const d = el('div', '', p.name + (p.id === S.you ? ' (you)' : '')); d.append(el('b', '', p.score)); li.append(avatar(p), d); strip.append(li); }
  // overlay
  const o = $('overlay'); if (turn || S.phase !== 'drawing') o.textContent = '';
  o.hidden = S.phase === 'drawing'; o.className = S.phase === 'reveal' ? 'reveal' : '';
  if (S.phase === 'choosing') {
    o.append(el('h3', '', mine ? 'Pick a word to draw' : `${name} is picking a word`));
    if (mine) (S.choices || []).forEach((c, i) => { const b = el('button', 'btn', c); b.onclick = () => send({ t: 'pick', i }); o.append(b); });
  } else if (S.phase === 'reveal') {
    o.append(el('h3', '', `It was \u201c${S.word}\u201d`), el('p', '', { all: 'Everyone got it!', time: 'Time\u2019s up', left: `${name} dropped out` }[S.why]));
    const ul = el('ul'); S.players.filter(p => p.gain).sort((a, b) => b.gain - a.gain).forEach(p => { const li = el('li', '', p.name + ' '); li.append(el('b', '', '+' + p.gain)); ul.append(li); }); o.append(ul);
    if (S.canVote) { const d = el('div', 'vote'); [[1, 'Too easy'], [-1, 'Too hard']].forEach(([v, t]) => { const b = el('button', '', t); b.ariaPressed = String(S.vote === v); b.onpointerdown = e => e.preventDefault(); b.onclick = () => send({ t: 'vote', v }); d.append(b); }); o.append(d); }
  }
  fit();
}
function fitWord() { const w = $('word'), b = $('wordbox'); let s = 26; do w.style.setProperty('--wf', s + 'px'); while (w.scrollWidth > b.clientWidth && b.clientWidth && --s > 10); }
function drawLobby() {
  document.body.classList.remove('drawing');
  const host = S.host === S.you, n = S.players.filter(p => p.on).length;
  $('lcode').textContent = S.code; $('lcount').textContent = S.players.length === 1 ? 'Just you so far' : `${S.players.length} players`;
  const ul = $('lplayers'); ul.textContent = '';
  for (const p of S.players) { const li = el('li'); li.append(avatar(p), el('div', '', p.name)); if (p.id === S.host || !p.on) li.append(el('small', '', p.on ? 'host' : 'away')); if (host && p.id !== S.you) li.append(kick(p)); ul.append(li); }
  document.querySelectorAll('.set').forEach(r => {
    const { k, min, max, step, unit, names } = r.dataset, v = S.settings[k]; r.querySelector('div')?.remove();
    const d = el('div'), mk = (t, to, label) => { const b = el('button', '', t); b.ariaLabel = `${label} ${r.firstElementChild.textContent}`; b.disabled = !host || to < +min || to > +max; b.onclick = () => setting({ [k]: to }); return b; };
    d.append(mk('\u2212', v - +step, 'Less'), el('b', '', names ? names.split(',')[v - 1] : v + (unit || '')), mk('+', v + +step, 'More')); r.append(d);
  });
  $('customwrap').hidden = !host;
  if (document.activeElement !== $('custom')) { $('custom').value = S.settings.custom; }
  $('only').checked = S.settings.customOnly; $('adapt').checked = S.settings.adapt; $('adapt').disabled = !host;
  const st = $('start'); st.disabled = !host || n < 2; st.textContent = n < 2 ? 'Waiting for one more player' : host ? 'Start the game' : 'Waiting for the host to start';
}
const setting = c => send({ t: 'set', s: { ...S.settings, custom: $('custom').value, customOnly: $('only').checked, ...c } });
$('adapt').onchange = () => setting({ adapt: $('adapt').checked }); $('custom').onchange = () => setting({}); $('only').onchange = () => { setting({}); const n = $('custom').value.split(/[,\n]/).filter(w => w.trim()).length; if ($('only').checked && n < S.settings.choices) toast(`Add at least ${S.settings.choices} words for this to work`); };
$('start').onclick = () => { if (document.activeElement === $('custom')) setting({}); send({ t: 'start' }); };
function kick(p) { const b = el('button', 'x', 'Kick'); b.ariaLabel = 'Kick ' + p.name; b.onclick = () => { if (confirm(`Remove ${p.name} from the room?`)) send({ t: 'kick', id: p.id }); }; return b; }
const ranked = () => [...S.players].sort((a, b) => b.score - a.score);
function scoreList(ol, kicks) { ol.textContent = ''; ranked().forEach(p => { const li = el('li'); li.append(avatar(p), el('span', '', p.name)); li.append(el('b', '', p.score)); if (kicks && S.host === S.you && p.id !== S.you) li.append(kick(p)); ol.append(li); }); }
function drawOver(fresh) {
  document.body.classList.remove('drawing'); const r = ranked(), top = r.filter(p => p.score === r[0].score);
  $('winner').textContent = top.length > 1 ? `${top.map(p => p.name).join(' and ')} tie!` : `${top[0].name} wins!`;
  scoreList($('ranks')); const host = S.host === S.you; $('again').disabled = !host; $('again').textContent = host ? 'Play again' : 'Waiting for the host';
  if (fresh) { $('over').scrollTop = 0; beep(2); }
}
function drawGallery(items) {
  const g = $('gallery'); g.textContent = ''; const most = Math.max(0, ...items.map(i => i.likes));
  const big = document.createElement('canvas'); big.width = big.height = 1000; const p = new Painter(big);
  items.forEach((it, n) => setTimeout(() => { // one per tick so slower phones stay responsive
    p.load(it.ops); const b = el('button'), c = el('canvas'); c.width = c.height = 400; c.getContext('2d').drawImage(big, 0, 0, 400, 400);
    b.append(c, el('b', '', it.word), el('small', '', `by ${it.name}` + (it.likes ? ` \u00b7 ${it.likes} \u2764\uFE0F` : '')));
    if (it.likes && it.likes === most) b.append(el('small', '', 'Crowd favourite')); b.onclick = () => savePic(it); g.append(b);
  }, n * 30));
}
function savePic(it) {
  const c = document.createElement('canvas'); c.width = c.height = 1000; new Painter(c).load(it.ops);
  c.toBlob(async blob => {
    const file = new File([blob], it.word.replace(/[^\p{L}\p{N}]+/gu, '-') + '.png', { type: 'image/png' });
    if (touch && navigator.canShare?.({ files: [file] })) { try { return await navigator.share({ files: [file] }); } catch (e) { if (e.name === 'AbortError') return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
}
$('again').onclick = () => send({ t: 'again' });

// ---------- small stuff ----------
const say = () => { const v = $('guess').value.trim(); if (v) send({ t: 'say', text: v }); $('guess').value = ''; };
$('guessform').onsubmit = e => { e.preventDefault(); say(); };
$('sendbtn').onpointerdown = e => e.preventDefault();               // keeps the keyboard open between guesses
$('sendbtn').addEventListener('touchend', e => { e.preventDefault(); say(); });
async function invite() { const url = location.origin + '/?r=' + S.code; try { if (touch && navigator.share) return await navigator.share({ title: 'Smudge Club', text: 'Come draw with us', url }); } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch { prompt('Send this link to your friends', url); } }
$('invite').onclick = $('minvite').onclick = invite;
function drawMenu() { scoreList($('mscores'), true); $('sound').textContent = muted ? 'Turn sound on' : 'Turn sound off'; }
$('menubtn').onclick = () => { drawMenu(); $('menu').showModal(); }; $('mclose').onclick = () => $('menu').close();
$('sound').onclick = () => { muted = !muted; store.set('muted', muted ? '1' : ''); drawMenu(); };
document.querySelectorAll('[data-leave]').forEach(b => b.onclick = () => { if (S && S.phase !== 'lobby' && !confirm('Leave this game?')) return; send({ t: 'leave' }); goHome(); });
let toastT; function toast(t, ms = 2200) { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), ms); }
let muted = !!store.get('muted'), ac;
function beep(n) { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); if (muted || !n) return;
  (n === 2 ? [523, 659, 784] : [587]).forEach((f, i) => { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * .09; o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(.12, t); g.gain.exponentialRampToValueAtTime(.001, t + .18); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + .2); }); } catch {} }
setInterval(() => {
  if (!S || $('game').hidden) return; const left = S.dev && S.dev.frozen ? S.left : Math.max(0, ends - performance.now());
  $('secs').textContent = Math.ceil(left / 1000); $('ring').style.strokeDashoffset = 100 - (S.dur ? left / S.dur * 100 : 0);
  $('clock').classList.toggle('low', S.phase === 'drawing' && left < 10000);
}, 200);
setInterval(() => send({ t: 'ping' }), 60000);

// ---------- test mode (needs the PIN from config.js, checked by the server) ----------
function openPin(msg) { $('pinerr').textContent = msg || ''; $('pin').value = ''; if (!$('pinbox').open) $('pinbox').showModal(); $('pin').focus(); }
let taps = 0, tapT; document.querySelector('.logo').onclick = () => { clearTimeout(tapT); tapT = setTimeout(() => { taps = 0; }, 1500); if (++taps >= 5) { taps = 0; openPin(); } };
$('pinclose').onclick = () => $('pinbox').close();
$('pinform').onsubmit = e => {
  e.preventDefault(); const pin = $('pin').value.trim(), code = $('pincode').value.trim().toUpperCase(); if (!pin) return $('pin').focus();
  $('pinbox').close(); if (!$('name').value.trim()) $('name').value = 'Tester'; join(code, { test: true, pin });
};
const dev = (what, v) => send({ t: 'dev', do: what, v });
function drawDev() {
  const d = S.dev; if (!d) return; const box = $('devrows'); box.textContent = '';
  $('devinfo').textContent = [d.word ? `Word: ${d.word}` : 'No word yet', `difficulty ${d.level.toFixed(2)} of 3`, `${d.count} bots`].join(' \u00b7 ');
  const row = (label, items) => { const r = el('div', 'drow'); r.append(el('span', '', label)); const g = el('div');
    items.forEach(([t, fn, pressed, close]) => { const b = el('button', '', t); if (pressed != null) b.ariaPressed = String(pressed); b.onclick = () => { if (close) $('devpanel').close(); fn(); }; g.append(b); }); r.append(g); box.append(r); };
  row('Bots', [['Add one', () => dev('add')], ['Remove one', () => dev('remove')]]);
  row('Bots guess', [['Never', 'off'], ['Slowly', 'slow'], ['Normal', 'normal'], ['Fast', 'fast']].map(([t, v]) => [t, () => dev('bots', v), d.bots === v]));
  row('Who draws', [['Take turns', 'turns'], ['Always me', 'me'], ['Always bots', 'bots']].map(([t, v]) => [t, () => dev('draws', v), d.draws === v]));
  row('Difficulty now', [['Easy', 1], ['Medium', 2], ['Hard', 3]].map(([t, v]) => [t, () => dev('level', v), Math.round(d.level) === v]));
  row('Clock', [[d.frozen ? 'Unfreeze' : 'Freeze', () => dev('freeze'), d.frozen], ['Skip ahead', () => dev('skip'), null, true], ['End the game', () => dev('finish'), null, true]]);
  row('Make it happen', [['Bot gets it', () => dev('solve'), null, true], ['Bot chats', () => dev('talk'), null, true], ['Reaction', () => dev('react'), null, true], ['Drop my connection', () => ws.close(), null, true]]);
}
document.querySelectorAll('.devbtn').forEach(b => b.onclick = () => { drawDev(); $('devpanel').showModal(); }); $('devclose').onclick = () => $('devpanel').close();

// ---------- start up ----------
function linkCode(c) { $('joinknown').hidden = !c; $('joinnew').hidden = !!c; if (c) $('joinlink').textContent = 'Join room ' + c; }
const fromLink = (new URLSearchParams(location.search).get('r') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
$('name').value = store.get('name'); linkCode(fromLink);
$('joinlink').onclick = () => join(fromLink); $('nolink').onclick = () => { linkCode(''); history.replaceState(null, '', '/'); };
$('create').onclick = () => join(); $('joinform').onsubmit = e => { e.preventDefault(); const c = $('code').value.trim().toUpperCase(); c.length === 4 ? join(c) : toast('Room codes are 4 letters'); };
if (fromLink && seat.get(fromLink) && store.get('name')) join(fromLink);   // refreshed mid-game: walk straight back in
fit();
if (new URLSearchParams(location.search).has('test')) openPin();
