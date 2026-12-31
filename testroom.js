'use strict';
// Test rooms: bot players and shortcuts for trying things out alone. Nothing here runs in normal rooms.
const NAMES = ['Pickle', 'Waffle', 'Noodle', 'Biscuit', 'Tofu', 'Pretzel', 'Mango', 'Crumpet'];
const WRONG = ['potato?', 'is it a cat', 'a very sad horse', 'spaghetti', 'my uncle', 'boat', 'the moon', 'cheese', 'dentist?', 'no idea'];
const SPEED = { fast: [0.04, 0.15], normal: [0.25, 0.55], slow: [0.7, 0.93] };   // share of the drawing time used up
const any = a => a[Math.floor(Math.random() * a.length)], between = (a, b) => a + Math.random() * (b - a);
let n = 0;

exports.defaults = () => ({ bots: 'normal', draws: 'turns', frozen: false });

exports.addBot = room => {
  const name = NAMES.find(x => !room.players.some(p => p.name === x + ' bot')) || 'Extra ' + (n + 1);
  const used = room.players.map(p => p.hue), hue = [...Array(12).keys()].find(h => !used.includes(h)) || 0;
  const socket = { readyState: 0, send() {}, close() {} };   // stands in for a phone
  const bot = { id: 'bot' + ++n, token: null, bot: true, name: name + ' bot', hue, score: 0, drew: Math.max(0, room.round - 1), turns: 0, avatar: '', ws: socket };
  room.players.push(bot); return bot;
};

exports.drawer = (room, usual) => {
  if (room.dev.draws === 'me') return room.humans()[0] || usual;
  if (room.dev.draws === 'bots') { const b = room.players.filter(p => p.bot).sort((a, c) => a.turns - c.turns)[0]; if (b) { b.turns++; return b; } }
  return usual;
};

// Called at the start of choosing and drawing. Timers go in room.hintTimers, which the room clears when the phase changes.
exports.act = room => {
  const later = (ms, fn) => room.hintTimers.push(setTimeout(fn, ms));
  const drawer = room.get(room.drawer);
  if (room.phase === 'choosing') { if (drawer.bot) later(1200, () => room.choose(Math.floor(Math.random() * room.choices.length))); return; }
  if (drawer.bot) scribble().forEach((op, i) => later(400 + i * 60, () => room.draw(drawer, op)));
  const range = SPEED[room.dev.bots]; if (!range) return;
  for (const b of room.players) if (b.bot && b !== drawer) {
    const at = room.dur * between(...range);
    later(at * between(0.3, 0.9), () => room.guess(b, any(WRONG)));
    later(at, () => { if (!room.guessed.has(b.id)) room.guess(b, room.word); });
  }
};

// A few wobbly coloured loops and a fill: not the word, just something to look at
function scribble() {
  const ops = [];
  for (let s = 0; s < 4; s++) {
    const cx = between(250, 750), cy = between(250, 750), r = between(80, 230), c = 2 + Math.floor(Math.random() * 16), w = Math.floor(Math.random() * 3);
    const at = t => [Math.round(cx + Math.cos(t) * r * (1 + 0.15 * Math.sin(t * 3 + s))), Math.round(cy + Math.sin(t) * r)];
    ops.push({ k: 's', c, w, p: at(0) });
    for (let i = 1; i <= 16; i++) ops.push({ k: 'm', p: [...at((i - 0.5) / 16 * 6.4), ...at(i / 16 * 6.4)] });
    ops.push({ k: 'e' });
    if (s === 1) ops.push({ k: 'f', c: 2 + Math.floor(Math.random() * 7), x: Math.round(cx), y: Math.round(cy) });
  }
  return ops;
}

exports.command = (room, me, m) => {
  const d = room.dev, bots = room.players.filter(p => p.bot), playing = room.phase === 'drawing';
  switch (m.do) {
    case 'add': if (room.players.length < 12) { const b = exports.addBot(room); room.note(b.name + ' joined'); } break;
    case 'remove': if (bots.length) return room.drop(bots[bots.length - 1]); break;
    case 'bots': if (m.v === 'off' || SPEED[m.v]) d.bots = m.v; break;
    case 'draws': if (['turns', 'me', 'bots'].includes(m.v)) d.draws = m.v; break;
    case 'level': room.level = Math.min(3, Math.max(1, +m.v || 2)); break;
    case 'freeze': room.freeze(!d.frozen); break;
    case 'skip': if (room.next) return room.next(); break;
    case 'finish': if (room.phase !== 'lobby' && room.phase !== 'over') return room.finish(); break;
    case 'solve': { const b = playing && bots.find(p => p.id !== room.drawer && !room.guessed.has(p.id)); if (b) return room.guess(b, room.word); break; }
    case 'talk': if (bots.length) { const b = any(bots); room.all({ t: 'chat', kind: 'say', from: b.id, name: b.name, text: any(WRONG) }); } return;
    case 'react': room.all({ t: 'react', e: any(['\u2764\uFE0F', '\uD83D\uDE02', '\uD83D\uDD25']) }); return;
  }
  room.push();
};
