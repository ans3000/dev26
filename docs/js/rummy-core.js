/*
 * 타일 러미(숫자 타일 러미, 4인) — 순수 로직(node로 테스트).
 *
 * 타일: 1~13 숫자 × 4색 × 2벌 + 조커 2장 = 106장. 각자 14장으로 시작.
 * 세트: 그룹(같은 숫자·다른 색 3~4장) 또는 런(같은 색 연속 숫자 3장 이상). 조커는 아무 타일 대신.
 * 첫 등록: 내 패만으로 만든 세트의 합이 30점 이상이어야 한다(그 턴엔 바닥 타일을 못 건드림).
 * 등록 뒤에는 바닥 세트를 자유롭게 나누고 합쳐도 되지만, 턴이 끝날 때 바닥이 모두 올바른 세트여야 한다.
 * 낼 게 없으면 1장 뽑고 턴을 넘긴다. 패를 먼저 다 내면 승리.
 * 더미가 떨어진 뒤 모두가 연속으로 넘기면 끝나고, 남은 패 점수(조커 30)가 적은 순으로 순위를 정한다.
 */
(function (root) {
  "use strict";

  const COLORS = ["빨강", "파랑", "초록", "보라"];
  const JOKER_PENALTY = 30;

  // 타일 표: id → { id, c, n, j }
  const TILES = [];
  for (let copy = 0; copy < 2; copy++)
    for (let c = 0; c < 4; c++)
      for (let n = 1; n <= 13; n++) TILES.push({ id: TILES.length, c, n, j: false });
  TILES.push({ id: 104, c: -1, n: 0, j: true }, { id: 105, c: -1, n: 0, j: true });
  const T = (id) => TILES[id];
  const key = (c, n) => c * 13 + (n - 1); // 0..51

  /** 세트 판정. ok, kind(group|run), value(첫 등록 점수), order(보기 좋게 늘어놓은 id) */
  function setInfo(ids) {
    const size = ids.length;
    if (size < 3) return { ok: false };
    const tiles = ids.map(T);
    const real = tiles.filter((t) => !t.j), jokers = tiles.filter((t) => t.j);
    let best = null;
    // 그룹
    if (size <= 4 && real.length && real.every((t) => t.n === real[0].n) && new Set(real.map((t) => t.c)).size === real.length) {
      best = { ok: true, kind: "group", value: real[0].n * size, order: real.slice().sort((a, b) => a.c - b.c).concat(jokers).map((t) => t.id) };
    }
    // 런
    if (size <= 13 && real.length && real.every((t) => t.c === real[0].c) && new Set(real.map((t) => t.n)).size === real.length) {
      const a = Math.min(...real.map((t) => t.n)), b = Math.max(...real.map((t) => t.n));
      const lo = Math.max(1, b - size + 1), hi = Math.min(a, 14 - size);
      if (lo <= hi) {
        const s = hi, order = [], js = jokers.slice();
        let value = 0;
        for (let v = s; v < s + size; v++) {
          const t = real.find((x) => x.n === v);
          order.push(t ? t.id : js.pop().id);
          value += v;
        }
        if (!best || value > best.value) best = { ok: true, kind: "run", value, order, start: s };
      }
    }
    return best || { ok: false };
  }

  const tileValue = (id) => (T(id).j ? JOKER_PENALTY : T(id).n);
  const rackValue = (rack) => rack.reduce((a, id) => a + tileValue(id), 0);

  function shuffle(list, rand) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  function newGame(rand = Math.random, players = 4, meldMin = 30) {
    const pool = shuffle(TILES.map((t) => t.id), rand);
    const racks = [];
    for (let p = 0; p < players; p++) racks.push(pool.splice(0, 14));
    return { pool, racks, table: [], melded: Array(players).fill(false), turn: 0, passes: 0, over: null, meldMin, round: 1 };
  }

  const sig = (set) => set.slice().sort((a, b) => a - b).join(",");

  /**
   * 한 턴의 결과가 규칙에 맞는지. start: 턴 시작 상태, table/rack: 끝낸 모습.
   * 돌려줌 { ok, msg, played: [id], meldValue }
   */
  function checkTurn(start, p, table, rack) {
    const startRack = start.racks[p];
    const played = startRack.filter((id) => !rack.includes(id));
    const before = new Set(start.table.flat());
    const now = table.flat();
    const expect = new Set([...before, ...played]);
    if (now.length !== expect.size || now.some((id) => !expect.has(id))) return { ok: false, msg: "바닥 타일을 패로 가져올 수 없습니다." };
    if (rack.some((id) => !startRack.includes(id))) return { ok: false, msg: "바닥 타일을 패로 가져올 수 없습니다." };
    if (!played.length) return { ok: false, msg: "낸 타일이 없습니다. 낼 게 없으면 '뽑고 넘기기'를 누르세요." };
    const bad = table.findIndex((s) => !setInfo(s).ok);
    if (bad >= 0) return { ok: false, msg: "올바르지 않은 세트가 있습니다(빨간 테두리)." };
    let meldValue = 0;
    if (!start.melded[p]) {
      const old = new Map();
      for (const s of start.table) old.set(sig(s), (old.get(sig(s)) || 0) + 1);
      const mine = new Set(played);
      for (const s of table) {
        const k = sig(s);
        if (old.get(k)) { old.set(k, old.get(k) - 1); continue; }
        if (!s.every((id) => mine.has(id))) return { ok: false, msg: "첫 등록 전에는 바닥 세트를 건드릴 수 없습니다." };
        meldValue += setInfo(s).value;
      }
      if ([...old.values()].some((v) => v > 0)) return { ok: false, msg: "첫 등록 전에는 바닥 세트를 건드릴 수 없습니다." };
      if (meldValue < start.meldMin) return { ok: false, msg: `첫 등록은 ${start.meldMin}점 이상이어야 합니다(지금 ${meldValue}점).`, meldValue };
    }
    return { ok: true, played, meldValue };
  }

  /** 턴 확정(검사 통과 뒤). 새 상태를 돌려준다. */
  function commit(state, p, table, rack) {
    const s = { ...state, racks: state.racks.slice(), melded: state.melded.slice() };
    s.table = table.map((set) => setInfo(set).order || set);
    s.racks[p] = rack.slice();
    s.melded[p] = true;
    s.passes = 0;
    if (!rack.length) s.over = finish(s, p);
    else advance(s);
    return s;
  }

  /** 뽑고 넘기기. */
  function drawPass(state, p) {
    const s = { ...state, racks: state.racks.slice(), pool: state.pool.slice() };
    if (s.pool.length) { s.racks[p] = s.racks[p].concat(s.pool.shift()); s.passes = 0; s.lastDraw = true; }
    else { s.passes = (s.passes || 0) + 1; s.lastDraw = false; }
    if (!s.pool.length && s.passes >= s.racks.length) s.over = finish(s, -1);
    else advance(s);
    return s;
  }

  function advance(s) {
    s.turn = (s.turn + 1) % s.racks.length;
    if (s.turn === 0) s.round = (s.round || 1) + 1;
  }

  /** 순위: 패를 다 낸 사람이 1등, 나머지는 남은 점수 적은 순. 점수: 이긴 사람은 남의 벌점 합, 나머지는 -자기 벌점. */
  function finish(s, winner) {
    const pens = s.racks.map(rackValue);
    const order = pens.map((v, i) => i).sort((a, b) => (a === winner ? -1 : b === winner ? 1 : pens[a] - pens[b]));
    const first = order[0];
    const scores = pens.map((v, i) => (i === first ? pens.reduce((a, x, j) => (j === i ? a : a + x), 0) - (winner < 0 ? v * 3 : 0) : -v));
    return { winner: first, emptied: winner >= 0, order, penalties: pens, scores };
  }

  // ---------------------------------------------------------------- 탐색 도구
  /** id 목록 → 키별 id 묶음, 조커 id 목록 */
  function bucket(ids) {
    const by = Array.from({ length: 52 }, () => []), jk = [];
    for (const id of ids) { const t = T(id); if (t.j) jk.push(id); else by[key(t.c, t.n)].push(id); }
    return { by, jk };
  }

  /** 키 집합(조커는 -1)으로 만든 세트들을 실제 id로 바꾼다. */
  function toIds(sets, ids) {
    const { by, jk } = bucket(ids);
    return sets.map((s) => s.map((k) => (k < 0 ? jk.pop() : by[k].pop())));
  }

  /** 가능한 세트 후보(키 목록) — 패만으로 만드는 세트 찾기용. */
  function candidates(cnt, jokers) {
    const out = [];
    for (let n = 1; n <= 13; n++) {
      const cols = [0, 1, 2, 3].filter((c) => cnt[key(c, n)] > 0);
      for (let mask = 1; mask < 16; mask++) {
        const cs = cols.filter((c, i) => mask & (1 << i));
        if (cs.length !== [...Array(4).keys()].filter((i) => mask & (1 << i)).length) continue;
        for (let j = 0; j <= jokers; j++) {
          const size = cs.length + j;
          if (size >= 3 && size <= 4 && cs.length >= 1) out.push(cs.map((c) => key(c, n)).concat(Array(j).fill(-1)));
        }
      }
    }
    for (let c = 0; c < 4; c++)
      for (let s = 1; s <= 11; s++) {
        let used = 0;
        const run = [];
        for (let v = s; v <= 13; v++) {
          if (cnt[key(c, v)] > 0) run.push(key(c, v));
          else if (used < jokers) { run.push(-1); used++; }
          else break;
          if (run.length >= 3 && run[0] !== -1 && run.filter((k) => k >= 0).length >= 2) out.push(run.slice());
        }
      }
    return out;
  }

  function keyVal(set) {
    const ids = set.map((k, i) => (k < 0 ? 104 + (i % 2) : TILES[k].id)); // 키 0..51은 1벌째 id와 같다
    // 조커가 2장 넘게 같은 세트에 있을 수는 없음(조커는 2장뿐)
    return setInfo(ids).value || 0;
  }

  /**
   * 패만으로 낼 수 있는 세트 조합 중 가장 좋은 것. goal: "points"(첫 등록) | "tiles".
   * 돌려줌 { sets: [[id]], value, tiles }
   */
  function bestRackSets(rack, goal = "tiles", budget = 30000, useJokers = true) {
    const { by, jk } = bucket(rack);
    const cnt = by.map((b) => b.length);
    const jokers = useJokers ? jk.length : 0;
    const cands = candidates(cnt, jokers).map((s) => ({ s, v: keyVal(s), len: s.length }));
    cands.sort((a, b) => b.len - a.len || b.v - a.v);
    let best = { sets: [], value: 0, tiles: 0 }, nodes = 0;
    const score = (v, t) => (goal === "points" ? v * 100 + t : t * 1000 + v);
    const pick = [];
    let jl = jokers;
    function dfs(i, v, t) {
      if (score(v, t) > score(best.value, best.tiles)) best = { sets: pick.slice(), value: v, tiles: t };
      if (++nodes > budget) return;
      for (let k = i; k < cands.length; k++) {
        const c = cands[k].s;
        const need = new Map();
        let nj = 0;
        for (const x of c) if (x < 0) nj++; else need.set(x, (need.get(x) || 0) + 1);
        if (nj > jl || [...need].some(([x, m]) => cnt[x] < m)) continue;
        for (const [x, m] of need) cnt[x] -= m;
        jl -= nj; pick.push(c);
        dfs(k, v + cands[k].v, t + c.length);
        pick.pop(); jl += nj;
        for (const [x, m] of need) cnt[x] += m;
        if (nodes > budget) return;
      }
    }
    dfs(0, 0, 0);
    return { sets: toIds(best.sets, rack), value: best.value, tiles: best.tiles };
  }

  /**
   * 주어진 타일을 남김없이 올바른 세트로 나누기(바닥 재배치). 못 하면 null.
   */
  function partition(ids, budget = 4000) {
    const { by, jk } = bucket(ids);
    const cnt = by.map((b) => b.length);
    let jokers = jk.length, nodes = 0;
    const sets = [];
    function solve() {
      if (++nodes > budget) return false;
      let x = -1;
      for (let n = 1; n <= 13 && x < 0; n++) for (let c = 0; c < 4; c++) if (cnt[key(c, n)] > 0) { x = key(c, n); break; }
      if (x < 0) return jokers === 0;
      const c0 = Math.floor(x / 13), n0 = (x % 13) + 1;
      cnt[x]--;
      // 런: x가 가장 낮은 진짜 타일. 앞에 조커 p장을 붙일 수 있다.
      for (let p = 0; p <= jokers; p++) {
        if (n0 - p < 1) break;
        const run = Array(p).fill(-1).concat([x]);
        let used = p;
        const took = [];
        for (let v = n0 + 1; v <= 13; v++) {
          const k = key(c0, v);
          if (cnt[k] > 0) { cnt[k]--; took.push(k); run.push(k); }
          else if (used < jokers) { used++; run.push(-1); }
          else break;
          if (run.length >= 3) {
            jokers -= used;
            sets.push(run.slice());
            if (solve()) return true;
            sets.pop();
            jokers += used;
            if (nodes > budget) break;
          }
        }
        for (const k of took) cnt[k]++;
        if (nodes > budget) break;
      }
      // 그룹
      const others = [0, 1, 2, 3].filter((c) => c !== c0 && cnt[key(c, n0)] > 0);
      for (let mask = (1 << others.length) - 1; mask >= 0; mask--) {
        const cs = others.filter((c, i) => mask & (1 << i));
        for (let j = 0; j <= jokers; j++) {
          const size = 1 + cs.length + j;
          if (size < 3 || size > 4) continue;
          for (const c of cs) cnt[key(c, n0)]--;
          jokers -= j;
          sets.push([x, ...cs.map((c) => key(c, n0)), ...Array(j).fill(-1)]);
          if (solve()) return true;
          sets.pop();
          jokers += j;
          for (const c of cs) cnt[key(c, n0)]++;
        }
      }
      cnt[x]++;
      return false;
    }
    if (!ids.length) return [];
    if (!solve()) return null;
    return toIds(sets, ids);
  }

  // ---------------------------------------------------------------- 컴퓨터
  /**
   * 컴퓨터의 한 턴. level: easy | normal | hard.
   * 돌려줌 { table, rack, played } — played가 0이면 뽑아야 한다.
   */
  function aiPlay(state, p, level = "normal") {
    const rack = state.racks[p].slice();
    let table = state.table.map((s) => s.slice());
    if (!state.melded[p]) {
      const r = bestRackSets(rack, "points", level === "easy" ? 6000 : 30000, level !== "easy");
      if (r.value < state.meldMin) return { table, rack, played: [] };
      const used = new Set(r.sets.flat());
      return { table: table.concat(r.sets), rack: rack.filter((id) => !used.has(id)), played: [...used] };
    }
    // 1) 패만으로 세트
    const r = bestRackSets(rack, "tiles", level === "easy" ? 6000 : 30000, level !== "easy");
    let left = rack.filter((id) => !r.sets.flat().includes(id));
    table = table.concat(r.sets);
    if (level === "easy") return { table, rack: left, played: rack.filter((id) => !left.includes(id)) };
    // 2) 한 장씩 바닥 세트에 붙이기(조커는 아껴 둔다)
    let moved = true;
    while (moved) {
      moved = false;
      for (const id of left.slice().sort((a, b) => T(a).j - T(b).j)) {
        if (T(id).j && level !== "hard") continue;
        for (let i = 0; i < table.length; i++) {
          if (setInfo(table[i].concat(id)).ok) { table[i] = setInfo(table[i].concat(id)).order; left = left.filter((x) => x !== id); moved = true; break; }
        }
      }
    }
    // 3) 어려움: 바닥 전체를 다시 짜서 남은 타일 넣기
    if (level === "hard" && left.length) {
      let all = table.flat();
      let again = true;
      while (again && left.length) {
        again = false;
        for (const id of left.slice().sort((a, b) => tileValue(b) - tileValue(a))) {
          const part = partition(all.concat(id), 3000);
          if (part) { all = all.concat(id); table = part; left = left.filter((x) => x !== id); again = true; }
        }
      }
    }
    return { table, rack: left, played: rack.filter((id) => !left.includes(id)) };
  }

  const api = { COLORS, TILES, T, JOKER_PENALTY, setInfo, tileValue, rackValue, newGame, checkTurn, commit, drawPass, bestRackSets, partition, aiPlay, sig, shuffle };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.RummyCore = api;
})(typeof window !== "undefined" ? window : globalThis);
