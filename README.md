# 🎲 RNG Chess

**A free browser chess variant. Every game is a new roll. No two boards alike.**

**Version 1.2.5** — v1.2 rules (penalized-Binomial king counts, opening filter, custom piece distributions, Xabinski reveal), plus a language switcher: English, Português, Español, 简体中文， 日本語， Français, 한국어. Castling works, but only the classic way: a king on its home square (E1/E8) and a rook on A1/H1 (A8/H8) with every square between them empty. The default boards come out full and varied (see Mode 2).

Play it right now — no sign-up, no download, no cost. PC, mobile, and (probably not) your calculator.

## The game

Normal chess moves. Completely abnormal starting positions.

### Mode 1 — Random Pieces
All 16 pieces per side spawn on the normal starting squares (ranks 1–2 for White, 7–8 for Black) — but **which** piece lands on each square is completely random. Multiple kings, zero kings, five queens… anything goes.

### Mode 2 — RANDOM EVERYTHING
Piece count is random. Piece types are random. Squares are random. But the **default** board is always a full, interesting match: squares are walked in random order and each square is decided by a mathematical notation picked at random — Gaussian, Poisson, Rayleigh or Uniform, each equally likely — using the standard values (mean 1, spread 1); a piece lands when the drawn count is at least 1 (place chances: Gaussian 0.743, Poisson 0.632, Rayleigh 0.822, Uniform 0.750). Once 32 pieces are down, the chance of no piece jumps to 85% (only 15% to place) — so boards land at 32–44 pieces (mean ~35) instead of near-empty; the split is dealt 6 pieces a side minimum and the rest 50/50; and each side is guaranteed at least one queen, rook, bishop, knight and pawn (kings follow the pure-random Binomial minus 10% per extra king — see below). If a king starts in check it is nudged to a safe square (one step, or a swap with an own piece) so the game starts clean and fast. If you start with no king, you lose on the spot. **Advanced settings bypass all of this** — a custom configuration keeps the old behaviour exactly (random total 0–64, random split, types from your distributions, no guarantees).

### The rules that make it work
- **Win by killing kings.** If a side has several kings, **all** of them must be captured. Capturing one just thins the herd.
- **King counts follow the pure-random Binomial** (p = 1/6 per piece, the old uniform type roll) minus 10% per extra king beyond the first. Before opening filters, each side with pieces has a 5% chance of zero kings. Two or three kings is the most common result (mean ~2.5 per side), and the penalty cuts the tail off at 11 kings. An empty side always has zero kings.
- **Opening filter.** A roll is discarded if any king starts in check or both sides have kings and White has no move. If any first White move can put a king in check, the roll has a 10% chance of being accepted. Replacement boards must give both sides a king. After 1,000 rejected rolls, the game asks the player to try again.
- **Otherwise, normal chess.** Pawns, knights, bishops, rooks, queens and kings move the usual way. Pawns promote on the last rank (you pick the piece). En passant works.
- **Castling** works, but only the classic way: a king on its home square (E1 for White, E8 for Black) and a rook of the same colour on A1 or H1 (A8 or H8 for Black), with every square between them empty. Then the king moves two squares toward the rook and the rook jumps over to the other side, exactly like normal chess. No "king and rook must not have moved" rule and no check restriction — the setup itself is the only condition.
- **Kings are captured like any other piece.** If your king is attacked and you don't save it, it dies — you lose only when your last king falls. There is no checkmate.
- **Only the last king matters:** the game ends only when a side loses its last king. If a side has no moves at all, that's stalemate — a draw. Threefold repetition and the 50-move rule are draws too.
- **White moves first.** The room creator plays White; colours swap on rematch.
- Every setup is generated from a visible **seed**, so a board can be reproduced and verified.

## How to play

