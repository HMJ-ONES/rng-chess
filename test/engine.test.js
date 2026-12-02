// RNG Chess engine tests — extracts the pure engine <script> from index.html
// and runs it in Node. No DOM needed.
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
// engine block is the one exporting via module.exports
const engineSrc = blocks.find(s => s.includes('module.exports'));
if (!engineSrc) { console.error('FAIL: engine script block not found'); process.exit(1); }

const sandbox = { module: { exports: {} }, console };
vm.createContext(sandbox);
vm.runInContext(engineSrc, sandbox);
const E = sandbox.module.exports;

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  ok  ' + name); }
  else { fail++; console.log('FAIL  ' + name + (extra ? ' — ' + extra : '')); }
}
function allSeeds(n, fn) { for (let s = 1; s <= n; s++) fn(s); }

console.log('Mode 1 — Random Pieces:');
allSeeds(200, s => {
  const { board } = E.genSetup('pieces', s);
  const w = E.countPieces(board, 'w'), b = E.countPieces(board, 'b');
  if (w !== 16 || b !== 16) throw new Error('seed ' + s + ': counts ' + w + '/' + b);
  for (let i = 0; i < 64; i++) {
    const r = (i / 8) | 0;
    const occupied = !!board[i];
    const shouldBe = (r === 6 || r === 7) || (r === 0 || r === 1);
    if (occupied !== shouldBe) throw new Error('seed ' + s + ': square ' + i + ' occupancy wrong');
    if (occupied) {
      const want = r >= 6 ? 'w' : 'b';
      if (board[i].c !== want) throw new Error('seed ' + s + ': wrong colour at ' + i);
    }
  }
});
check('200 seeds: exactly 16 pieces/side, only on ranks 1-2 / 7-8, correct colours', true);
{
  // distribution: piece types actually vary, kings vary incl. 0 and multiples
  const kingCounts = new Set(); let sawZero = false, sawMulti = false, sawQueen = false;
  allSeeds(2000, s => {
    const { board } = E.genSetup('pieces', s);
    const k = E.countKings(board, 'w'); kingCounts.add(k);
    if (k === 0) sawZero = true; if (k > 1) sawMulti = true;
    if (E.pieceCounts(board, 'w').Q > 0) sawQueen = true;
  });
  check('king counts vary across seeds (saw ' + [...kingCounts].sort().join(',') + ')', kingCounts.size >= 3);
  check('some setups have 0 white kings', sawZero);
  check('some setups have 2+ white kings', sawMulti);
  check('queens appear', sawQueen);
  // determinism: same seed -> identical board
  const a = JSON.stringify(E.genSetup('pieces', 42).board);
  const b = JSON.stringify(E.genSetup('pieces', 42).board);
  check('same seed reproduces identical board', a === b);
}

console.log('Mode 2 — RANDOM EVERYTHING:');
{
  let sawZeroKingsBoth = false, minTotal = 99, maxTotal = -1;
  allSeeds(500, s => {
    const { board } = E.genSetup('everything', s);
    const t = E.countPieces(board, 'w') + E.countPieces(board, 'b');
    minTotal = Math.min(minTotal, t); maxTotal = Math.max(maxTotal, t);
    if (E.countKings(board, 'w') === 0 && E.countKings(board, 'b') === 0) sawZeroKingsBoth = true;
    // no pawn stranded on last rank
    for (let i = 0; i < 64; i++) {
      const p = board[i]; if (!p || p.t !== 'P') continue;
      const r = (i / 8) | 0;
      if ((p.c === 'w' && r === 0) || (p.c === 'b' && r === 7)) throw new Error('pawn on last rank, seed ' + s);
    }
    // no overlapping pieces (array model guarantees it, but count squares)
    if (board.filter(Boolean).length !== t) throw new Error('overlap, seed ' + s);
  });
  check('total pieces stay in the full-board band (min ' + minTotal + ', max ' + maxTotal + ')', minTotal >= 32 && maxTotal <= 45);
  check('some boards go past 32 pieces (the 15% tail places pieces)', maxTotal > 32);
  check('some boards have zero kings on both sides', sawZeroKingsBoth);
}

