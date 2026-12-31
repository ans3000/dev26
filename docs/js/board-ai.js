/*
 * 체스·장기 공용 컴퓨터 — 순수 로직(node로 테스트).
 * 난이도 1~10. 낮은 단계는 얕게 읽고 실수를 섞고, 높은 단계는 정해진 시간 안에서 점점 깊이 읽는다.
 *
 * game = {
 *   legal(s), pseudo(s): 규칙에 맞는 수 / 왕이 잡히는지는 따지지 않은 수,
 *   make(s, m), alive(s): 둘 차례의 왕이 살아 있나, safe(next, side): 방금 둔 side의 왕이 안전한가,
 *   inCheck(s), evaluate(s): 둘 차례 쪽 점수, gain(m): 먼저 읽어 볼 순서(클수록 먼저),
 *   terminal(s): 무승부·판정이면 점수 아니면 null, stuck(s): 둘 곳이 없지만 장군은 아닐 때의 점수
 * }
 */
(function (root) {
  "use strict";
  const MATE = 100000, INF = MATE + 1;
  const QUIET_DEPTH = 4; // 깊이가 끝난 뒤 잡는 수만 더 읽어 보는 한도

  // depth: 읽는 깊이, noise: 점수에 섞는 흔들림, blunder: 아무 수나 둘 확률,
  // sure: 시간과 상관없이 끝까지 읽는 깊이, time: 그보다 깊이 읽을 때의 시간 한도(ms)
  const LEVELS = {
    1: { depth: 1, noise: 300, blunder: 0.4 },
    2: { depth: 1, noise: 180, blunder: 0.15 },
    3: { depth: 1, noise: 80, blunder: 0 },
    4: { depth: 2, noise: 100, blunder: 0 },
    5: { depth: 2, noise: 40, blunder: 0 },
    6: { depth: 2, noise: 5, blunder: 0 },
    7: { depth: 3, noise: 5, blunder: 0 },
    8: { depth: 4, sure: 3, time: 1200 },
    9: { depth: 6, sure: 3, time: 2500 },
    10: { depth: 20, sure: 3, time: 5000 },
  };
  const OLD_NAMES = { easy: 3, normal: 5, hard: 7 }; // 예전 저장값
  /** 저장값·선택값을 1~10으로. 알 수 없으면 5. */
  function levelOf(value) {
    const n = OLD_NAMES[value] || Math.round(Number(value));
    return n >= 1 && n <= 10 ? n : 5;
  }

  const TIME_UP = { timeUp: true };
  const noisy = (m) => !!(m.capture || m.promo);
  const same = (a, b) => !!a && !!b && a.from === b.from && a.to === b.to && a.promo === b.promo;

  /** 탐색기 하나(한 번 생각할 때마다 새로 만든다). */
  function searcher(game, now) {
    const killers = []; // 같은 깊이에서 상대를 끊어 냈던 조용한 수
    let deadline = Infinity, nodes = 0, maxPly = 0, rested = 0;

    const sorted = (moves, first) => {
      const key = (m) => (same(m, first) ? 1e7 : game.gain(m));
      return moves.map((m) => [key(m), m]).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
    };
    const tick = () => { if ((++nodes & 127) === 0 && now() > deadline) throw TIME_UP; };

    function quiesce(s, alpha, beta, depth, ply) {
      tick();
      if (!game.alive(s)) return -MATE + ply;
      const stand = game.evaluate(s);
      if (stand >= beta) return beta;
      if (stand > alpha) alpha = stand;
      if (depth === 0) return alpha;
      for (const m of sorted(game.pseudo(s).filter(noisy))) {
        const next = game.make(s, m);
        if (!game.safe(next, s.turn)) continue;
        const v = -quiesce(next, -beta, -alpha, depth - 1, ply + 1);
        if (v >= beta) return beta;
        if (v > alpha) alpha = v;
      }
      return alpha;
    }

    // 제너레이터라서 읽는 도중에도 이따금 yield 해 화면에 차례를 넘긴다
    function* search(s, depth, alpha, beta, ply) {
      tick();
      if (nodes - rested > 100) { rested = nodes; yield; }
      if (!game.alive(s)) return -MATE + ply;
      const end = game.terminal(s);
      if (end !== null) return end;
      if (depth <= 0) {
        if (ply > maxPly || !game.inCheck(s)) return quiesce(s, alpha, beta, QUIET_DEPTH, ply);
        depth = 1; // 장군이 걸린 채로는 멈추지 않고 한 수 더 읽는다
      }
      let legal = 0;
      for (const m of sorted(game.pseudo(s), killers[ply])) {
        const next = game.make(s, m);
        if (!game.safe(next, s.turn)) continue;
        legal++;
        let v;
        if (legal === 1) v = -(yield* search(next, depth - 1, -beta, -alpha, ply + 1));
        else {
          // 뒤쪽의 조용한 수는 한 단계 얕게, 좁은 창으로 확인하고 좋아 보이면 제대로 다시 읽는다
          const cut = depth >= 3 && legal > 4 && !noisy(m) ? 1 : 0;
          v = -(yield* search(next, depth - 1 - cut, -alpha - 1, -alpha, ply + 1));
          if (v > alpha && (cut || v < beta)) v = -(yield* search(next, depth - 1, -beta, -alpha, ply + 1));
        }
        if (v >= beta) { if (!noisy(m)) killers[ply] = m; return beta; }
        if (v > alpha) alpha = v;
      }
      if (!legal) return game.inCheck(s) ? -MATE + ply : game.stuck(s);
      return alpha;
    }

    return {
      sorted,
      limit(until) { deadline = until; },
      * score(s, m, depth, alpha, beta) {
        maxPly = depth + 3;
        return -(yield* search(game.make(s, m), depth - 1, -beta, -alpha, 1));
      },
    };
  }

  /**
   * 한 수를 고른다. 화면이 멈추지 않게 읽는 도중 이따금 yield 하는 제너레이터이고, 돌려주는 값이 둘 수다.
   */
  function* think(game, s, level = 5, rand = Math.random, now = Date.now) {
    const opt = LEVELS[levelOf(level)], ai = searcher(game, now);
    let moves = ai.sorted(game.legal(s));
    if (moves.length <= 1) return moves[0] || null;

    if (!opt.time) {
      if (opt.blunder && rand() < opt.blunder) return moves[Math.floor(rand() * moves.length)];
      let best = null, top = -Infinity;
      for (const m of moves) {
        // 흔들림만큼 뒤진 수도 뽑힐 수 있으므로 그만큼 창을 낮춰 정확한 점수를 얻는다
        const v = (yield* ai.score(s, m, opt.depth, Math.max(-INF, top - opt.noise - 1), INF)) + rand() * opt.noise;
        if (v > top) { top = v; best = m; }
      }
      return best;
    }

    const start = now();
    let best = moves[0];
    for (let depth = 1; depth <= opt.depth; depth++) {
      if (depth > opt.sure) ai.limit(start + opt.time);
      let alpha = -INF, found = null;
      try {
        for (const m of moves) {
          let v = yield* ai.score(s, m, depth, found ? alpha : -INF, found ? alpha + 1 : INF);
          if (found && v > alpha) v = yield* ai.score(s, m, depth, alpha, INF);
          if (v > alpha || !found) { alpha = v; found = m; }
        }
      } catch (e) {
        if (e !== TIME_UP) throw e;
        return found || best; // 가장 좋던 수부터 읽으므로, 중간에 끊겨도 찾은 것까지는 믿을 수 있다
      }
      best = found;
      moves = [best, ...moves.filter((m) => m !== best)];
      if (Math.abs(alpha) > MATE - 100) break; // 외통을 찾았다
    }
    return best;
  }

  /** 멈추지 않고 끝까지 생각한다(테스트용). */
  function bestMove(...args) {
    const steps = think(...args);
    let r = steps.next();
    while (!r.done) r = steps.next();
    return r.value;
  }

  /** 증강 카드를 고를 때 점수에 섞을 흔들림. 낮은 난이도일수록 엉뚱한 카드를 고른다. */
  const augmentNoise = (level) => LEVELS[levelOf(level)].noise || 0;

  const api = { MATE, LEVELS, levelOf, think, bestMove, augmentNoise };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.BoardAI = api;
})(typeof window !== "undefined" ? window : globalThis);
