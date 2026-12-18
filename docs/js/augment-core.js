/*
 * 증강(체스·장기 공용) — 순수 로직(node로 테스트).
 * 매 턴 수를 두기 전에 증강 카드 3장 중 하나를 골라 내 말에 능력을 붙인다.
 * 상태(s)는 { board, aug, ply, turn } 모양이고, 말은 "wP" "cR"처럼 첫 글자가 진영이다.
 * aug는 { 칸번호: [{ id, until? }] } — 말이 움직이면 능력도 따라간다.
 * field는 { 칸번호: { id, side, until? } } — 판 위 칸에 깔리는 효과(함정·성역). 말이 아니라 칸에 붙는다.
 */
(function (root) {
  "use strict";

  const LIST = {
    leap: { id: "leap", name: "도약", icon: "🐎", type: "ability", value: 60, desc: "L자(나이트·마 걸음)로 다른 말을 뛰어넘어 움직입니다." },
    step: { id: "step", name: "만보", icon: "👣", type: "ability", value: 45, desc: "8방향 어디로나 한 칸 움직일 수 있습니다." },
    dash: { id: "dash", name: "질주", icon: "💨", type: "ability", value: 70, desc: "상하좌우 직선으로 3칸까지 달립니다(가로막히면 멈춤)." },
    slash: { id: "slash", name: "사선", icon: "⚔️", type: "ability", value: 55, desc: "대각선으로 2칸까지 움직입니다(가로막히면 멈춤)." },
    shield: { id: "shield", name: "철갑", icon: "🛡️", type: "ability", value: 40, turns: 4, desc: "상대의 다음 두 턴 동안 잡히지 않습니다." },
    promote: { id: "promote", name: "진급", icon: "⬆️", type: "instant", desc: "한 단계 강한 말로 바뀝니다(능력은 그대로)." },
    trap: { id: "trap", name: "함정", icon: "🕳️", type: "field", value: 35, desc: "빈칸에 함정을 깝니다. 상대 말(왕·궁 제외)이 밟으면 사라집니다." },
    sanctuary: { id: "sanctuary", name: "성역", icon: "✨", type: "field", value: 30, turns: 6, desc: "칸 하나를 상대 세 턴 동안 성역으로 만듭니다. 그 칸의 내 말(왕·궁 제외)은 잡히지 않습니다." },
    summon: { id: "summon", name: "증원", icon: "➕", type: "global", desc: "내 진영 빈칸에 졸(폰)을 하나 불러냅니다." },
  };
  const IDS = Object.keys(LIST);
  const KNIGHT = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  const ALL8 = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  const ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];

  /** sq의 말이 id 능력을 지금 쓸 수 있나(철갑은 기한이 남아 있어야). */
  function has(s, sq, id) {
    const list = s.aug && s.aug[sq];
    return !!list && list.some((a) => a.id === id && (a.until === undefined || a.until > s.ply));
  }
  const live = (e, ply) => e.until === undefined || e.until > ply;
  /** 잡히지 않는 말인가: 철갑, 또는 내 성역 위(왕·궁은 성역이 지켜 주지 않는다). */
  function shielded(s, sq) {
    if (has(s, sq, "shield")) return true;
    const f = s.field && s.field[sq], p = s.board[sq];
    return !!f && !!p && f.id === "sanctuary" && f.side === p[0] && p[1] !== "K" && live(f, s.ply);
  }

  /** 능력으로 더 갈 수 있는 칸들. geo = { W, H }. 잡히지 않는(철갑) 상대 말 칸은 뺀다. */
  function extraTargets(s, geo, sq) {
    const list = s.aug && s.aug[sq];
    if (!list || !list.length) return [];
    const { W, H } = geo, b = s.board, side = b[sq][0];
    const r = (sq / W) | 0, c = sq % W, out = new Set();
    const ok = (rr, cc) => rr >= 0 && rr < H && cc >= 0 && cc < W;
    const free = (to) => !b[to] || (b[to][0] !== side && !shielded(s, to));
    const jumps = (offs) => { for (const [dr, dc] of offs) if (ok(r + dr, c + dc) && free((r + dr) * W + c + dc)) out.add((r + dr) * W + c + dc); };
    const slides = (dirs, max) => {
      for (const [dr, dc] of dirs) {
        for (let i = 1; i <= max && ok(r + dr * i, c + dc * i); i++) {
          const to = (r + dr * i) * W + c + dc * i;
          if (free(to)) out.add(to);
          if (b[to]) break;
        }
      }
    };
    if (has(s, sq, "leap")) jumps(KNIGHT);
    if (has(s, sq, "step")) jumps(ALL8);
    if (has(s, sq, "dash")) slides(ORTH, 3);
    if (has(s, sq, "slash")) slides(DIAG, 2);
    return [...out];
  }

  /** 수를 둔 뒤의 aug. moves = [[from, to], ...](캐슬링이면 룩도), removed = 잡혀 사라진 칸들. */
  function moveAug(s, moves, removed) {
    const aug = {};
    for (const [k, list] of Object.entries(s.aug || {})) {
      const live = list.filter((a) => a.until === undefined || a.until > s.ply);
      if (live.length) aug[k] = live;
    }
    for (const sq of removed) delete aug[sq];
    const carried = moves.map(([from, to]) => [to, aug[from]]);
    for (const [from] of moves) delete aug[from];
    for (const [to, list] of carried) if (list) aug[to] = list;
    return aug;
  }

  /**
   * 말이 to에 내려선 뒤: 상대 함정이면 말(왕·궁 제외)이 사라지고 함정도 없어진다. 기한 지난 칸 효과는 치운다.
   * board·aug는 수를 둔 뒤의 것(새 배열·객체, 여기서 고쳐도 된다). 돌려주는 값: { field, trapped }
   */
  function afterMove(s, board, aug, to) {
    const field = {};
    for (const [k, f] of Object.entries(s.field || {})) if (live(f, s.ply + 1)) field[k] = f;
    const f = field[to], p = board[to];
    let trapped = false;
    if (f && f.id === "trap" && p && f.side !== p[0]) {
      delete field[to];
      if (p[1] !== "K") { board[to] = null; delete aug[to]; trapped = true; }
    }
    return { field, trapped };
  }

  /**
   * 게임마다 다른 것. rules = {
   *   geo: {W,H}, king: "K", pawn: "P",
   *   upgrade: { 종류: 진급 후 종류 },
   *   summonRows(side): 증원 졸이 나올 줄들
   * }
   */
  function targets(s, id, rules) {
    const side = s.turn, out = [];
    if (LIST[id].type === "global") return [];
    if (id === "trap") return s.board.map((p, sq) => (!p && !(s.field && s.field[sq]) ? sq : -1)).filter((sq) => sq >= 0);
    if (id === "sanctuary") { // 빈칸이나 내 말(왕·궁 제외) 칸에만
      return s.board.map((p, sq) => (!(s.field && s.field[sq]) && (!p || (p[0] === side && p[1] !== rules.king)) ? sq : -1)).filter((sq) => sq >= 0);
    }
    for (let sq = 0; sq < s.board.length; sq++) {
      const p = s.board[sq];
      if (!p || p[0] !== side || p[1] === rules.king) continue;
      if (id === "promote" ? rules.upgrade[p[1]] : !has(s, sq, id)) out.push(sq);
    }
    return out;
  }

  function summonSquares(s, rules) {
    const { W } = rules.geo, out = [];
    for (const row of rules.summonRows(s.turn)) for (let c = 0; c < W; c++) if (!s.board[row * W + c]) out.push(row * W + c);
    return out;
  }

  /** 쓸 수 있는 증강인가(대상이 하나라도 있나). */
  const usable = (s, id, rules) => (LIST[id].type === "global" ? summonSquares(s, rules).length > 0 : targets(s, id, rules).length > 0);

  /** 증강 카드 n장(서로 다름, 쓸 수 있는 것만). */
  function offer(s, rules, rand = Math.random, n = 3) {
    const pool = IDS.filter((id) => usable(s, id, rules));
    const out = [];
    while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
    return out;
  }

  /** 증강을 붙인 새 상태(차례는 그대로). 증원은 sq 대신 rand로 빈칸을 고른다(sq를 주면 그 칸). */
  function apply(s, id, sq, rules, rand = Math.random) {
    const board = s.board.slice(), aug = Object.assign({}, s.aug), field = Object.assign({}, s.field);
    const def = LIST[id];
    let at = sq;
    if (def.type === "global") {
      const free = summonSquares(s, rules);
      if (!free.length) throw new Error("증원할 빈칸이 없음");
      at = free.includes(sq) ? sq : free[Math.floor(rand() * free.length)];
      board[at] = s.turn + rules.pawn;
    } else {
      if (!targets(s, id, rules).includes(sq)) throw new Error("증강을 붙일 수 없는 말");
      if (def.type === "field") field[sq] = def.turns ? { id, side: s.turn, until: s.ply + def.turns } : { id, side: s.turn };
      else if (def.type === "instant") board[sq] = s.turn + rules.upgrade[board[sq][1]];
      else aug[sq] = (aug[sq] || []).concat(def.turns ? { id, until: s.ply + def.turns } : { id });
    }
    return Object.assign({}, s, { board, aug, field, lastAug: { side: s.turn, id, sq: at } });
  }

  /** side 쪽 능력 점수(평가용). */
  function value(s, side) {
    let v = 0;
    for (const [k, list] of Object.entries(s.aug || {})) {
      const p = s.board[k];
      if (!p) continue;
      for (const a of list) if (live(a, s.ply)) v += (p[0] === side ? 1 : -1) * LIST[a.id].value;
    }
    for (const [k, f] of Object.entries(s.field || {})) {
      if (!live(f, s.ply)) continue;
      const p = s.board[k], sign = f.side === side ? 1 : -1;
      if (f.id === "sanctuary") v += p && p[0] === f.side ? sign * LIST.sanctuary.value : 0;
      else v += sign * LIST.trap.value;
    }
    return v;
  }

  /** 컴퓨터가 고른다: 모든 (카드, 대상)을 score(새 상태)로 매겨 가장 좋은 것. 없으면 null. */
  function aiPick(s, offers, rules, score, rand = Math.random) {
    let best = null, bestScore = -Infinity;
    for (const id of offers) {
      let cands = LIST[id].type === "global" ? [null] : targets(s, id, rules);
      let hits = null;
      if (id === "trap" || id === "sanctuary") {
        // 함정은 상대가 갈 수 있는 칸에, 성역은 내 말이 있는 칸에만 놓아 본다
        hits = {};
        for (const to of rules.enemyTargets(s)) hits[to] = (hits[to] || 0) + 1;
        cands = cands.filter((sq) => (id === "trap" ? hits[sq] : s.board[sq] && s.board[sq][0] === s.turn && s.board[sq][1] !== rules.king));
      }
      for (const sq of cands) {
        const next = apply(s, id, sq, rules, rand);
        const bonus = id === "trap" ? hits[sq] * 12 : id === "sanctuary" ? (hits[sq] ? 40 : 0) : 0;
        const v = score(next) + bonus + rand() * 5;
        if (v > bestScore) { bestScore = v; best = { id, sq: next.lastAug.sq, state: next }; }
      }
    }
    return best;
  }

  const api = { LIST, IDS, has, shielded, extraTargets, moveAug, afterMove, targets, usable, offer, apply, value, aiPick };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.AugmentCore = api;
})(typeof window !== "undefined" ? window : globalThis);