console.log('King counts (v1.2.5: pure-random Binomial minus 10% per extra king):');
for (const mode of ['pieces', 'everything']) {
  for (const color of ['w', 'b']) {
    const counts = [0, 0, 0, 0];
    let withPieces = 0, totalKings = 0;
    allSeeds(3000, seed => {
      const { board } = E.genSetup(mode, seed);
      if (E.countPieces(board, color) === 0) return;
      withPieces++;
      const k = E.countKings(board, color);
      totalKings += k;
      counts[Math.min(3, k)]++;
    });
    const zeroRate = counts[0] / withPieces;
    const meanKings = totalKings / withPieces;
    check(mode + ' ' + color + ': about 5% without kings among sides with pieces',
      zeroRate > 0.035 && zeroRate < 0.065, 'rate ' + zeroRate);
    check(mode + ' ' + color + ': two kings more common than one (multi-king is the norm now)',
      counts[2] > counts[1], counts.join(', '));
    check(mode + ' ' + color + ': three or more kings most common',
      counts[3] > counts[2], counts.join(', '));
    check(mode + ' ' + color + ': mean kings near the random average (~2.5)',
      meanKings > 2.3 && meanKings < 2.8, 'mean ' + meanKings.toFixed(2));
  }
}

// The weights themselves: Binomial(n, 1/6) x (1 - 0.10*(k-1)) for k >= 1.
{
  const w = E.binomialKingWeights(17);
  const sum = w.reduce((a, b) => a + b, 0);
  const p = k => 0.95 * w[k - 1] / sum;
  check('king weights n=17: P(1) about 0.19', Math.abs(p(1) - 0.19) < 0.02, p(1).toFixed(3));
  check('king weights n=17: P(2) about 0.27', Math.abs(p(2) - 0.27) < 0.02, p(2).toFixed(3));
  check('king weights n=17: P(2+) about 0.76 (was ~0.20 under Rayleigh)', Math.abs((1 - 0.05 - p(1)) - 0.76) < 0.02, (1 - 0.05 - p(1)).toFixed(3));
  check('king weights n=17: penalty kills the tail (P(11) is 0)', w[10] === 0, 'w[10]=' + w[10]);
}

