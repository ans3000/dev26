/* 명일방주 뽑기의 순수 로직: 필터, 미션 생성·검사, 조건부 뽑기. DOM을 쓰지 않아 node로 테스트한다. */
(function (root) {
  "use strict";
  const Common = root.Common || (typeof require !== "undefined" ? require("./common.js") : null);

  const FIELDS = {
    rarity: { label: "레어도", show: (v) => `${v}성` },
    position: { label: "클래스", show: (v) => v },
    faction: { label: "소속", show: (v) => v },
    race: { label: "종족", show: (v) => v },
    gender: { label: "성별", show: (v) => v },
  };
  const POSITIONS = ["뱅가드", "가드", "디펜더", "스나이퍼", "캐스터", "메딕", "서포터", "스페셜리스트"];

  /** 오퍼레이터가 field=value 에 해당하는가. 소속은 국가·그룹·팀 중 하나만 맞아도 된다. */
  function matches(op, field, value) {
    if (field === "faction") return op.factions.includes(value);
    return String(op[field]) === String(value);
  }

  // ---------- 필터 ----------
  function emptyFilter() {
    return { rarity: [], position: [], faction: [], race: [], gender: [], excludeIds: [], includeCn: false, includeCollab: true };
  }

  /** 같은 항목 안은 OR, 항목끼리는 AND, 비어 있으면 전부 허용. */
  function applyFilter(operators, filter) {
    return operators.filter((op) => {
      if (!filter.includeCn && op.server === "cn_only") return false;
      if (!filter.includeCollab && op.collab) return false;
      if (filter.excludeIds.includes(op.id)) return false;
      return Object.keys(FIELDS).every((field) => {
        const chosen = filter[field];
        return chosen.length === 0 || chosen.some((value) => matches(op, field, value));
      });
    });
  }

  /** 각 항목에 나오는 값 목록(필터 칩용). 소속·종족은 인원 많은 순. */
  function fieldValues(operators) {
    const count = (field) => {
      const tally = new Map();
      for (const op of operators) {
        const values = field === "faction" ? op.factions : [op[field]];
        for (const v of values) tally.set(v, (tally.get(v) || 0) + 1);
      }
      return tally;
    };
    const sortedByCount = (tally) => [...tally.entries()].sort((a, b) => b[1] - a[1]).map(([v, n]) => ({ value: v, count: n }));
    return {
      rarity: [6, 5, 4, 3, 2, 1].map((r) => ({ value: r, count: count("rarity").get(r) || 0 })),
      position: POSITIONS.map((p) => ({ value: p, count: count("position").get(p) || 0 })),
      faction: sortedByCount(count("faction")),
      race: sortedByCount(count("race")),
      gender: sortedByCount(count("gender")),
    };
  }

  // ---------- 미션 ----------
  // kind: ban(그 값 금지) / only(그 값만) / min(최소 n명) / max(최대 n명) / must(특정 인물 필수) / mustNot(특정 인물 금지)
  function describe(m, opName) {
    const label = m.field ? FIELDS[m.field].show(m.value) : "";
    const what = m.field === "rarity" ? `${label} 오퍼레이터` : m.field ? `${label}` : "";
    switch (m.kind) {
      case "ban": return `${what} 편성하지 않기`;
      case "only": return m.field === "rarity" && m.upTo ? `${m.value}성 이하만 편성하기` : `${what}만 편성하기`;
      case "min": return `${what} ${m.count}명 이상 편성하기`;
      case "max": return m.count === 0 ? `${what} 편성하지 않기` : `${what} 최대 ${m.count}명만 편성하기`;
      case "must": return `${opName} 편성하기`;
      case "mustNot": return `${opName} 편성하지 않기`;
      case "uniqueClass": return "모든 오퍼레이터의 클래스가 서로 달라야 함";
      default: return "?";
    }
  }

  /** 데이터로 만들 수 있는 미션 전체 목록(수백 가지). 인원이 적은 소속·종족은 뺀다. */
  function buildMissionPool(operators) {
    const values = fieldValues(operators);
    const pool = [];
    const add = (m) => pool.push({ ...m, key: missionKey(m) });
    for (const { value } of values.position) {
      add({ kind: "ban", field: "position", value });
      add({ kind: "only", field: "position", value });
      for (const count of [1, 2, 3]) add({ kind: "min", field: "position", value, count });
      add({ kind: "max", field: "position", value, count: 1 });
    }
    for (const r of [6, 5, 4]) {
      add({ kind: "ban", field: "rarity", value: r });
      for (const count of [1, 2]) add({ kind: "max", field: "rarity", value: r, count });
      add({ kind: "min", field: "rarity", value: r, count: r === 6 ? 1 : 3 });
    }
    for (const r of [3, 4, 5]) add({ kind: "only", field: "rarity", value: r, upTo: true });
    for (const r of [1, 2, 3]) add({ kind: "min", field: "rarity", value: r, count: 1 });
    for (const { value, count } of values.faction) {
      if (count < 3) continue;
      add({ kind: "ban", field: "faction", value });
      add({ kind: "min", field: "faction", value, count: 1 });
      if (count >= 6) add({ kind: "min", field: "faction", value, count: 2 });
    }
    for (const { value, count } of values.race) {
      if (count < 3 || value === "미확인" || value === "미공개") continue;
      add({ kind: "ban", field: "race", value });
      add({ kind: "min", field: "race", value, count: 1 });
    }
    for (const value of ["남", "여"]) {
      add({ kind: "ban", field: "gender", value });
      add({ kind: "min", field: "gender", value, count: 2 });
    }
    add({ kind: "uniqueClass" });
    for (const op of operators) {
      if (op.rarity >= 4) {
        add({ kind: "must", id: op.id });
        add({ kind: "mustNot", id: op.id });
      }
    }
    return pool;
  }

  function missionKey(m) {
    return [m.kind, m.field, m.value, m.count, m.id, m.upTo ? "up" : ""].join("|");
  }

  /** 미션 중 필터로 옮길 수 있는 것(ban·only·mustNot)을 필터에 반영한 새 필터를 만든다. */
  function applyMissionsToFilter(filter, missions, allValues) {
    const next = JSON.parse(JSON.stringify(filter));
    for (const m of missions) {
      if (m.kind === "mustNot") {
        if (!next.excludeIds.includes(m.id)) next.excludeIds.push(m.id);
      } else if (m.kind === "ban" || (m.kind === "max" && m.count === 0)) {
        // 비어 있으면 "전부"라는 뜻이라, 먼저 전부를 채운 뒤 금지 값을 뺀다
        const base = next[m.field].length ? next[m.field] : allValues[m.field].map((x) => x.value);
        next[m.field] = base.filter((v) => String(v) !== String(m.value));
      } else if (m.kind === "only") {
        const wanted = m.upTo ? allValues.rarity.map((x) => x.value).filter((r) => r <= m.value) : [m.value];
        const current = next[m.field];
        next[m.field] = current.length ? current.filter((v) => wanted.map(String).includes(String(v))) : wanted;
      }
    }
    return next;
  }

  /** team이 미션 하나를 지키는가. complete=false면 '아직 더 뽑을 수 있는 중간 상태'로 보고 min은 통과시킨다. */
  function satisfies(team, m, complete = true) {
    const hits = m.field ? team.filter((op) => matches(op, m.field, m.value)).length : 0;
    switch (m.kind) {
      case "ban": return hits === 0;
      case "only": return m.upTo ? team.every((op) => op.rarity <= m.value) : hits === team.length;
      case "min": return !complete || hits >= m.count;
      case "max": return hits <= m.count;
      case "must": return !complete || team.some((op) => op.id === m.id);
      case "mustNot": return team.every((op) => op.id !== m.id);
      case "uniqueClass": return new Set(team.map((op) => op.position)).size === team.length;
      default: return true;
    }
  }

  const canAdd = (team, op, missions) => missions.every((m) => satisfies(team.concat(op), m, false));

  /**
   * 조건을 지키며 count명을 중복 없이 뽑는다.
   * 1) 필수 인물 → 2) '최소 n명' 미션 채우기 → 3) 나머지 무작위, 매번 '최대·금지'를 검사.
   * 무작위 탐욕법이라 실패할 수 있어 여러 번 다시 시도한다.
   */
  function drawTeam(pool, allOperators, count, missions, rng = Common.randomInt, tries = 300) {
    for (let attempt = 0; attempt < tries; attempt++) {
      const team = [];
      const shuffled = Common.shuffle(pool, rng);
      for (const m of missions.filter((x) => x.kind === "must")) {
        const op = allOperators.find((o) => o.id === m.id);
        if (op && !team.includes(op) && team.length < count) team.push(op);
      }
      for (const m of Common.shuffle(missions.filter((x) => x.kind === "min"), rng)) {
        for (const op of shuffled) {
          if (team.length >= count || satisfies(team, m, true)) break;
          if (!team.includes(op) && matches(op, m.field, m.value) && canAdd(team, op, missions)) team.push(op);
        }
      }
      for (const op of shuffled) {
        if (team.length >= count) break;
        if (!team.includes(op) && canAdd(team, op, missions)) team.push(op);
      }
      if (team.length === count && missions.every((m) => satisfies(team, m, true))) {
        return { ok: true, team: Common.shuffle(team, rng) };
      }
    }
    return { ok: false, team: [] };
  }

  /** 한 칸만 다시 뽑기: 다른 칸은 그대로 두고, 미션을 깨지 않는 새 인물로 바꾼다. */
  function rerollSlot(team, index, pool, missions, rng = Common.randomInt) {
    const rest = team.filter((_, i) => i !== index);
    const candidates = Common.shuffle(pool.filter((op) => !team.includes(op)), rng);
    for (const op of candidates) {
      const next = rest.slice();
      next.splice(index, 0, op);
      if (missions.every((m) => satisfies(next, m, true))) return next;
    }
    return null;
  }

  /** 미션 count개를 무작위로 받는다. 실제로 뽑아 보고 가능한 조합만 고른다. */
  function randomMissions(missionPool, count, pool, allOperators, teamSize, rng = Common.randomInt) {
    for (let attempt = 0; attempt < 80; attempt++) {
      const picked = [];
      const usedKeys = new Set();
      for (const m of balancedOrder(missionPool, rng)) {
        if (picked.length >= count) break;
        // 같은 대상에 미션 두 개를 겹치지 않는다(예: 가드 금지 + 가드 2명 이상)
        const target = m.id || (m.field ? `${m.field}:${m.value}` : m.kind);
        if (usedKeys.has(target)) continue;
        if (m.kind === "uniqueClass" && teamSize > POSITIONS.length) continue;
        picked.push(m);
        usedKeys.add(target);
      }
      if (picked.length === count && drawTeam(pool, allOperators, teamSize, picked, rng, 40).ok) return picked;
    }
    return [];
  }

  // 특정 인물 미션이 수가 압도적으로 많아, 종류를 먼저 고르고 그 안에서 미션을 고른다
  const KIND_WEIGHT = { ban: 3, min: 3, max: 2, only: 1, must: 2, mustNot: 1, uniqueClass: 0.5 };
  function balancedOrder(missionPool, rng) {
    const byKind = new Map();
    for (const m of Common.shuffle(missionPool, rng)) (byKind.get(m.kind) || byKind.set(m.kind, []).get(m.kind)).push(m);
    const order = [];
    while (byKind.size) {
      const kinds = [...byKind.keys()];
      const weights = kinds.map((k) => KIND_WEIGHT[k] || 1);
      let point = rng(1000000) / 1000000 * weights.reduce((a, b) => a + b, 0);
      let i = 0;
      while (point >= weights[i] && i < kinds.length - 1) point -= weights[i++];
      const list = byKind.get(kinds[i]);
      order.push(list.pop());
      if (!list.length) byKind.delete(kinds[i]);
    }
    return order;
  }

  /** 통합전략: 고른 모집권 클래스들(비면 아무 클래스) 중에서, 이미 모집한 사람을 빼고 1명. 미션 위반자도 뺀다. */
  function pickRecruit(pool, ticketClasses, recruited, missions, rng = Common.randomInt) {
    const classes = [].concat(ticketClasses || []).filter(Boolean); // 예전 저장값(문자열 하나)도 받는다
    const recruitedIds = new Set(recruited.map((op) => op.id));
    const candidates = pool.filter((op) =>
      (!classes.length || classes.includes(op.position)) && !recruitedIds.has(op.id) && canAdd(recruited, op, missions));
    return candidates.length ? candidates[rng(candidates.length)] : null;
  }

  const api = {
    FIELDS, POSITIONS, matches, emptyFilter, applyFilter, fieldValues, describe, buildMissionPool,
    missionKey, applyMissionsToFilter, satisfies, drawTeam, rerollSlot, randomMissions, pickRecruit,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ArkCore = api;
})(typeof window !== "undefined" ? window : globalThis);
