// RNG Chess UI tests (v1.2.2) — runs the real UI script from index.html in
// a fake DOM (same harness as test/i18n.test.js) and drives it through
// onSquare, the way a player taps: select a piece, tap a destination.
// Covers the rook tap to castle (king then rook), the destination tap,
// and the cases where tapping a rook must NOT castle. Run: node test/ui.test.js
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const uiSrc = blocks.find(s => s.includes('attachConn'));
const engineSrc = blocks.find(s => s.includes('module.exports'));
if (!uiSrc || !engineSrc) { console.error('FAIL: script blocks not found'); process.exit(1); }

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  ok  ' + name); }
  else { fail++; console.log('FAIL  ' + name + (extra ? ' — ' + extra : '')); }
}

// ---------- fake DOM (same as test/i18n.test.js) ----------
function makeEl() {
  return {
    style: {}, dataset: {}, children: [], _l: {}, _attrs: {},
    classList: { toggle() {}, add() {}, remove() {}, contains() { return false; } },
    innerHTML: '', textContent: '', value: '', className: '', placeholder: '',
    appendChild(c) { this.children.push(c); return c; },
    addEventListener(ev, fn) { this._l[ev] = fn; },
    setAttribute(k, v) { this._attrs[k] = v; },
    getAttribute(k) { return this._attrs[k]; },
    click() { if (this.onclick) this.onclick(); else if (this._l.click) this._l.click(); },
  };
}
function makeCtx() {
  const els = {};
  const store = {};
  const sandbox = {
    console,
    location: { search: '', origin: 'https://rng-chess.pages.dev', pathname: '/', href: 'https://rng-chess.pages.dev/' },
    navigator: { language: 'en-US' },
    window: {},
    document: {
      title: '',
      documentElement: { lang: '' },
      getElementById(id) { return (els[id] = els[id] || makeEl()); },
      createElement() { return makeEl(); },
      addEventListener() {},
      querySelectorAll() { return []; },
    },
    localStorage: {
      getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      setItem(k, v) { store[k] = String(v); },
    },
    setTimeout, clearTimeout, setInterval, clearInterval,
    URLSearchParams, crypto,
    module: { exports: {} },
  };
  vm.createContext(sandbox);
  vm.runInContext(engineSrc, sandbox);
  vm.runInContext(uiSrc, sandbox);
  return { sandbox, els, store };
}
function probe(ctx, expr) { return vm.runInContext(expr, ctx.sandbox); }

// Board indices (8x8, index = rank-from-top*8 + file): e1=60, f1=61, g1=62,
// h1=63, a1=56, c1=58, d1=59, a2=48, a3=40, e8=4, f8=5, g8=6, h8=7, a7=8.
function boardWith(list) {
  const b = new Array(64).fill(null);
  for (const [i, c, t] of list) b[i] = { c, t };
  return b;
}
function startLocal(ctx, board) {
  probe(ctx, 'startGame("pieces",1,{board:BOARD,playMode:"local"})'.replace('BOARD', JSON.stringify(board)));
}