console.log('Advanced piece distributions:');
{
  const axis = ['Q', 'R', 'K', 'B', 'N', 'P'];
  const pieces = Object.fromEntries(E.TYPES.map(type => [type, {distribution:'poisson', mean:1, spread:1}]));
  const config = {center:'K', axis, distribution:'uniform', scale:1, pieces};
  const weights = E.finalPieceWeights('pieces', config);
  check('equal Poisson rates with a uniform axis give equal final shares',
    weights.every(weight => Math.abs(weight - 1/6) < 1e-6));
  for (const distribution of ['gaussian', 'poisson', 'rayleigh', 'uniform']) {
    const sharesAt = spread => E.finalPieceWeights('pieces', {...config, version:2, pieces:{
      ...pieces, K:{distribution, mean:3, spread},
    }});
    const low = sharesAt(0.5), high = sharesAt(3);
    check(distribution + ': the piece standard deviation changes its final share',
      Math.abs(low[0] - high[0]) > 0.005 && Math.abs(high.reduce((a,b) => a+b, 0) - 1) < 1e-8);
    const withMean = mean => ({...config, version:3, pieces:{...pieces, K:{distribution, mean, spread:1.5}}});
    const target = E.referencePieceWeights('pieces', withMean(1.25))[0];
    const calibrated = E.calibrateReferenceShare('pieces', withMean(1), 'K', target);
    check(distribution + ': the calibrated mean reproduces the requested share',
      calibrated !== null && Math.abs(E.referencePieceWeights('pieces', withMean(calibrated))[0] - target) < 1e-6);
  }
  const centered = {...config, version:3, distribution:'gaussian'};
  check('the axis changes final shares independently of the reference occurrence chances',
    E.finalPieceWeights('pieces', centered)[0] > E.finalPieceWeights('pieces', {...centered, distribution:'uniform'})[0]);
  const before = E.referencePieceWeights('everything', centered);
  const target = before[0] + 0.02;
  const mean = E.calibrateReferenceShare('everything', centered, 'K', target);
  const after = E.referencePieceWeights('everything', {...centered, pieces:{...pieces,K:{...pieces.K,mean}}});
  check('reference ignores the selected axis and redistributes the remaining share',
    Math.abs(before.reduce((a,b) => a+b, 0) - 1) < 1e-8 &&
    Math.abs(after.reduce((a,b) => a+b, 0) - 1) < 1e-8 && mean !== null &&
    Math.abs(after[0] - target) < 1e-6 && after.slice(1).every((share,i) => share < before[i+1]) &&
    JSON.stringify(before) === JSON.stringify(E.referencePieceWeights('everything', {...centered,distribution:'rayleigh'})));
  const everything = E.finalPieceWeights('everything', config);
  check('final shares include promotion of one eighth of starting pawns in Everything',
    Math.abs(everything[E.TYPES.indexOf('P')] - 7/48) < 1e-6 &&
    Math.abs(everything[E.TYPES.indexOf('Q')] - 9/48) < 1e-6);
  const mixed = {...config, distribution:'gaussian', pieces:{
    ...pieces, K:{distribution:'rayleigh', mean:1, spread:1},
    Q:{distribution:'uniform', mean:2, spread:1}, R:{distribution:'gaussian', mean:2, spread:1},
  }};
  for (const mode of ['pieces', 'everything']) {
    const first = E.genSetup(mode, 42, mixed);
    // Two custom draws with the same seed share squares and colours — only
    // the types differ. (Since v1.2.3 the default generator no longer shares
    // the config path's square/colour draws, so the comparison is
    // config-vs-config, not config-vs-default.)
    const standard = E.genSetup(mode, 42, config);
    check(mode + ': custom draw preserves the original occupied squares and colours',
      first.board.every((piece, i) => (piece?.c ?? null) === (standard.board[i]?.c ?? null) && (!piece || E.TYPES.includes(piece.t))));
    check(mode + ': custom draws are deterministic and serialize their configuration',
      JSON.stringify(first) === JSON.stringify(E.genSetup(mode, 42, mixed)) &&
      JSON.stringify(E.deserializeState(E.serializeState(E.newGame(mode, 42, null, mixed))).config) === JSON.stringify(mixed));
  }
}

console.log('Opening filter:');
{
  const board = Array(64).fill(null);
  board[0] = {t:'K', c:'b'};
  board[63] = {t:'K', c:'w'};
  check('safe opening is accepted regardless of the threat roll', E.acceptsOpening(board, 0.99));
  board[57] = {t:'R', c:'w'};
  check('a potential first-move check is accepted only below 10%',
    E.acceptsOpening(board, 0.099) && !E.acceptsOpening(board, 0.10));
  board[56] = board[57];
  board[57] = null;
  check('a king already in check rejects even a passing threat roll', !E.acceptsOpening(board, 0));
}
{
  let bad = 0, checked = 0, kinglessReplacement = 0;
  for (let s = 1; s <= 500; s++) {
    for (const mode of ['pieces', 'everything']) {
      const seed = s * 131 + 7;
      const st = E.newGame(mode, seed);
      const wk = E.countKings(st.board, 'w'), bk = E.countKings(st.board, 'b');
      if (st.over && wk > 0 && bk > 0) bad++;
      if (st.seed !== seed && (!wk || !bk)) kinglessReplacement++;
      if (['w', 'b'].some(color => E.kingsOf(st.board, color).some(square =>
        E.isAttacked(st.board, Math.floor(square / 8), square % 8, E.opp(color))))) checked++;
    }
  }
  check('1000 new games: none over at start while both sides have kings', bad === 0, bad + ' born-mated');
  check('1000 new games: no king starts in check', checked === 0, checked + ' in check');
  check('1000 new games: rerolls never create a kingless start', kinglessReplacement === 0);
  const a = JSON.stringify(E.newGame('pieces', 42).board);
  const b = JSON.stringify(E.newGame('pieces', 42).board);
  check('newGame is deterministic (same seed, same board incl. re-rolls)', a === b);
}

