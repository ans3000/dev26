/*
 * 테트리스 — 순수 로직(node로 테스트).
 * 판은 가로 10 × 세로 22(위 2줄은 숨은 줄). 7종 가방 뽑기, SRS 회전(벽차기), 홀드, 고스트, 바닥 유예 0.5초.
 */
(function (root) {
  "use strict";
  const Common = root.Common || (typeof require !== "undefined" ? require("./common.js") : null);
  const W = 10, H = 22, HIDDEN = 2;
  const LOCK_MS = 500, MAX_RESETS = 15; // 바닥에 닿은 뒤 굳기까지의 시간과, 움직여서 그 시간을 되돌릴 수 있는 횟수
  const LINE_SCORE = [0, 100, 300, 500, 800];
  const KINDS = "IOTSZJL";
  const BASE = {
    I: ["....", "####", "....", "...."], O: ["##", "##"], T: [".#.", "###", "..."],
    S: [".##", "##.", "..."], Z: ["##.", ".##", "..."], J: ["#..", "###", "..."], L: ["..#", "###", "..."],
  };
  const turnRight = (rows) => rows.map((_, r) => rows.map((_, c) => rows[rows.length - 1 - c][r]).join(""));
  /** SHAPES[종류][회전 0~3] = [[행, 열], ...] */
  const SHAPES = {};
  for (const k of KINDS) {
    let rows = BASE[k];
    SHAPES[k] = [0, 1, 2, 3].map(() => {
      const cells = [];
      rows.forEach((row, r) => [...row].forEach((ch, c) => { if (ch === "#") cells.push([r, c]); }));
      rows = turnRight(rows);
      return cells;
    });
  }
  // SRS 벽차기: "이전회전>다음회전" → 차례로 시도할 [오른쪽, 위] 이동
  const KICK = {
    "0>1": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]], "1>0": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
    "1>2": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]], "2>1": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    "2>3": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]], "3>2": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    "3>0": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]], "0>3": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  };
  const KICK_I = {
    "0>1": [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]], "1>0": [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
    "1>2": [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]], "2>1": [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
    "2>3": [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]], "3>2": [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
    "3>0": [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]], "0>3": [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
  };

  /** 레벨에서 한 칸 떨어지는 데 걸리는 시간(ms). */
  const fallMs = (level) => Math.max(16, Math.pow(0.8 - (level - 1) * 0.007, level - 1) * 1000);

  /** 새 게임. 상태는 아래 함수들이 직접 고친다. rng(n)은 0~n-1 정수. */
  function create(startLevel = 1, rng = Common.randomInt) {
    const g = {
      rng, board: Array.from({ length: H }, () => Array(W).fill(null)), queue: [], hold: null, held: false,
      startLevel, level: startLevel, lines: 0, score: 0, combo: -1, backToBack: false,
      piece: null, over: false, fall: 0, lock: 0, resets: 0, last: null,
    };
    spawn(g, next(g));
    return g;
  }

  /** 다음 조각. 7종을 한 번씩 섞은 가방을 이어 붙인다. */
  function next(g) {
    while (g.queue.length < 7) g.queue.push(...Common.shuffle([...KINDS], g.rng));
    return g.queue.shift();
  }

  function spawn(g, kind) {
    g.piece = { kind, rot: 0, r: 0, c: kind === "O" ? 4 : 3 };
    g.fall = 0; g.lock = 0; g.resets = 0;
    if (!fits(g, g.piece)) g.over = true;
  }

  const cells = (p) => SHAPES[p.kind][p.rot].map(([r, c]) => [p.r + r, p.c + c]);
  const fits = (g, p) => cells(p).every(([r, c]) => r >= 0 && r < H && c >= 0 && c < W && !g.board[r][c]);
  const grounded = (g) => !fits(g, { ...g.piece, r: g.piece.r + 1 });

  /** 조각을 옮긴다. 바닥에 닿아 있었으면 굳는 시간을 되돌린다(횟수 제한). */
  function place(g, p) {
    const wasDown = grounded(g);
    g.piece = p;
    if (wasDown && g.resets < MAX_RESETS) { g.lock = 0; g.resets++; }
    return true;
  }
  function move(g, dc) {
    if (g.over) return false;
    const p = { ...g.piece, c: g.piece.c + dc };
    return fits(g, p) && place(g, p);
  }
  /** dir: 1 = 시계 방향, -1 = 반시계 방향. */
  function rotate(g, dir) {
    if (g.over || g.piece.kind === "O") return false;
    const from = g.piece.rot, rot = (from + dir + 4) % 4;
    for (const [dx, up] of (g.piece.kind === "I" ? KICK_I : KICK)[`${from}>${rot}`]) {
      const p = { ...g.piece, rot, c: g.piece.c + dx, r: g.piece.r - up };
      if (fits(g, p)) return place(g, p);
    }
    return false;
  }
  /** 한 칸 내리기(누르고 있는 동안). 칸마다 1점. */
  function softDrop(g) {
    if (g.over || grounded(g)) return false;
    g.piece = { ...g.piece, r: g.piece.r + 1 };
    g.fall = 0; g.score += 1;
    return true;
  }
  /** 바닥까지 내려 바로 굳힌다. 칸마다 2점. */
  function hardDrop(g) {
    if (g.over) return;
    const r = ghostRow(g);
    g.score += (r - g.piece.r) * 2;
    g.piece = { ...g.piece, r };
    settle(g);
  }
  function ghostRow(g) {
    let r = g.piece.r;
    while (fits(g, { ...g.piece, r: r + 1 })) r++;
    return r;
  }
  /** 조각 보관. 한 조각에 한 번만. */
  function hold(g) {
    if (g.over || g.held) return false;
    const kind = g.piece.kind;
    spawn(g, g.hold || next(g));
    g.hold = kind; g.held = true;
    return true;
  }

  /** 조각을 굳히고 줄을 지운 뒤 다음 조각을 낸다. g.last = { rows, name, gain } 는 화면 효과용. */
  function settle(g) {
    const at = cells(g.piece);
    for (const [r, c] of at) g.board[r][c] = g.piece.kind;
    const rows = [];
    g.board.forEach((row, r) => { if (row.every(Boolean)) rows.push(r); });
    const n = rows.length, level = g.level;
    let gain = 0;
    if (n) {
      g.combo++;
      const again = n === 4 && g.backToBack;
      gain = LINE_SCORE[n] * level * (again ? 1.5 : 1) + 50 * g.combo * level;
      g.backToBack = n === 4;
      const kept = g.board.filter((_, r) => !rows.includes(r));
      g.board = Array.from({ length: n }, () => Array(W).fill(null)).concat(kept);
      g.score += gain;
      g.lines += n;
      g.level = Math.max(g.startLevel, Math.min(20, 1 + Math.floor(g.lines / 10)));
    } else g.combo = -1;
    g.last = { rows, gain, combo: g.combo };
    g.held = false;
    if (at.every(([r]) => r < HIDDEN)) { g.over = true; return; } // 보이는 판 위에서 굳으면 끝
    spawn(g, next(g));
  }

  /** ms만큼 시간을 보낸다. */
  function tick(g, ms) {
    if (g.over) return;
    if (grounded(g)) {
      g.lock += ms;
      if (g.lock >= LOCK_MS) settle(g);
      return;
    }
    g.fall += ms;
    const step = fallMs(g.level);
    while (g.fall >= step && !grounded(g)) {
      g.fall -= step;
      g.piece = { ...g.piece, r: g.piece.r + 1 };
    }
  }

  const api = { W, H, HIDDEN, KINDS, SHAPES, LOCK_MS, create, cells, fits, move, rotate, softDrop, hardDrop, ghostRow, hold, tick, fallMs };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.TetrisCore = api;
})(typeof window !== "undefined" ? window : globalThis);
