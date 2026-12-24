/*
 * 오셀로 — 순수 로직(node로 테스트).
 * 판은 24×24(576칸) 배열, 1 = 흑, -1 = 백, 0 = 빈칸. 흑이 먼저 둔다.
 * 컴퓨터는 칸 가중치 + 둘 곳 수 + 돌 수(막판)로 평가하는 알파-베타 탐색.
 */
(function (root) {
  "use strict";

  const DIRS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  const N = 24, CELLS = N * N;
  // 칸 가중치: 모서리는 크게, 모서리 옆(X·C 칸)은 깎고, 가장자리는 조금 더한다
  const WEIGHT = Array.from({ length: CELLS }, (_, i) => {
    const r = (i / N) | 0, c = i % N;
    const er = Math.min(r, N - 1 - r), ec = Math.min(c, N - 1 - c); // 가장자리까지 거리
    if (er === 0 && ec === 0) return 120;
    if (er <= 1 && ec <= 1) return er === 1 && ec === 1 ? -40 : -20;
    if (er === 0 || ec === 0) return 10;
    if (er === 1 || ec === 1) return -5;
    return 3;
  });

  function initial() {
    const board = Array(CELLS).fill(0), m = N / 2;
    board[(m - 1) * N + m - 1] = -1; board[(m - 1) * N + m] = 1;
    board[m * N + m - 1] = 1; board[m * N + m] = -1;
    return { board, turn: 1 };
  }

  /** idx에 side가 두면 뒤집히는 칸들(없으면 빈 배열). */
  function flips(board, idx, side) {
    if (board[idx]) return [];
    const r = (idx / N) | 0, c = idx % N, out = [];
    for (const [dr, dc] of DIRS) {
      const line = [];
      let rr = r + dr, cc = c + dc;
      while (rr >= 0 && rr < N && cc >= 0 && cc < N && board[rr * N + cc] === -side) {
        line.push(rr * N + cc); rr += dr; cc += dc;
      }
      if (line.length && rr >= 0 && rr < N && cc >= 0 && cc < N && board[rr * N + cc] === side) out.push(...line);
    }
    return out;
  }

  function moves(board, side) {
    const out = [];
    for (let i = 0; i < CELLS; i++) if (!board[i] && flips(board, i, side).length) out.push(i);
    return out;
  }

  /** 둔 뒤 상태. 다음 차례가 둘 곳이 없으면 차례를 넘기고(pass: true), 둘 다 없으면 over. */
  function play(s, idx) {
    const f = flips(s.board, idx, s.turn);
    if (!f.length) throw new Error("둘 수 없는 칸");
    const board = s.board.slice();
    board[idx] = s.turn;
    for (const i of f) board[i] = s.turn;
    return advance({ board, turn: -s.turn });
  }

  function advance(s) {
    if (moves(s.board, s.turn).length) return Object.assign(s, { pass: false, over: false });
    if (moves(s.board, -s.turn).length) return Object.assign(s, { turn: -s.turn, pass: true, over: false });
    return Object.assign(s, { pass: false, over: true });
  }

  function count(board) {
    let black = 0, white = 0;
    for (const v of board) { if (v === 1) black++; else if (v === -1) white++; }
    return { black, white };
  }

  /** side 쪽에서 본 점수. */
  function evaluate(board, side) {
    const empty = board.filter((v) => !v).length;
    let pos = 0, disc = 0;
    for (let i = 0; i < CELLS; i++) {
      if (!board[i]) continue;
      pos += WEIGHT[i] * board[i] * side;
      disc += board[i] * side;
    }
    const mob = moves(board, side).length - moves(board, -side).length;
    return empty <= 16 ? disc * 10 + pos : pos + mob * 8;
  }

  function search(board, side, depth, alpha, beta, passed) {
    const list = moves(board, side);
    if (!list.length) {
      if (passed) { const d = count(board); return (d.black - d.white) * side * 1000; } // 끝: 돌 수로 승부
      return -search(board, -side, depth, -beta, -alpha, true);
    }
    if (depth === 0) return evaluate(board, side);
    list.sort((a, b) => WEIGHT[b] - WEIGHT[a]);
    if (list.length > BEAM) list.length = BEAM; // 판이 커서 둘 곳이 많다: 좋은 칸 위주로만 읽는다
    for (const idx of list) {
      const next = board.slice();
      next[idx] = side;
      for (const i of flips(board, idx, side)) next[i] = side;
      const v = -search(next, -side, depth - 1, -beta, -alpha, false);
      if (v >= beta) return beta;
      if (v > alpha) alpha = v;
    }
    return alpha;
  }

  const BEAM = 12;
  const LEVELS = { easy: { depth: 1, noise: 60 }, normal: { depth: 2, noise: 6 }, hard: { depth: 3, noise: 0 } }; // 판이 커서 얕게 읽는다

  function bestMove(s, level = "normal", rand = Math.random) {
    const { depth, noise } = LEVELS[level] || LEVELS.normal;
    const empty = s.board.filter((v) => !v).length;
    const d = level === "hard" && empty <= 8 ? empty : depth; // 막판은 끝까지 읽는다
    let best = -1, bestScore = -Infinity;
    for (const idx of moves(s.board, s.turn)) {
      const next = s.board.slice();
      next[idx] = s.turn;
      for (const i of flips(s.board, idx, s.turn)) next[i] = s.turn;
      const v = -search(next, -s.turn, d - 1, -Infinity, Infinity, false) + rand() * noise;
      if (v > bestScore) { bestScore = v; best = idx; }
    }
    return best;
  }

  const api = { N, initial, flips, moves, play, count, evaluate, bestMove };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.OthelloCore = api;
})(typeof window !== "undefined" ? window : globalThis);