console.log('Win / loss rules:');
{
  // no-king auto-loss at setup
  let foundWhiteZero = 0, foundBlackZero = 0;
  for (let s = 1; s <= 2000 && (foundWhiteZero < 1 || foundBlackZero < 1); s++) {
    const st = E.newGame('pieces', s);
    if (E.countKings(st.board, 'w') === 0) { check('0 white kings -> black wins immediately (seed ' + s + ')', st.over && st.winner === 'b'); foundWhiteZero++; }
    if (E.countKings(st.board, 'b') === 0) { check('0 black kings -> white wins immediately (seed ' + s + ')', st.over && st.winner === 'w'); foundBlackZero++; }
  }
  // multi-king: capturing ONE king does not end the game
  // Build a custom board: white K a1 + K b1, black K h8, white Q a2. White QxK is illegal? No — Q a2 to h8 is not a queen line.
  // Simpler: white: K e1, K e2, R a1; black: K a8. R a1xa8 captures the only black king -> white wins.
  const board = new Array(64).fill(null);
  board[60] = { t: 'K', c: 'w' }; board[52] = { t: 'K', c: 'w' }; board[56] = { t: 'R', c: 'w' };
  board[0] = { t: 'K', c: 'b' };
  const st = E.newGame('pieces', 1, board);
  check('custom 2-king board is not over at start', !st.over);
  const mv = E.doMove(st, { from: 56, to: 0 });
  check('rook captures last black king', !!mv && st.over && st.winner === 'w');
  // Capturing one of TWO kings leaves game running
  const board2 = new Array(64).fill(null);
  board2[60] = { t: 'K', c: 'w' };
  board2[56] = { t: 'R', c: 'w' };
  board2[0] = { t: 'K', c: 'b' }; board2[1] = { t: 'K', c: 'b' };
  const st2 = E.newGame('pieces', 1, board2);
  const mv2 = E.doMove(st2, { from: 56, to: 0 });
  check('capturing 1 of 2 kings does NOT end game', !!mv2 && !st2.over && E.countKings(st2.board, 'b') === 1);
  // User's bug (Nov 19, v1.2): capturing one king must NOT end the game
  // even when the remaining king is attacked with every escape covered.
  // White: K e1, R a1, B c3, P g6. Black: K a8, K h8. White Rxa8 leaves
  // Kh8 attacked by the rook (rank) and bishop (diagonal); g8 is covered
  // by the rook, g7 by the bishop, h7 by the pawn. Under the old checkmate
  // rule this ended the game with a black king still alive.
  const board3 = new Array(64).fill(null);
  board3[60] = { t: 'K', c: 'w' }; board3[56] = { t: 'R', c: 'w' };
  board3[42] = { t: 'B', c: 'w' }; board3[22] = { t: 'P', c: 'w' };
  board3[0] = { t: 'K', c: 'b' }; board3[7] = { t: 'K', c: 'b' };
  const st3 = E.newGame('pieces', 1, board3);
  const mv3 = E.doMove(st3, { from: 56, to: 0 });
  check('capturing 1 of 2 kings does NOT end game even when the other king is attacked on all escapes', !!mv3 && !st3.over && E.countKings(st3.board, 'b') === 1);
  check('the attacked king still has moves to play on', E.legalMoves(st3).length > 0);
}

