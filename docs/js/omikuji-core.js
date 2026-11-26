/*
 * 오미쿠지(おみくじ) 뽑기 — 순수 로직(node로 테스트).
 * 단계는 weight(%) 비율로, 번호·행운 색·방향·물건은 고르게 뽑는다. 난수는 Common의 crypto 난수를 쓴다.
 */
(function (root) {
  "use strict";
  const Common = root.Common || (typeof require !== "undefined" ? require("./common.js") : null);

  /** 나쁜 결과(흉·대흉)는 전통적으로 신사에 묶어 두고 간다. */
  const BAD = new Set(["kyo", "daikyo"]);

  /**
   * data = OMIKUJI_DATA. rng = { int(max), float() }를 넘기면 그 난수를 쓴다(테스트용).
   * 결과: { number(1~100), level, categories[{id, ja, reading, ko, en, message{ja,ko}}], lucky{color, direction, item}, bad }
   */
  function draw(data, rng = {}) {
    const int = rng.int || ((max) => Common.randomInt(max));
    const float = rng.float || (() => Common.randomFloat());
    const pick = (list) => list[int(list.length)];
    const level = Common.weightedPick(data.levels, (l) => l.weight, float);
    return {
      number: int(100) + 1, // 第N番: 실제 오미쿠지처럼 꾸밈용 번호
      level,
      categories: data.categories.map((c) => ({ ...c, message: data.messages[level.id][c.id] })),
      lucky: { color: pick(data.lucky.colors), direction: pick(data.lucky.directions), item: pick(data.lucky.items) },
      bad: BAD.has(level.id),
    };
  }

  /** 1 → 一, 23 → 二十三, 100 → 百 (第N番 표기용). */
  function kanjiNumber(n) {
    const D = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
    if (n === 100) return "百";
    const tens = Math.floor(n / 10), ones = n % 10;
    return `${tens ? `${tens === 1 ? "" : D[tens]}十` : ""}${D[ones]}`;
  }

  const api = { draw, kanjiNumber, BAD };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.OmikujiCore = api;
})(typeof window !== "undefined" ? window : globalThis);
