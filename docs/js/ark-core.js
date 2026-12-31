/* 명일방주 뽑기의 순수 로직: 필터, 편성 뽑기, 통합전략 모집. DOM을 쓰지 않아 node로 테스트한다. */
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

  /** 형태가 다른 같은 인물(아미야 가드·캐스터·메딕)을 한 사람으로 본다. id는 "클래스_이름" 꼴이다. */
  const personOf = (id) => id.slice(id.indexOf("_") + 1);
  const hasPerson = (team, id) => team.some((op) => personOf(op.id) === personOf(id));

  // ---------- 필터 ----------
  function emptyFilter() {
    return { rarity: [], position: [], faction: [], race: [], gender: [], includeCn: false, includeCollab: true };
  }

  /** 같은 항목 안은 OR, 항목끼리는 AND, 비어 있으면 전부 허용. */
  function applyFilter(operators, filter) {
    return operators.filter((op) => {
      if (!filter.includeCn && op.server === "cn_only") return false;
      if (!filter.includeCollab && op.collab) return false;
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

  // ---------- 뽑기 ----------
  /** count명을 중복 없이 뽑는다. 후보가 모자라면 null. */
  function drawTeam(pool, count, rng = Common.randomInt) {
    const team = [];
    for (const op of Common.shuffle(pool, rng)) {
      if (team.length >= count) break;
      if (!hasPerson(team, op.id)) team.push(op);
    }
    return team.length === count ? team : null;
  }

  /** 한 칸만 다시 뽑기: 다른 칸은 그대로 두고 새 인물로 바꾼다. 바꿀 사람이 없으면 null. */
  function rerollSlot(team, index, pool, rng = Common.randomInt) {
    const rest = team.filter((_, i) => i !== index);
    const candidates = pool.filter((op) => op !== team[index] && !hasPerson(rest, op.id));
    if (!candidates.length) return null;
    return team.map((op, i) => (i === index ? candidates[rng(candidates.length)] : op));
  }

  /** 통합전략 후보: 고른 클래스들(비면 전체) 중 아직 모집하지 않은 사람. */
  function recruitCandidates(pool, ticketClasses, recruited) {
    const classes = [].concat(ticketClasses || []).filter(Boolean); // 예전 저장값(문자열 하나)도 받는다
    return pool.filter((op) => (!classes.length || classes.includes(op.position)) && !hasPerson(recruited, op.id));
  }

  /** 통합전략: 후보 중 1명을 같은 확률로 뽑는다. 후보가 없으면 null. */
  function pickRecruit(pool, ticketClasses, recruited, rng = Common.randomInt) {
    const candidates = recruitCandidates(pool, ticketClasses, recruited);
    return candidates.length ? candidates[rng(candidates.length)] : null;
  }

  const api = {
    FIELDS, POSITIONS, matches, emptyFilter, applyFilter, fieldValues,
    drawTeam, rerollSlot, recruitCandidates, pickRecruit,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ArkCore = api;
})(typeof window !== "undefined" ? window : globalThis);