console.log('Move legality:');
{
  // No check restriction (v1.2): a "pinned" piece may move, leaving the
  // king in check — and the king can then be captured like any other piece.
  // White K e1, white N e2 pinned by black R e8 down the file.
  const board = new Array(64).fill(null);
  board[60] = { t: 'K', c: 'w' }; board[52] = { t: 'N', c: 'w' };
  board[0] = { t: 'K', c: 'b' }; board[12] = { t: 'R', c: 'b' };
  const st = E.newGame('pieces', 1, board);
  const moves = E.legalMoves(st);
  const knightMoves = moves.filter(m => m.from === 52);
  check('pinned knight CAN move (no check restriction)', knightMoves.length > 0, 'got ' + knightMoves.length);
  const ng3 = E.doMove(st, { from: 52, to: 46 });
  check('knight moves off the file', !!ng3);
  const rxk = E.doMove(st, { from: 12, to: 60 });
  check('rook captures the king left in check — black wins', !!rxk && st.over && st.winner === 'b' && E.countKings(st.board, 'w') === 0);
  // Knight moves exist when not pinned
  const boardB = new Array(64).fill(null);
  boardB[60] = { t: 'K', c: 'w' }; boardB[52] = { t: 'N', c: 'w' }; boardB[4] = { t: 'K', c: 'b' };
  const stB = E.newGame('pieces', 1, boardB);
  check('unpinned knight has moves', E.legalMoves(stB).filter(m => m.from === 52).length > 0);
  // Pawn double move + en passant square, then capture
  const boardC = new Array(64).fill(null);
  boardC[60] = { t: 'K', c: 'w' }; boardC[52] = { t: 'P', c: 'w' }; boardC[35] = { t: 'P', c: 'b' };
  boardC[4] = { t: 'K', c: 'b' };
  const stC = E.newGame('pieces', 1, boardC);
  const dbl = E.doMove(stC, { from: 52, to: 36 });
  check('pawn double move works', !!dbl && stC.ep === 44);
  const epMoves = E.legalMoves(stC).filter(m => m.ep);
  check('en passant capture is offered', epMoves.length === 1 && epMoves[0].from === 35 && epMoves[0].to === 44);
  // Illegal move rejected
  const bad = E.doMove(stC, { from: 35, to: 34 });
  check('illegal move (pawn sideways) rejected', bad === null);
  // Promotion: white pawn a7 -> a8 promotes
  const boardD = new Array(64).fill(null);
  boardD[60] = { t: 'K', c: 'w' }; boardD[8] = { t: 'P', c: 'w' }; boardD[4] = { t: 'K', c: 'b' };
  const stD = E.newGame('pieces', 1, boardD);
  const pm = E.doMove(stD, { from: 8, to: 0, promotion: 'N' });
  check('promotion to knight works', !!pm && stD.board[0].t === 'N');
}

console.log('Full random games terminate sensibly (bot vs bot):');
{
  let wins = 0, draws = 0, errors = 0;
  for (let s = 1; s <= 30; s++) {
    try {
      const st = E.newGame(s % 2 ? 'pieces' : 'everything', s * 7919);
      let guard = 0;
      while (!st.over && guard < 2000) {
        const m = E.botMove(st, 'medium');
        if (!m) break;
        E.doMove(st, m); guard++;
      }
      if (st.over) { if (st.winner) wins++; else draws++; }
      else { errors++; console.log('  (seed ' + s + ' did not finish in 2000 plies — likely repetition guard)'); }
    } catch (e) { errors++; console.log('  ERROR seed ' + s + ': ' + e.message); }
  }
  check('30 bot-vs-bot games: 0 engine errors', errors === 0);
  check('bot games end in wins or draws (' + wins + ' wins, ' + draws + ' draws)', wins + draws === 30);
}

