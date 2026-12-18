/*
 * 증강(체스·장기 공용) — 순수 로직(node로 테스트).
 * 정해 둔 턴마다 수를 두기 전에 증강 카드 3장 중 하나를 고른다.
 * 상태(s)는 { board, aug, field, ply, turn } 모양이고, 말은 "wP" "cR"처럼 첫 글자가 진영이다.
 * aug는 { 칸번호: [{ id, until? }] } — 말에 붙은 능력·상태(빙결 등). 말이 움직이면 따라간다.
 * field는 { 칸번호: { id, side, until? } } — 판 위 칸에 깔리는 효과(함정·성역).
 * until은 ply 기준 기한: 내 차례(ply p)에 쓴 "상대 n턴 동안"은 until = p + 2n.
 *
 * 카드 종류(type)
 *   ability 내 말에 능력   instant 내 말을 바로 바꿈   global 대상 없이 바로
 *   field   칸 효과        enemy   상대 말 하나에 마법   area 3×3 범위 마법   revive 빈칸에 부활
 */
(function (root) {
  "use strict";

  const RARITY = { common: { name: "일반", weight: 6 }, rare: { name: "희귀", weight: 3 }, epic: { name: "전설", weight: 1 } };

  const LIST = {
    // 말 능력
    leap: { name: "도약", icon: "🐎", type: "ability", rarity: "common", value: 60, desc: "L자(나이트·마 걸음)로 다른 말을 뛰어넘어 움직입니다." },
    step: { name: "만보", icon: "👣", type: "ability", rarity: "common", value: 45, desc: "8방향 어디로나 한 칸 움직일 수 있습니다." },
    dash: { name: "질주", icon: "💨", type: "ability", rarity: "common", value: 70, desc: "상하좌우 직선으로 3칸까지 달립니다(가로막히면 멈춤)." },
    slash: { name: "사선", icon: "⚔️", type: "ability", rarity: "common", value: 55, desc: "대각선으로 2칸까지 움직입니다(가로막히면 멈춤)." },
    shield: { name: "철갑", icon: "🛡️", type: "ability", rarity: "common", value: 40, turns: 2, desc: "상대 두 턴 동안 잡히지도, 마법에 맞지도 않습니다." },
    thorns: { name: "가시", icon: "🌵", type: "ability", rarity: "rare", value: 50, desc: "이 말을 잡은 상대 말도 함께 쓰러집니다(왕·궁 제외)." },
    // 말 강화·회복
    promote: { name: "진급", icon: "⬆️", type: "instant", rarity: "rare", desc: "한 단계 강한 말로 바뀝니다(능력은 그대로)." },
    heal: { name: "힐", icon: "💚", type: "instant", rarity: "common", desc: "내 말의 빙결을 풀고, 상대 한 턴 동안 잡히지 않게 지킵니다." },
    revive: { name: "소생", icon: "✝️", type: "revive", rarity: "epic", desc: "잡힌 내 말 중 가장 강한 말을 내 진영 빈칸에 되살립니다." },
    summon: { name: "증원", icon: "➕", type: "global", rarity: "common", desc: "내 진영 빈칸에 졸(폰)을 하나 불러냅니다." },
    // 칸 효과
    trap: { name: "함정", icon: "🕳️", type: "field", rarity: "common", value: 35, desc: "빈칸에 함정을 깝니다. 상대 말(왕·궁 제외)이 밟으면 사라집니다." },
    sanctuary: { name: "성역", icon: "✨", type: "field", rarity: "common", value: 30, turns: 3, desc: "상대 세 턴 동안 그 칸의 내 말(왕·궁 제외)은 잡히지 않습니다." },
    // 공격 마법(철갑·성역에 막힌다, 왕·궁은 맞지 않는다)
    fireball: { name: "파이어볼", icon: "🔥", type: "enemy", rarity: "rare", desc: "상대의 약한 말 하나를 불태워 없앱니다(체스: 폰·나이트·비숍 / 장기: 졸·사·상·마)." },
    meteor: { name: "메테오", icon: "☄️", type: "area", rarity: "epic", desc: "고른 칸 둘레 3×3에 떨어져 왕·궁을 뺀 모든 말을 없앱니다. 내 말도 맞습니다!" },
    iceArrow: { name: "아이스 애로우", icon: "🧊", type: "enemy", rarity: "common", turns: 2, desc: "상대 말 하나를 상대 두 턴 동안 얼립니다(못 움직이고 공격도 못 함)." },
    blizzard: { name: "블리자드", icon: "❄️", type: "area", rarity: "rare", turns: 1, desc: "고른 칸 둘레 3×3의 상대 말을 모두 상대 한 턴 동안 얼립니다." },
    thunder: { name: "썬더볼트", icon: "⚡", type: "enemy", rarity: "rare", desc: "상대 졸(폰) 하나에 벼락을 내리고, 붙어 있는 졸(폰)에게 최대 3개까지 번집니다." },
    lightning: { name: "라이트닝", icon: "🌩️", type: "global", rarity: "rare", desc: "하늘에서 번개가 떨어져 상대 말 하나(왕·궁 제외)를 무작위로 없앱니다." },
    // 상태(카드로는 나오지 않음)
    frozen: { name: "빙결", icon: "❄️", type: "status", hidden: true, value: -60 },
  };
  for (const [id, d] of Object.entries(LIST)) d.id = id;
  const IDS = Object.keys(LIST).filter((id) => !LIST[id].hidden);

  const KNIGHT = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  const ALL8 = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  const ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];

  const live = (e, ply) => e.until === undefined || e.until > ply;

  /** sq의 말이 id 능력·상태를 지금 가졌나. */
  function has(s, sq, id) {
    const list = s.aug && s.aug[sq];
    return !!list && list.some((a) => a.id === id && live(a, s.ply));
  }
  const frozen = (s, sq) => has(s, sq, "frozen");
  /** 잡히지 않는(마법도 안 맞는) 말인가: 철갑, 또는 내 성역 위. 왕·궁은 따로 다룬다. */
  function shielded(s, sq) {
    if (has(s, sq, "shield")) return true;
    const f = s.field && s.field[sq], p = s.board[sq];
    return !!f && !!p && f.id === "sanctuary" && f.side === p[0] && p[1] !== "K" && live(f, s.ply);
  }

  /** 능력으로 더 갈 수 있는 칸들. geo = { W, H }. 얼어 있으면 없음. */
  function extraTargets(s, geo, sq) {
    const list = s.aug && s.aug[sq];
    if (!list || !list.length || frozen(s, sq)) return [];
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
      const keep = list.filter((a) => live(a, s.ply));
      if (keep.length) aug[k] = keep;
    }
    for (const sq of removed) delete aug[sq];
    const carried = moves.map(([from, to]) => [to, aug[from]]);
    for (const [from] of moves) delete aug[from];
    for (const [to, list] of carried) if (list) aug[to] = list;
    return aug;
  }

  /**
   * 말이 to에 내려선 뒤의 처리. board·aug는 수를 둔 뒤의 새 것(고쳐도 된다).
   *  - 가시: 잡힌 말(captured, aug는 capturedAug)에 가시가 있었으면 잡은 말도 쓰러진다.
   *  - 함정: 상대 함정을 밟으면 사라지고 함정도 없어진다.
   * 왕·궁은 둘 다 면한다. 돌려주는 값: { field, trapped, thorned }
   */
  function afterMove(s, board, aug, to, capturedAug) {
    const field = {};
    for (const [k, f] of Object.entries(s.field || {})) if (live(f, s.ply + 1)) field[k] = f;
    const p = board[to];
    let trapped = false, thorned = false;
    if (p && p[1] !== "K" && capturedAug && capturedAug.some((a) => a.id === "thorns")) {
      board[to] = null; delete aug[to]; thorned = true;
    }
    const f = field[to];
    if (!thorned && f && f.id === "trap" && p && f.side !== p[0]) {
      delete field[to];
      if (p[1] !== "K") { board[to] = null; delete aug[to]; trapped = true; }
    }
    return { field, trapped, thorned };
  }

  /**
   * 게임마다 다른 것. rules = {
   *   geo: {W,H}, king: "K", pawn: "P",
   *   upgrade: { 종류: 진급 후 종류 }, minor: "폰·나이트처럼 파이어볼에 맞는 종류들",
   *   start: { 종류: 처음 개수 }, worth: { 종류: 점수 },
   *   summonRows(side), reviveRows(side), enemyTargets(s)
   * }
   */
  function emptyIn(s, rows, W) {
    const out = [];
    for (const row of rows) for (let c = 0; c < W; c++) if (!s.board[row * W + c]) out.push(row * W + c);
    return out;
  }

  /** 잡힌 내 말 중 가장 강한 종류(없으면 null). */
  function bestLost(s, rules) {
    const now = {};
    for (const p of s.board) if (p && p[0] === s.turn) now[p[1]] = (now[p[1]] || 0) + 1;
    let best = null;
    for (const [k, n] of Object.entries(rules.start)) {
      if ((now[k] || 0) < n && (!best || rules.worth[k] > rules.worth[best])) best = k;
    }
    return best;
  }

  const hittable = (s, sq, side) => { const p = s.board[sq]; return !!p && p[0] !== side && p[1] !== "K" && !shielded(s, sq); };

  /** 카드 id를 쓸 수 있는 칸들(대상이 필요 없는 카드는 빈 배열). */
  function targets(s, id, rules) {
    const side = s.turn, n = s.board.length, out = [];
    const type = LIST[id].type;
    for (let sq = 0; sq < n; sq++) {
      const p = s.board[sq], f = s.field && s.field[sq];
      let ok = false;
      if (type === "ability") ok = p && p[0] === side && p[1] !== rules.king && !has(s, sq, id);
      else if (id === "promote") ok = p && p[0] === side && !!rules.upgrade[p[1]];
      else if (id === "heal") ok = p && p[0] === side && p[1] !== rules.king && (frozen(s, sq) || !has(s, sq, "shield"));
      else if (id === "trap") ok = !p && !f;
      else if (id === "sanctuary") ok = !f && (!p || (p[0] === side && p[1] !== rules.king));
      else if (id === "fireball") ok = hittable(s, sq, side) && rules.minor.includes(p[1]);
      else if (id === "iceArrow") ok = hittable(s, sq, side) && !frozen(s, sq);
      else if (id === "thunder") ok = hittable(s, sq, side) && p[1] === rules.pawn;
      else if (type === "area") ok = true;
      if (ok) out.push(sq);
    }
    if (id === "revive") return bestLost(s, rules) ? emptyIn(s, rules.reviveRows(side), rules.geo.W) : [];
    return out;
  }

  /** 쓸 수 있는 카드인가. */
  function usable(s, id, rules) {
    const type = LIST[id].type;
    if (id === "summon") return emptyIn(s, rules.summonRows(s.turn), rules.geo.W).length > 0;
    if (id === "lightning") return s.board.some((p, sq) => hittable(s, sq, s.turn));
    if (type === "area") return true;
    return targets(s, id, rules).length > 0;
  }

  /** 증강 카드 n장: 서로 다르고 쓸 수 있는 것만, 등급(희귀할수록 드묾)에 따라. */
  function offer(s, rules, rand = Math.random, n = 3) {
    const pool = IDS.filter((id) => usable(s, id, rules));
    const out = [];
    while (out.length < n && pool.length) {
      const total = pool.reduce((t, id) => t + RARITY[LIST[id].rarity].weight, 0);
      let x = rand() * total, i = 0;
      for (; i < pool.length - 1; i++) { x -= RARITY[LIST[pool[i]].rarity].weight; if (x < 0) break; }
      out.push(pool.splice(i, 1)[0]);
    }
    return out;
  }

  const needsTarget = (id) => !["global"].includes(LIST[id].type);

  /** 3×3 칸들. */
  function around(sq, geo) {
    const { W, H } = geo, r = (sq / W) | 0, c = sq % W, out = [];
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      if (r + dr >= 0 && r + dr < H && c + dc >= 0 && c + dc < W) out.push((r + dr) * W + c + dc);
    }
    return out;
  }

  /**
   * 카드를 쓴 새 상태(차례는 그대로). 대상이 필요 없는 카드는 sq를 null로.
   * lastAug = { side, id, sq, removed: [{sq, piece}], frozen: [sq], piece? } — 기록·화면용.
   */
  function apply(s, id, sq, rules, rand = Math.random) {
    const board = s.board.slice(), aug = Object.assign({}, s.aug), field = Object.assign({}, s.field);
    const def = LIST[id], side = s.turn;
    const log = { side, id, sq, removed: [], frozen: [] };
    const kill = (at) => { log.removed.push({ sq: at, piece: board[at] }); board[at] = null; delete aug[at]; };
    const freeze = (at, turns) => {
      aug[at] = (aug[at] || []).filter((a) => a.id !== "frozen").concat({ id: "frozen", until: s.ply + turns * 2 });
      log.frozen.push(at);
    };
    if (needsTarget(id) && !targets(s, id, rules).includes(sq)) throw new Error("쓸 수 없는 대상");

    if (id === "summon") {
      const free = emptyIn(s, rules.summonRows(side), rules.geo.W);
      if (!free.length) throw new Error("증원할 빈칸이 없음");
      log.sq = free.includes(sq) ? sq : free[Math.floor(rand() * free.length)];
      board[log.sq] = side + rules.pawn;
    } else if (id === "lightning") {
      const cands = s.board.map((p, at) => (hittable(s, at, side) ? at : -1)).filter((at) => at >= 0);
      log.sq = cands[Math.floor(rand() * cands.length)];
      kill(log.sq);
    } else if (def.type === "ability") {
      aug[sq] = (aug[sq] || []).concat(def.turns ? { id, until: s.ply + def.turns * 2 } : { id });
    } else if (id === "promote") {
      board[sq] = side + rules.upgrade[board[sq][1]];
    } else if (id === "heal") {
      aug[sq] = (aug[sq] || []).filter((a) => a.id !== "frozen" && a.id !== "shield").concat({ id: "shield", until: s.ply + 2 });
    } else if (def.type === "field") {
      field[sq] = def.turns ? { id, side, until: s.ply + def.turns * 2 } : { id, side };
    } else if (id === "fireball") {
      kill(sq);
    } else if (id === "iceArrow") {
      freeze(sq, def.turns);
    } else if (id === "thunder") {
      // 붙어 있는(8방향) 상대 졸·폰으로 번진다: 처음 포함 최대 3개
      const queue = [sq], seen = new Set([sq]);
      while (queue.length && log.removed.length < 3) {
        const at = queue.shift();
        kill(at);
        for (const nb of around(at, rules.geo)) {
          if (!seen.has(nb) && hittable(s, nb, side) && s.board[nb][1] === rules.pawn) { seen.add(nb); queue.push(nb); }
        }
      }
    } else if (id === "meteor") {
      for (const at of around(sq, rules.geo)) {
        const p = board[at];
        if (p && p[1] !== "K" && !shielded(s, at)) kill(at);
      }
    } else if (id === "blizzard") {
      for (const at of around(sq, rules.geo)) if (hittable(s, at, side)) freeze(at, def.turns);
    } else if (id === "revive") {
      const kind = bestLost(s, rules);
      board[sq] = side + kind;
      log.piece = side + kind;
    }
    return Object.assign({}, s, { board, aug, field, lastAug: log });
  }

  /** side 쪽 능력·상태·칸 효과 점수(평가용). */
  function value(s, side) {
    let v = 0;
    for (const [k, list] of Object.entries(s.aug || {})) {
      const p = s.board[k];
      if (!p) continue;
      for (const a of list) if (live(a, s.ply)) v += (p[0] === side ? 1 : -1) * (LIST[a.id].value || 0);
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
      let cands = needsTarget(id) ? targets(s, id, rules) : [null];
      let hits = null;
      if (id === "trap" || id === "sanctuary") {
        // 함정은 상대가 갈 수 있는 칸에, 성역은 내 말이 있는 칸에만 놓아 본다
        hits = {};
        for (const to of rules.enemyTargets(s)) hits[to] = (hits[to] || 0) + 1;
        cands = cands.filter((sq) => (id === "trap" ? hits[sq] : s.board[sq] && s.board[sq][0] === s.turn));
      }
      if (LIST[id].type === "area") cands = cands.filter((sq) => around(sq, rules.geo).some((at) => s.board[at] && s.board[at][0] !== s.turn));
      for (const sq of cands) {
        const next = apply(s, id, sq, rules, rand);
        const bonus = id === "trap" ? hits[sq] * 12 : id === "sanctuary" ? (hits[sq] ? 40 : 0) : 0;
        const v = score(next) + bonus + rand() * 5;
        if (v > bestScore) { bestScore = v; best = { id, sq: next.lastAug.sq, state: next }; }
      }
    }
    return best;
  }

  const api = { LIST, IDS, RARITY, has, frozen, shielded, extraTargets, moveAug, afterMove, targets, usable, offer, apply, value, aiPick, needsTarget, around };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.AugmentCore = api;
})(typeof window !== "undefined" ? window : globalThis);
