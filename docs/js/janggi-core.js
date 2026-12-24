/*
 * 장기 — 순수 로직(node로 테스트).
 * 판은 가로 9 × 세로 10 교차점(90칸 배열, 0 = 왼쪽 위). 위쪽이 한(h, 빨강), 아래쪽이 초(c, 파랑).
 * 말은 "cR"처럼 진영+종류: K 궁(장), A 사, R 차, C 포, H 마, E 상, P 졸·병.
 * 초가 먼저 둔다. 둘 곳이 없으면(외통) 진다. 빅장은 다루지 않고, 200수가 지나면 점수(한 덤 1.5)로 가린다.
 * 증강 장기: 말 능력(aug)·칸 효과(field)는 AugmentCore가 다루고, 여기서는 수 생성에 끼워 넣는다.
 */
(function (root) {
  "use strict";
  const A = root.AugmentCore || (typeof require !== "undefined" ? require("./augment-core.js") : null);

  const W = 9, H = 10;
  const POINT = { K: 0, A: 3, R: 13, C: 7, H: 5, E: 3, P: 2 };
  const NAME = { K: "궁", A: "사", R: "차", C: "포", H: "마", E: "상", P: "졸" };
  const ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const MATE = 100000;
  const MOVE_LIMIT = 200;
  const GEO = { W: 9, H: 10, up: { c: -1, h: 1 } };
  /** 증강 규칙: 말마다 다른 강화, 증원 졸이 나오는 줄. 사·궁은 밀치기로 궁성 밖에 밀리지 않는다. */
  const RULES = {
    geo: GEO, king: "K", pawn: "P",
    upgrade: { P: "upSoldier", H: "upKnight", E: "upElephant", C: "upCannon" },
    minor: "PAEH", fixed: "KA",
    names: NAME,
    start: { P: 5, A: 2, E: 2, H: 2, C: 2, R: 2 },
    worth: POINT,
    summonRows: (side) => (side === "c" ? [5, 6] : [3, 4]),
    reviveRows: (side) => (side === "c" ? [9, 8, 7] : [0, 1, 2]),
    kingHit: (s) => { const k = kingSq(s.board, other(s.turn)); return k >= 0 && attacked(s, k, s.turn); },
    enemyTargets: (s) => pseudoMoves(s, s.turn === "c" ? "h" : "c").map((m) => m.to),
  };

  const on = (r, c) => r >= 0 && r < H && c >= 0 && c < W;
  const other = (side) => (side === "c" ? "h" : "c");
  const palace = (r, c) => c >= 3 && c <= 5 && (r <= 2 || r >= 7);
  const isCenter = (r, c) => c === 4 && (r === 1 || r === 8);
  /** 궁성 안 대각선을 따라 (r,c)에서 한 칸 갈 수 있나. 대각선은 늘 가운데 점을 지난다. */
  const diagOK = (r, c, dr, dc) => palace(r, c) && palace(r + dr, c + dc) && (isCenter(r, c) || isCenter(r + dr, c + dc));

  /** 차림: "마상마상"처럼 바깥(왼쪽)부터 마·상 순서. */
  function initial(choSetup = "마상상마", hanSetup = "마상상마") {
    const board = Array(W * H).fill(null);
    const back = (side, row, setup) => {
      const [a, b, c, d] = setup.split("").map((ch) => (ch === "마" ? "H" : "E"));
      ["R", a, b, "A", null, "A", c, d, "R"].forEach((k, col) => { if (k) board[row * W + col] = side + k; });
    };
    back("h", 0, hanSetup); back("c", 9, choSetup);
    board[1 * W + 4] = "hK"; board[8 * W + 4] = "cK";
    for (const col of [1, 7]) { board[2 * W + col] = "hC"; board[7 * W + col] = "cC"; }
    for (const col of [0, 2, 4, 6, 8]) { board[3 * W + col] = "hP"; board[6 * W + col] = "cP"; }
    return { board, turn: "c", ply: 0, aug: {}, field: {} };
  }

  function pseudoMoves(s, side) {
    const board = s.board, out = [];
    const forward = side === "c" ? -1 : 1;
    for (let sq = 0; sq < W * H; sq++) {
      const p = board[sq];
      if (!p || p[0] !== side || (s.aug && s.aug[sq] && A.frozen(s, sq))) continue; // 얼어 있으면 못 움직이고 공격도 못 함
      const r = (sq / W) | 0, c = sq % W, kind = p[1];
      const start0 = out.length;
      const addSq = (to) => {
        if (board[to] && (board[to][0] === side || A.shielded(s, to))) return; // 철갑·성역은 잡을 수 없다
        out.push({ from: sq, to, piece: p, capture: board[to] });
      };
      const add = (rr, cc) => addSq(rr * W + cc);
      const at = (rr, cc) => board[rr * W + cc];

      if (kind === "K" || kind === "A") {
        for (const [dr, dc] of ORTH) if (on(r + dr, c + dc) && palace(r + dr, c + dc)) add(r + dr, c + dc);
        for (const [dr, dc] of DIAG) if (diagOK(r, c, dr, dc)) add(r + dr, c + dc);
      } else if (kind === "P") {
        for (const [dr, dc] of [[forward, 0], [0, -1], [0, 1]]) if (on(r + dr, c + dc)) add(r + dr, c + dc);
        for (const dc of [-1, 1]) if (diagOK(r, c, forward, dc)) add(r + forward, c + dc);
      } else if (kind === "H" || kind === "E") {
        const steps = kind === "H" ? 1 : 2; // 직선 한 칸 뒤 대각선으로 마는 1칸, 상은 2칸
        for (const [dr, dc] of ORTH) {
          if (!on(r + dr, c + dc) || at(r + dr, c + dc)) continue;
          for (const s of [-1, 1]) {
            const ddr = dr || s, ddc = dc || s; // 나아가던 방향 + 옆
            let rr = r + dr, cc = c + dc, blocked = false;
            for (let i = 1; i <= steps; i++) {
              rr += ddr; cc += ddc;
              if (!on(rr, cc)) { blocked = true; break; }
              if (i < steps && at(rr, cc)) { blocked = true; break; }
            }
            if (!blocked) add(rr, cc);
          }
        }
      } else { // 차·포: 직선 + 궁성 대각선
        const rays = ORTH.map((d) => [d, false]).concat(DIAG.map((d) => [d, true]));
        for (const [[dr, dc], diagonal] of rays) {
          let rr = r, cc = c, jumped = false;
          for (;;) {
            if (diagonal ? !diagOK(rr, cc, dr, dc) : !on(rr + dr, cc + dc)) break;
            rr += dr; cc += dc;
            const q = at(rr, cc);
            if (kind === "R") {
              add(rr, cc);
              if (q) break;
            } else if (!jumped) {
              if (q) { if (q[1] === "C") break; jumped = true; } // 포는 포를 넘지 못한다
            } else {
              if (q) { if (q[1] !== "C") add(rr, cc); break; } // 포는 포를 잡지 못한다
              add(rr, cc);
            }
          }
        }
      }
      if (s.aug && s.aug[sq]) {
        const normal = new Set(out.slice(start0).map((m) => m.to));
        for (const to of A.extraTargets(s, GEO, sq)) if (!normal.has(to)) addSq(to);
      }
    }
    return out;
  }

  function attacked(s, sq, by) {
    return pseudoMoves(s, by).some((m) => m.to === sq);
  }

  const kingSq = (board, side) => board.indexOf(side + "K");
  const inCheck = (s, side = s.turn) => { const k = kingSq(s.board, side); return k >= 0 && attacked(s, k, other(side)); };

  function makeMove(s, m) {
    const board = s.board.slice();
    let aug = A.moveAug(s, [], []), field;
    if (!m.pass) {
      board[m.to] = board[m.from]; board[m.from] = null;
      aug = A.moveAug(s, [[m.from, m.to]], [m.to]);
      ({ field } = A.afterMove(s, board, aug, m.to, s.aug && s.aug[m.to]));
    } else ({ field } = A.afterMove(s, board, aug, -1));
    return { board, turn: other(s.turn), ply: s.ply + 1, aug, field };
  }

  /** 자기 궁이 잡히지 않는 수. 둘 곳은 없는데 장군도 아니면 한수쉼({pass:true})만 남는다. */
  function legalMoves(s) {
    if (kingSq(s.board, s.turn) < 0) return []; // 궁을 잡혔으면 끝
    const list = pseudoMoves(s, s.turn).filter((m) => {
      const next = makeMove(s, m);
      return !attacked(next, kingSq(next.board, s.turn), next.turn);
    });
    if (!list.length && !inCheck(s)) return [{ pass: true }];
    return list;
  }

  /** 남은 말 점수. 한은 후수라 덤 1.5점. */
  function score(board) {
    const pts = { c: 0, h: 1.5 };
    for (const p of board) if (p) pts[p[0]] += POINT[p[1]];
    return pts;
  }

  function status(s) {
    // 증강(빙결이 풀리는 등)으로 궁이 잡히는 일이 생기면 그대로 끝난다
    if (kingSq(s.board, s.turn) < 0) return { over: true, result: "kingTaken", winner: other(s.turn), check: false };
    const moves = legalMoves(s), check = inCheck(s);
    if (!moves.length) return { over: true, result: "checkmate", winner: other(s.turn), check };
    if (s.ply >= MOVE_LIMIT) {
      const pts = score(s.board);
      return { over: true, result: "points", winner: pts.c > pts.h ? "c" : "h", check, points: pts };
    }
    return { over: false, result: null, winner: null, check };
  }

  // ---------- 컴퓨터 ----------
  function evaluate(s, side) {
    const board = s.board;
    let v = A.value(s, side);
    for (let sq = 0; sq < W * H; sq++) {
      const p = board[sq];
      if (!p || p[1] === "K") continue;
      const r = (sq / W) | 0, c = sq % W;
      let x = POINT[p[1]] * 100;
      if (p[1] === "P") x += (p[0] === "c" ? 6 - r : r - 3) * 8; // 나아간 졸·병
      if (p[1] === "H" || p[1] === "C" || p[1] === "R") x += (4 - Math.abs(4 - c)) * 3;
      v += p[0] === side ? x : -x;
    }
    return v;
  }

  const order = (m) => (m.capture ? (m.capture[1] === "K" ? 1e6 : POINT[m.capture[1]] * 10) - POINT[m.piece[1]] : 0);

  function search(s, depth, alpha, beta, ply) {
    if (s.board.indexOf(s.turn + "K") < 0) return -MATE + ply;
    if (depth === 0) return evaluate(s, s.turn);
    const moves = legalMoves(s);
    if (!moves.length) return -MATE + ply;
    moves.sort((a, b) => order(b) - order(a));
    for (const m of moves) {
      const v = -search(makeMove(s, m), depth - 1, -beta, -alpha, ply + 1);
      if (v >= beta) return beta;
      if (v > alpha) alpha = v;
    }
    return alpha;
  }

  const LEVELS = { easy: { depth: 1, noise: 150 }, normal: { depth: 2, noise: 20 }, hard: { depth: 3, noise: 0 } };

  function bestMove(s, level = "normal", rand = Math.random) {
    const { depth, noise } = LEVELS[level] || LEVELS.normal;
    const moves = legalMoves(s).sort((a, b) => order(b) - order(a));
    let best = null, bestScore = -Infinity, alpha = -MATE - 1;
    for (const m of moves) {
      const v = -search(makeMove(s, m), depth - 1, -MATE - 1, noise ? MATE + 1 : -alpha, 1) + rand() * noise;
      if (v > bestScore) { bestScore = v; best = m; }
      if (!noise && v > alpha) alpha = v;
    }
    return best;
  }

  const offerAugments = (s, rand) => A.offer(s, RULES, rand);
  const applyAugment = (s, id, sq, rand) => A.apply(s, id, sq, RULES, rand);
  const augmentTargets = (s, id) => A.targets(s, id, RULES);
  const augmentDesc = (id) => A.describe(id, RULES);
  const aiAugment = (s, offers, rand = Math.random) =>
    A.aiPick(s, offers, RULES, (n) => {
      const moves = legalMoves(n);
      return moves.length && !moves[0].pass ? evaluate(n, n.turn) + moves.length * 3 : -MATE;
    }, rand);

  const api = { RULES, augmentDesc, offerAugments, applyAugment, augmentTargets, aiAugment, W, H, NAME, POINT, initial, pseudoMoves, legalMoves, makeMove, status, inCheck, score, bestMove, palace, other };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.JanggiCore = api;
})(typeof window !== "undefined" ? window : globalThis);