console.log('Castling (v1.2.2):');
{
  // The classic setup only: king on E1/E8, rook of the same colour on the
  // corner (A1/H1 for White, A8/H8 for Black), every square between empty.
  const castleBoard = (wk, wr, bk, br) => {
    const board = new Array(64).fill(null);
    if (wk !== null) board[wk] = { t: 'K', c: 'w' };
    if (wr !== null) board[wr] = { t: 'R', c: 'w' };
    if (bk !== null) board[bk] = { t: 'K', c: 'b' };
    if (br !== null) board[br] = { t: 'R', c: 'b' };
    return board;
  };
  const hasCastle = (st, from, to) =>
    E.legalMoves(st).some(m => m.from === from && m.to === to && m.castle);

  // White kingside: K e1 + R h1 -> K g1, R f1, recorded as O-O
  const st = E.newGame('pieces', 1, castleBoard(60, 63, 0, null));
  check('white kingside castle is offered (K e1, R h1, empty between)', hasCastle(st, 60, 62));
  const mv = E.doMove(st, { from: 60, to: 62 });
  check('kingside castle moves king to g1 and rook to f1',
    !!mv && mv.castle === 'K' && st.board[62] && st.board[62].t === 'K' && st.board[61] && st.board[61].t === 'R' && !st.board[60] && !st.board[63]);
  check('castling is recorded in history as a castle', st.history[0].castle === 'K');
  check('game continues after castling', !st.over);
  check('castling counts toward the fifty-move clock', st.halfmove === 1);

  // White queenside: K e1 + R a1 -> K c1, R d1
  const stQ = E.newGame('pieces', 1, castleBoard(60, 56, 0, null));
  check('white queenside castle is offered (K e1, R a1, empty between)', hasCastle(stQ, 60, 58));
  const mvQ = E.doMove(stQ, { from: 60, to: 58 });
  check('queenside castle moves king to c1 and rook to d1',
    !!mvQ && mvQ.castle === 'Q' && stQ.board[58].t === 'K' && stQ.board[59].t === 'R' && !stQ.board[60] && !stQ.board[56]);

  // Black kingside: after a white move, K e8 + R h8 -> K g8, R f8
  const stB = E.newGame('pieces', 1, castleBoard(56, null, 4, 7));
  const wmv = E.doMove(stB, { from: 56, to: 48 });
  check('white can move first on the black-castle board', !!wmv);
  check('black kingside castle is offered (K e8, R h8, empty between)', hasCastle(stB, 4, 6));
  const mvB = E.doMove(stB, { from: 4, to: 6 });
  check('black kingside castle moves king to g8 and rook to f8',
    !!mvB && mvB.castle === 'K' && stB.board[6].t === 'K' && stB.board[5].t === 'R' && !stB.board[4] && !stB.board[7]);

  // Black queenside: K e8 + R a8 -> K c8, R d8
  const stBQ = E.newGame('pieces', 1, castleBoard(56, null, 4, 0));
  E.doMove(stBQ, { from: 56, to: 48 });
  check('black queenside castle is offered (K e8, R a8, empty between)', hasCastle(stBQ, 4, 2));
  const mvBQ = E.doMove(stBQ, { from: 4, to: 2 });
  check('black queenside castle moves king to c8 and rook to d8',
    !!mvBQ && mvBQ.castle === 'Q' && stBQ.board[2].t === 'K' && stBQ.board[3].t === 'R' && !stBQ.board[4] && !stBQ.board[0]);

  // Blocked: a piece on f1 or g1 kills kingside; on b1 kills queenside
  const blockedF = E.newGame('pieces', 1, castleBoard(60, 63, 0, null));
  blockedF.board[61] = { t: 'N', c: 'w' };
  check('kingside castle NOT offered with a piece on f1', !hasCastle(blockedF, 60, 62));
  const blockedG = E.newGame('pieces', 1, castleBoard(60, 63, 0, null));
  blockedG.board[62] = { t: 'N', c: 'w' };
  check('kingside castle NOT offered with a piece on g1', !hasCastle(blockedG, 60, 62));
  const blockedB = E.newGame('pieces', 1, castleBoard(60, 56, 0, null));
  blockedB.board[57] = { t: 'N', c: 'w' };
  check('queenside castle NOT offered with a piece on b1', !hasCastle(blockedB, 60, 58));

  // Wrong squares: king not on E1, or rook not on the corner
  const wrongK = E.newGame('pieces', 1, castleBoard(59, 63, 0, null));
  check('no castle when the king is on d1 instead of e1', !E.legalMoves(wrongK).some(m => m.castle));
  const wrongR = E.newGame('pieces', 1, castleBoard(60, 62, 0, null));
  check('no castle when the rook is on g1 instead of h1', !E.legalMoves(wrongR).some(m => m.castle));
  const wrongColor = E.newGame('pieces', 1, castleBoard(60, null, 0, null));
  wrongColor.board[63] = { t: 'R', c: 'b' };
  check('no castle when the rook on h1 belongs to the opponent', !E.legalMoves(wrongColor).some(m => m.castle));

  // No check restriction (v1.2 spirit): the king may castle while in check.
  // Black rook on e7 attacks down the e-file, so e1 is in check.
  const inCheck = E.newGame('pieces', 1, castleBoard(60, 63, 0, 12));
  check('king in check still has the castle move', hasCastle(inCheck, 60, 62));

  // No "unmoved" rule: castle, walk the pieces back, castle again
  const stR = E.newGame('pieces', 1, castleBoard(60, 63, 0, null));
  E.doMove(stR, { from: 60, to: 62 }); // O-O: K g1, R f1
  E.doMove(stR, { from: 0, to: 8 }); // black king a8-a7
  E.doMove(stR, { from: 62, to: 53 }); // K g1-f2
  E.doMove(stR, { from: 8, to: 0 }); // black king back
  E.doMove(stR, { from: 53, to: 60 }); // K f2-e1
  E.doMove(stR, { from: 0, to: 8 }); // black king a8-a7
  E.doMove(stR, { from: 61, to: 63 }); // R f1-h1 (g1 empty now)
  E.doMove(stR, { from: 8, to: 0 }); // black king back
  check('castling is offered again once the pieces are back on E1/H1 (no unmoved rule)',
    hasCastle(stR, 60, 62));
}