console.log('Rook tap to castle:');
{
  // Kingside, White: K e1, R h1, P a2; Black: K e8, R h8, P a7.
  const castleBoard = () => boardWith([[60, 'w', 'K'], [63, 'w', 'R'], [48, 'w', 'P'], [4, 'b', 'K'], [7, 'b', 'R'], [8, 'b', 'P']]);
  let ctx = makeCtx();
  startLocal(ctx, castleBoard());
  probe(ctx, 'onSquare(60)');
  check('rook tap: king selected', probe(ctx, 'selected') === 60);
  check('rook tap: rook square shows a ring while the king is selected',
    String(probe(ctx, 'squares[63].innerHTML')).includes('ring'),
    probe(ctx, 'squares[63].innerHTML'));
  probe(ctx, 'onSquare(63)');
  const h = probe(ctx, 'state.history[state.history.length-1]');
  check('rook tap: castles kingside (O-O)', h && h.castle === 'K', JSON.stringify(h));
  check('rook tap: king lands on g1', probe(ctx, 'state.board[62]') && probe(ctx, 'state.board[62].t') === 'K' && probe(ctx, 'state.board[62].c') === 'w');
  check('rook tap: rook lands on f1', probe(ctx, 'state.board[61]') && probe(ctx, 'state.board[61].t') === 'R');
  check('rook tap: e1 and h1 are empty afterwards', probe(ctx, 'state.board[60]') === null && probe(ctx, 'state.board[63]') === null);
  check('rook tap: turn passes to Black', probe(ctx, 'state.turn') === 'b');
  probe(ctx, 'backToMenu()');

  // Destination tap still castles (the old input, unchanged).
  ctx = makeCtx();
  startLocal(ctx, castleBoard());
  probe(ctx, 'onSquare(60)');
  probe(ctx, 'onSquare(62)');
  check('destination tap: still castles kingside',
    probe(ctx, 'state.history[state.history.length-1]') && probe(ctx, 'state.history[state.history.length-1].castle') === 'K');
  probe(ctx, 'backToMenu()');

  // Queenside: K e1, R a1.
  ctx = makeCtx();
  startLocal(ctx, boardWith([[60, 'w', 'K'], [56, 'w', 'R'], [48, 'w', 'P'], [4, 'b', 'K'], [7, 'b', 'R'], [8, 'b', 'P']]));
  probe(ctx, 'onSquare(60)');
  check('rook tap: queenside rook square shows a ring',
    String(probe(ctx, 'squares[56].innerHTML')).includes('ring'));
  probe(ctx, 'onSquare(56)');
  const hq = probe(ctx, 'state.history[state.history.length-1]');
  check('rook tap: castles queenside (O-O-O)', hq && hq.castle === 'Q', JSON.stringify(hq));
  check('rook tap: king lands on c1, rook on d1',
    probe(ctx, 'state.board[58]') && probe(ctx, 'state.board[58].t') === 'K' &&
    probe(ctx, 'state.board[59]') && probe(ctx, 'state.board[59].t') === 'R');
  probe(ctx, 'backToMenu()');

  // Black, after a White move: K e8, R h8.
  ctx = makeCtx();
  startLocal(ctx, castleBoard());
  probe(ctx, 'onSquare(48)'); // White pawn a2-a3
  probe(ctx, 'onSquare(40)');
  check('black rook tap: White move played first', probe(ctx, 'state.turn') === 'b');
  probe(ctx, 'onSquare(4)');
  check('black rook tap: h8 shows a ring while the black king is selected',
    String(probe(ctx, 'squares[7].innerHTML')).includes('ring'));
  probe(ctx, 'onSquare(7)');
  const hb = probe(ctx, 'state.history[state.history.length-1]');
  check('black rook tap: castles kingside (O-O)', hb && hb.castle === 'K' && hb.color === 'b', JSON.stringify(hb));
  check('black rook tap: king lands on g8, rook on f8',
    probe(ctx, 'state.board[6]') && probe(ctx, 'state.board[6].t') === 'K' &&
    probe(ctx, 'state.board[5]') && probe(ctx, 'state.board[5].t') === 'R');
  probe(ctx, 'backToMenu()');

  // Blocked: a piece on f1 means no castle — tapping the rook must
  // just re-select the rook, not castle.
  ctx = makeCtx();
  startLocal(ctx, boardWith([[60, 'w', 'K'], [63, 'w', 'R'], [61, 'w', 'P'], [48, 'w', 'P'], [4, 'b', 'K'], [7, 'b', 'R'], [8, 'b', 'P']]));
  probe(ctx, 'onSquare(60)');
  check('blocked: no ring on the rook square when castling is unavailable',
    !String(probe(ctx, 'squares[63].innerHTML')).includes('ring'),
    probe(ctx, 'squares[63].innerHTML'));
  probe(ctx, 'onSquare(63)');
  check('blocked: tapping the rook re-selects it instead of castling',
    probe(ctx, 'selected') === 63 && probe(ctx, 'state.history.length') === 0);
  probe(ctx, 'backToMenu()');

  // A rook that is not a castle rook (wrong corner for the side): the
  // tap just re-selects it. Here White's only rook sits on a8 — it is
  // Black's corner, not a White castle rook.
  ctx = makeCtx();
  startLocal(ctx, boardWith([[60, 'w', 'K'], [0, 'w', 'R'], [48, 'w', 'P'], [4, 'b', 'K'], [7, 'b', 'R'], [8, 'b', 'P']]));
  probe(ctx, 'onSquare(60)');
  probe(ctx, 'onSquare(0)');
  check('wrong-corner rook: tap re-selects it, no castle',
    probe(ctx, 'selected') === 0 && probe(ctx, 'state.history.length') === 0);
  probe(ctx, 'backToMenu()');
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