| Button | What it does |
|---|---|
| **Create room** | Generates a 4-letter room code. Send it to a friend — they type it in and join. |
| **Join room** | Enter a friend's room code. |
| **Play anyone** | Matchmaking: you either wait in a lobby slot or join a stranger already waiting in one. |
| **Play the bot** | Solo vs a bot (Easy = random, Medium = greedy). |
| **Local 2-player** | Same screen, pass & play. |

A room link also works: open `https://<your-site>/?room=KQ7B` and the code is filled in for you.

## Languages

The language switcher sits at the top of the page (EN | PT | ES | ZH | JA | FR | KO) on every screen — menu and game. Your choice is saved in the browser; on first visit it follows your browser's language. Player names and room codes are never translated. "Xabinski" is never translated — the name stays exactly as Henrique wrote it in every language.

## $0 architecture — how multiplayer is free

There is **no game server**. The whole game is one static file (`index.html`):

- **Hosting:** Cloudflare Pages (free tier) serves the static site.
- **Multiplayer:** peer-to-peer WebRTC via [PeerJS](https://peerjs.com/)'s free public broker (`0.peerjs.com`). Room codes are PeerJS peer IDs; moves travel directly between the two browsers. Nothing about your game is stored anywhere.
- **Sync that heals itself:** every move sends the full board state (not just the move), the other side acknowledges it, unacknowledged states are resent automatically, the joiner keeps asking for the board until it arrives, and both sides compare board fingerprints every few seconds — a lost message repairs itself instead of desyncing the game. Proven by `test/sync.test.js`, which runs two copies of the real page script over a fake network that drops messages.
- **Cost:** $0. No database, no backend to keep awake, no accounts.

Because the game is fully client-side, it also works offline for bot and local games (once loaded).

## Run it locally

```bash
# any static server works — the game is a single file
python3 -m http.server 8000
# open http://localhost:8000/
```

Tests (engine only, no browser needed):

```bash
node test/engine.test.js   # 112 checks: setups, penalized-Binomial king counts, distributions, opening filter, multi-king wins, pins, en passant, promotion, v1.2 draws, bot games
node test/bot.test.js      # 533 bot games, 0 failures
node test/sync.test.js     # 18 checks: two clients stay in sync over a lossy link, incl. custom setups
node test/i18n.test.js     # 55 checks: 7 languages, switching, persistence, browser-language detection, Xabinski name pin, Xabinski quote translates
```

## Deploy to Cloudflare Pages ($0)

**Option A — dashboard (easiest, 2 minutes)**
1. Push this repo to GitHub.
2. Cloudflare dashboard → Workers & Pages → Create → Pages → Connect to Git.
3. Pick this repo. Framework preset: **None**. Build command: *(empty)*. Output directory: `/` (the repo root — `index.html` is there).
4. Deploy. You get `https://rng-chess.pages.dev` free.

**Option B — CLI**
```bash
npm install -g wrangler
wrangler login
wrangler pages deploy . --project-name rng-chess
```

**Custom domain (optional):** Pages → Custom domains → add yours. Still free.

## Optional: server-authoritative rooms (Cloudflare Worker + Durable Object)

The PeerJS path above is the default and needs nothing else. If you later want rooms that survive a player refreshing, or server-side matchmaking, `worker/` contains a minimal Durable Object relay (one object per room, WebSocket broadcast + stored state). It is **not required** to play, and it is not wired into `index.html` by default.

```bash
cd worker
npx wrangler deploy   # needs a free Cloudflare account; Durable Objects free tier applies
```

See `worker/README.md` for details.

## Files

```
index.html            the whole game (engine + UI + multiplayer + i18n), single file
test/engine.test.js   engine unit tests (node)
test/bot.test.js      bot stress test (node)
test/sync.test.js     two-client sync test over a fake lossy network (node)
test/i18n.test.js     language-switcher tests: keys, switching, persistence, Xabinski pin (node)
worker/               optional Cloudflare Worker + Durable Object relay
wrangler.toml         Cloudflare Pages/Workers config
README.md             this file
LICENSE               MIT
```

## License

MIT — do what you want with it.