console.log('Default interesting boards (v1.2.5):');
{
  const N = 2000;
  let minTotal = 64, maxTotal = 0, totalSum = 0, splitSum = 0, minSide = 64;
  let missingType = 0, zeroKings = 0, sidesWithPieces = 0;
  const t0 = Date.now();
  for(let s = 1; s <= N; s++){
    const {board} = E.genSetup('everything', s * 7919 + 13);
    const w = E.countPieces(board, 'w'), b = E.countPieces(board, 'b');
    const total = w + b;
    minTotal = Math.min(minTotal, total); maxTotal = Math.max(maxTotal, total);
    totalSum += total; splitSum += Math.abs(w - b); minSide = Math.min(minSide, w, b);
    for(const color of ['w', 'b']){
      const n = color === 'w' ? w : b;
      if(n === 0) continue;
      sidesWithPieces++;
      if(E.countKings(board, color) === 0) zeroKings++;
      const counts = E.pieceCounts(board, color);
      if(['Q', 'R', 'B', 'N', 'P'].some(t => counts[t] === 0)) missingType++;
    }
  }
  const dt = Date.now() - t0;
  check('default everything: totals stay in the full-board band (32-45)', minTotal >= 32 && maxTotal <= 45, 'min ' + minTotal + ' max ' + maxTotal);
  check('default everything: mean total is about 36', totalSum / N > 33 && totalSum / N < 39, 'mean ' + (totalSum / N).toFixed(2));
  check('default everything: each side gets at least 6 pieces', minSide >= 6, 'min side ' + minSide);
  check('default everything: the split stays balanced', splitSum / N < 6, 'mean |w-b| ' + (splitSum / N).toFixed(2));
  check('default everything: every side has one of each non-king piece', missingType === 0, missingType + ' sides missing a type');
  check('default everything: the zero-king rate is unchanged (about 5% per side)', zeroKings / sidesWithPieces > 0.035 && zeroKings / sidesWithPieces < 0.065, 'rate ' + (zeroKings / sidesWithPieces).toFixed(3));
  check('default everything: generation is fast (2000 boards)', dt < 3000, dt + 'ms');

  // Each square before 32 is decided by a notation picked at random
  // (each of the four equally likely; standard values mean 1, spread 1).
  // A piece lands when the drawn count is at least 1, so the place
  // chance per notation is 1 - P(count = 0) from its weight table.
  {
    const rng = E.mulberry32(13579);
    const counts = {gaussian: 0, poisson: 0, rayleigh: 0, uniform: 0};
    const picks = 10000;
    for(let i = 0; i < picks; i++) counts[E.pickNotation(rng)]++;
    for(const dist of ['gaussian', 'poisson', 'rayleigh', 'uniform']){
      check('notation pick ' + dist + ': each notation equally likely', Math.abs(counts[dist] / picks - 0.25) < 0.015, counts[dist] + '/' + picks);
    }
  }
  for(const dist of ['gaussian', 'poisson', 'rayleigh', 'uniform']){
    const weights = E.countWeights(dist, 1, 1, 8);
    const expected = 1 - weights[0] / weights.reduce((a, b) => a + b, 0);
    const rng = E.mulberry32(987654321);
    let placed = 0; const draws = 20000;
    for(let i = 0; i < draws; i++) if(E.drawNotationCount(dist, rng) >= 1) placed++;
    const rate = placed / draws;
    check('notation ' + dist + ': place chance matches its weight table', Math.abs(rate - expected) < 0.02, 'rate ' + rate.toFixed(3) + ' expected ' + expected.toFixed(3));
  }

  // Determinism: same seed, same board.
  const a = JSON.stringify(E.genSetup('everything', 12345).board);
  const b = JSON.stringify(E.genSetup('everything', 12345).board);
  check('default everything: same seed gives the same board', a === b);

  // Default Random Pieces: one of each non-king piece per side too.
  let missingPieces = 0;
  for(let s = 1; s <= 500; s++){
    const {board} = E.genSetup('pieces', s * 7919 + 13);
    for(const color of ['w', 'b']){
      const counts = E.pieceCounts(board, color);
      if(['Q', 'R', 'B', 'N', 'P'].some(t => counts[t] === 0)) missingPieces++;
    }
  }
  check('default pieces: every side has one of each non-king piece', missingPieces === 0, missingPieces + ' sides missing a type');

  // newGame starts reliably and quickly on the new boards.
  const STEP = 0x9E3779B9 >>> 0;
  let attempts = [], nulls = 0;
  for(let s = 1; s <= 100; s++){
    const seed = (s * 7919 + 13) >>> 0;
    const st = E.newGame('everything', seed);
    if(!st){ nulls++; continue; }
    let d = (st.seed - seed) >>> 0, found = -1;
    for(let a = 0; a < 1000; a++) if(((a * STEP) >>> 0) === d){ found = a; break; }
    attempts.push(found);
  }
  const meanAttempts = attempts.reduce((x, y) => x + y, 0) / Math.max(1, attempts.length);
  check('default everything: newGame never gives up (100 seeds)', nulls === 0, nulls + ' nulls');
  check('default everything: newGame finds an opening quickly', meanAttempts < 30 && Math.max(...attempts) < 500, 'mean ' + meanAttempts.toFixed(1) + ' max ' + Math.max(...attempts));

  // Advanced settings bypass: with a config, the old behaviour is intact.
  const axis = ['Q', 'R', 'K', 'B', 'N', 'P'];
  const pieces = Object.fromEntries(E.TYPES.map(type => [type, {distribution:'poisson', mean:1, spread:1}]));
  const config = {center:'K', axis, distribution:'uniform', scale:1, pieces};
  let advMin = 64, advMax = 0, advLopsided = 0, advMissing = 0;
  for(let s = 1; s <= 300; s++){
    const {board} = E.genSetup('everything', s * 7919 + 13, config);
    const w = E.countPieces(board, 'w'), b = E.countPieces(board, 'b');
    advMin = Math.min(advMin, w + b); advMax = Math.max(advMax, w + b);
    if(Math.abs(w - b) > 20) advLopsided++;
    for(const color of ['w', 'b']){
      const n = color === 'w' ? w : b;
      if(n === 0) continue;
      const counts = E.pieceCounts(board, color);
      if(['Q', 'R', 'B', 'N', 'P'].some(t => counts[t] === 0)) advMissing++;
    }
  }
  check('advanced config: total still spans the old 0-64 range', advMin < 10 && advMax > 50, 'min ' + advMin + ' max ' + advMax);
  check('advanced config: lopsided splits still happen', advLopsided > 0, advLopsided + ' of 300');
  check('advanced config: no type guarantee (some side misses a type)', advMissing > 0, advMissing + ' sides missing a type');
}

console.log('Serialization round-trip:');
{
  const st = E.newGame('everything', 99);
  E.doMove(st, E.botMove(st, 'easy') || { from: 0, to: 0 });
  const s2 = E.deserializeState(E.serializeState(st));
  check('state survives serialize/deserialize', JSON.stringify(s2.board) === JSON.stringify(st.board) && s2.turn === st.turn);
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
