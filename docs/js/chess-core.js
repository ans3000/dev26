/*
 * 체스 — 순수 로직(node로 테스트).
 * 판은 64칸 배열(0 = a8, 63 = h1), 말은 "wP" "bK"처럼 색+종류 두 글자.
 * 캐슬링·앙파상·승진·체크메이트·스테일메이트를 다루고, 컴퓨터는 알파-베타 탐색으로 둔다.
 * 증강 체스: 말 능력(aug)·칸 효과(field)는 AugmentCore가 다루고, 여기서는 수 생성·공격 판정에 끼워 넣는다.
 */
(function (root) {
  "use strict";
  const A = root.AugmentCore || (typeof require !== "undefined" ? require("./augment-core.js") : null);
  const GEO = { W: 8, H: 8, up: { w: -1, b: 1 } };
  /** 증강 규칙: 말마다 다른 강화, 증원 폰이 나오는 줄(백은 3·2랭크, 흑은 6·7랭크). */
  const RULES = {
    geo: GEO, king: "K", pawn: "P",
    upgrade: { P: "upPawn", N: "upKnight", B: "upBishop", R: "upRook" },
    minor: "PNB",
    names: { K: "킹", Q: "퀸", R: "룩", B: "비숍", N: "나이트", P: "폰" },
    start: { P: 8, N: 2, B: 2, R: 2, Q: 1 },
    worth: { P: 1, N: 3, B: 3, R: 5, Q: 9 },
    summonRows: (side) => (side === "w" ? [5, 6] : [1, 2]),
    reviveRows: (side) => (side === "w" ? [7, 6] : [0, 1]),
    kingHit: (s) => { const k = kingSq(s.board, other(s.turn)); return k >= 0 && attacked(s, k, s.turn); },
    enemyTargets: (s) => pseudoMoves(Object.assign({}, s, { turn: other(s.turn), ep: -1 })).map((m) => m.to),
  };

  const VALUE = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 0 };
  const KNIGHT = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  const KING = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  const ROOK = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const BISHOP = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const MATE = 100000;

  const on = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
  const other = (color) => (color === "w" ? "b" : "w");
  const sqName = (sq) => "abcdefgh"[sq & 7] + (8 - (sq >> 3));

  function initial() {
    const back = "RNBQKBNR";
    const board = Array(64).fill(null);
    for (let c = 0; c < 8; c++) {
      board[c] = "b" + back[c]; board[8 + c] = "bP";
      board[48 + c] = "wP"; board[56 + c] = "w" + back[c];
    }
    return { board, turn: "w", castle: { wK: true, wQ: true, bK: true, bQ: true }, ep: -1, half: 0, ply: 0, aug: {}, field: {} };
  }

  /** FEN 앞 네 칸(배치·차례·캐슬링·앙파상)으로 상태를 만든다. 테스트·연습용. */
  function fromFEN(fen) {
    const [rows, turn, castling, ep] = fen.trim().split(/\s+/);
    const board = [];
    for (const ch of rows.replace(/\//g, "")) {
      if (/\d/.test(ch)) for (let i = 0; i < +ch; i++) board.push(null);
      else board.push((ch === ch.toUpperCase() ? "w" : "b") + ch.toUpperCase());
    }
    const castle = { wK: castling.includes("K"), wQ: castling.includes("Q"), bK: castling.includes("k"), bQ: castling.includes("q") };
    const epSq = ep && ep !== "-" ? (8 - +ep[1]) * 8 + "abcdefgh".indexOf(ep[0]) : -1;
    return { board, turn, castle, ep: epSq, half: 0, ply: 0, aug: {}, field: {} };
  }

  /** sq 칸을 by 색이 공격하고 있는가(증강 능력 포함). */
  function attacked(s, sq, by) {
    const b = s.board, r = sq >> 3, c = sq & 7;
    // 얼어 있는 말은 공격하지 못한다
    const is = (at, piece) => b[at] === piece && !(s.aug && s.aug[at] && A.frozen(s, at));
    for (const k in s.aug) if (b[k] && b[k][0] === by && A.extraTargets(s, GEO, +k).includes(sq)) return true;
    const pr = by === "w" ? r + 1 : r - 1; // 백 폰은 위(r-1)를 공격하므로 공격자는 아래 줄에 있다
    for (const dc of [-1, 1]) if (on(pr, c + dc) && is(pr * 8 + c + dc, by + "P")) return true;
    for (const [dr, dc] of KNIGHT) if (on(r + dr, c + dc) && is((r + dr) * 8 + c + dc, by + "N")) return true;
    for (const [dr, dc] of KING) if (on(r + dr, c + dc) && is((r + dr) * 8 + c + dc, by + "K")) return true;
    for (const [dirs, kinds] of [[ROOK, "RQ"], [BISHOP, "BQ"]]) {
      for (const [dr, dc] of dirs) {
        let rr = r + dr, cc = c + dc;
        while (on(rr, cc)) {
          const p = b[rr * 8 + cc];
          if (p) { if (p[0] === by && kinds.includes(p[1]) && is(rr * 8 + cc, p)) return true; break; }
          rr += dr; cc += dc;
        }
      }
    }
    return false;
  }

  const kingSq = (b, color) => b.indexOf(color + "K");
  const inCheck = (s, color = s.turn) => { const k = kingSq(s.board, color); return k >= 0 && attacked(s, k, other(color)); };

  /** 자기 킹이 잡히는지는 따지지 않은 수 목록. */
  function pseudoMoves(s) {
    const b = s.board, t = s.turn, out = [];
    for (let sq = 0; sq < 64; sq++) {
      const p = b[sq];
      if (!p || p[0] !== t || (s.aug && s.aug[sq] && A.frozen(s, sq))) continue; // 얼어 있으면 못 움직인다
      const r = sq >> 3, c = sq & 7, kind = p[1];
      const start0 = out.length;
      const add = (to, extra) => {
        if (b[to] && A.shielded(s, to)) return; // 철갑·성역: 잡을 수 없다
        out.push(Object.assign({ from: sq, to, piece: p, capture: b[to] }, extra));
      };
      if (kind === "P") {
        const dir = t === "w" ? -1 : 1, start = t === "w" ? 6 : 1, last = t === "w" ? 0 : 7;
        const push = (to, extra = {}) => {
          if ((to >> 3) === last) for (const promo of "QRBN") add(to, Object.assign({ promo }, extra));
          else add(to, extra);
        };
        const f = sq + dir * 8;
        if (on(r + dir, c) && !b[f]) {
          push(f);
          if (r === start && !b[f + dir * 8]) add(f + dir * 8, { double: true });
        }
        for (const dc of [-1, 1]) {
          if (!on(r + dir, c + dc)) continue;
          const to = (r + dir) * 8 + c + dc;
          if (b[to] && b[to][0] !== t) push(to);
          else if (to === s.ep && !A.shielded(s, to + (t === "w" ? 8 : -8))) add(to, { enpassant: true, capture: other(t) + "P" });
        }
      } else if (kind === "N" || kind === "K") {
        for (const [dr, dc] of kind === "N" ? KNIGHT : KING) {
          if (!on(r + dr, c + dc)) continue;
          const to = (r + dr) * 8 + c + dc;
          if (!b[to] || b[to][0] !== t) add(to);
        }
        if (kind === "K") {
          const home = t === "w" ? 60 : 4, opp = other(t);
          if (sq === home && !attacked(s, home, opp)) {
            if (s.castle[t + "K"] && !b[home + 1] && !b[home + 2] && b[home + 3] === t + "R" &&
                !attacked(s, home + 1, opp) && !attacked(s, home + 2, opp)) add(home + 2, { castle: "K" });
            if (s.castle[t + "Q"] && !b[home - 1] && !b[home - 2] && !b[home - 3] && b[home - 4] === t + "R" &&
                !attacked(s, home - 1, opp) && !attacked(s, home - 2, opp)) add(home - 2, { castle: "Q" });
          }
        }
      } else {
        const dirs = kind === "R" ? ROOK : kind === "B" ? BISHOP : ROOK.concat(BISHOP);
        for (const [dr, dc] of dirs) {
          let rr = r + dr, cc = c + dc;
          while (on(rr, cc)) {
            const to = rr * 8 + cc;
            if (b[to]) { if (b[to][0] !== t) add(to); break; }
            add(to);
            rr += dr; cc += dc;
          }
        }
      }
      if (s.aug && s.aug[sq]) {
        const normal = new Set(out.slice(start0).map((m) => m.to));
        const last = t === "w" ? 0 : 7;
        for (const to of A.extraTargets(s, GEO, sq)) {
          if (!normal.has(to)) add(to, kind === "P" && (to >> 3) === last ? { promo: "Q" } : {});
        }
      }
    }
    return out;
  }

  /** 수를 둔 새 상태(원래 상태는 그대로). */
  function makeMove(s, m) {
    const b = s.board.slice(), t = s.turn;
    b[m.to] = m.promo ? t + m.promo : b[m.from];
    b[m.from] = null;
    if (m.enpassant) b[m.to + (t === "w" ? 8 : -8)] = null;
    if (m.castle === "K") { b[m.to - 1] = b[m.to + 1]; b[m.to + 1] = null; }
    if (m.castle === "Q") { b[m.to + 1] = b[m.to - 2]; b[m.to - 2] = null; }
    const victim = m.enpassant ? m.to + (t === "w" ? 8 : -8) : -1;
    const moved = [[m.from, m.to]];
    if (m.castle === "K") moved.push([m.to + 1, m.to - 1]);
    if (m.castle === "Q") moved.push([m.to - 2, m.to + 1]);
    const aug = A.moveAug(s, moved, [m.to, victim]);
    const capAug = s.aug && (s.aug[m.to] || (victim >= 0 && s.aug[victim]));
    const { field } = A.afterMove(s, b, aug, m.to, capAug);
    const castle = Object.assign({}, s.castle);
    if (m.piece[1] === "K") { castle[t + "K"] = false; castle[t + "Q"] = false; }
    for (const [sq, key] of [[63, "wK"], [56, "wQ"], [7, "bK"], [0, "bQ"]]) {
      if (m.from === sq || m.to === sq) castle[key] = false;
    }
    return {
      board: b, turn: other(t), castle,
      ep: m.double ? (m.from + m.to) / 2 : -1,
      half: m.piece[1] === "P" || m.capture ? 0 : s.half + 1,
      ply: (s.ply || 0) + 1, aug, field,
    };
  }

  function legalMoves(s) {
    if (kingSq(s.board, s.turn) < 0) return []; // 킹을 잡혔으면 끝
    return pseudoMoves(s).filter((m) => {
      const next = makeMove(s, m);
      return !attacked(next, kingSq(next.board, s.turn), next.turn);
    });
  }

  function insufficient(b) {
    const rest = b.filter((p) => p && p[1] !== "K");
    return rest.length === 0 || (rest.length === 1 && "NB".includes(rest[0][1]));
  }

  /** { over, result: "checkmate"|"stalemate"|"draw50"|"material"|null, winner, check } */
  function status(s) {
    // 증강(빙결이 풀리는 등)으로 킹이 잡히는 일이 생기면 그대로 끝난다
    if (kingSq(s.board, s.turn) < 0) return { over: true, result: "kingTaken", winner: other(s.turn), check: false };
    const moves = legalMoves(s), check = inCheck(s);
    if (!moves.length) return { over: true, result: check ? "checkmate" : "stalemate", winner: check ? other(s.turn) : null, check };
    if (s.half >= 100) return { over: true, result: "draw50", winner: null, check };
    if (insufficient(s.board)) return { over: true, result: "material", winner: null, check };
    return { over: false, result: null, winner: null, check };
  }

  // ---------- 컴퓨터 ----------
  const center = (sq) => 7 - (Math.abs(3.5 - (sq >> 3)) + Math.abs(3.5 - (sq & 7))); // 0~6, 가운데일수록 크다

  /** 둘 차례 쪽에서 본 점수. */
  function evaluate(s) {
    let score = 0;
    const b = s.board;
    for (let sq = 0; sq < 64; sq++) {
      const p = b[sq];
      if (!p) continue;
      const k = p[1], rank = p[0] === "w" ? 7 - (sq >> 3) : sq >> 3; // 자기 진영 기준 몇 줄 나아갔나
      let v = VALUE[k];
      if (k === "P") v += rank * rank * 2 + ((sq & 7) >= 2 && (sq & 7) <= 5 ? rank * 3 : 0);
      else if (k === "N" || k === "B") v += center(sq) * 5 - (rank === 0 ? 10 : 0);
      else if (k === "Q") v += center(sq) * 2;
      else if (k === "K") v += rank === 0 && ((sq & 7) <= 2 || (sq & 7) >= 6) ? 20 : -rank * 8;
      score += p[0] === s.turn ? v : -v;
    }
    return score + A.value(s, s.turn);
  }

  const order = (m) => (m.capture ? (m.capture[1] === "K" ? 1e6 : VALUE[m.capture[1]] * 10) - VALUE[m.piece[1]] : 0) + (m.promo ? VALUE[m.promo] : 0);
  const sorted = (moves) => moves.sort((a, b) => order(b) - order(a));

  function quiesce(s, alpha, beta, depth) {
    if (kingSq(s.board, s.turn) < 0) return -MATE;
    const stand = evaluate(s);
    if (stand >= beta) return beta;
    if (alpha < stand) alpha = stand;
    if (depth === 0) return alpha;
    for (const m of sorted(legalMoves(s).filter((x) => x.capture || x.promo))) {
      const v = -quiesce(makeMove(s, m), -beta, -alpha, depth - 1);
      if (v >= beta) return beta;
      if (v > alpha) alpha = v;
    }
    return alpha;
  }

  function search(s, depth, alpha, beta, ply) {
    if (kingSq(s.board, s.turn) < 0) return -MATE + ply;
    const moves = legalMoves(s);
    if (!moves.length) return inCheck(s) ? -MATE + ply : 0;
    if (s.half >= 100) return 0;
    if (depth === 0) return quiesce(s, alpha, beta, 2);
    for (const m of sorted(moves)) {
      const v = -search(makeMove(s, m), depth - 1, -beta, -alpha, ply + 1);
      if (v >= beta) return beta;
      if (v > alpha) alpha = v;
    }
    return alpha;
  }

  const LEVELS = { easy: { depth: 1, noise: 120 }, normal: { depth: 2, noise: 15 }, hard: { depth: 3, noise: 0 } };

  /** 컴퓨터의 수. rand()는 0~1 난수(테스트에서 고정 가능). */
  function bestMove(s, level = "normal", rand = Math.random) {
    const { depth, noise } = LEVELS[level] || LEVELS.normal;
    let best = null, bestScore = -Infinity, alpha = -MATE - 1;
    for (const m of sorted(legalMoves(s))) {
      // 흔들기(noise)가 없으면 앞서 찾은 최선보다 나은지만 본다(창을 좁혀 빠르게)
      const v = -search(makeMove(s, m), depth - 1, -MATE - 1, noise ? MATE + 1 : -alpha, 1) + rand() * noise;
      if (v > bestScore) { bestScore = v; best = m; }
      if (!noise && v > alpha) alpha = v;
    }
    return best;
  }

  /** 증강 카드 3장. */
  const offerAugments = (s, rand) => A.offer(s, RULES, rand);
  const applyAugment = (s, id, sq, rand) => A.apply(s, id, sq, RULES, rand);
  const augmentTargets = (s, id) => A.targets(s, id, RULES);
  const augmentDesc = (id) => A.describe(id, RULES);
  /** 컴퓨터의 증강 선택: 평가 + 둘 수 있는 수의 개수. */
  const aiAugment = (s, offers, rand = Math.random) => A.aiPick(s, offers, RULES, (n) => {
    const moves = legalMoves(n).length;
    return moves ? evaluate(n) + moves * 4 : -MATE; // 내 증강으로 내가 막히는 수는 피한다
  }, rand);

  const api = { RULES, augmentDesc, offerAugments, applyAugment, augmentTargets, aiAugment, initial, fromFEN, legalMoves, makeMove, status, inCheck, attacked, bestMove, evaluate, sqName, other };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ChessCore = api;
})(typeof window !== "undefined" ? window : globalThis);
