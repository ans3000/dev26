/*
 * 산통점(주역 64괘·384효) 순수 로직(node로 테스트).
 * 산가지 1~8(상괘) · 1~8(하괘) · 1~6(동효)을 뽑아 본괘·동효·변괘를 얻는다. 384가지 모두 같은 확률.
 * 가챠점: 같은 점괘를 '지금 뽑기를 돌릴까'로 읽는다(사이트 전용 재미 해석).
 */
(function (root) {
  "use strict";
  const Common = root.Common || (typeof require !== "undefined" ? require("./common.js") : null);

  const hexagram = (data, number) => data.hexagrams.find((h) => h.number === number);
  const gradeOf = (data, score) => data.grades.find((g) => g.score === Math.min(5, Math.max(1, Math.round(score))));

  /** rng(max) → 0..max-1. 테스트에서는 정해진 값을 넣는다. */
  function draw(data, rng = (max) => Common.randomInt(max)) {
    const upper = rng(8) + 1, lower = rng(8) + 1, position = rng(6) + 1;
    return reading(data, upper, lower, position);
  }

  /** 상괘·하괘·동효로 풀이. 최종 점수 = 동효 0.6 + 본괘 0.3 + 변괘 0.1 */
  function reading(data, upper, lower, position) {
    const original = hexagram(data, data.lookup[`${upper}-${lower}`]);
    const line = original.changingLines[position - 1];
    const changed = hexagram(data, line.changedHexagram);
    const score = line.score * 0.6 + original.score * 0.3 + changed.score * 0.1;
    return {
      draws: { upper, lower, position },
      upperTrigram: data.trigrams[upper - 1], lowerTrigram: data.trigrams[lower - 1],
      original, line, changed, score, overall: gradeOf(data, score),
    };
  }

  // ---------- 가챠점 ----------
  // 괘의 뜻이 뽑기와 바로 이어지는 몇 괘는 한마디를 덧붙이고 점수를 조금 움직인다
  const GACHA_HEX = {
    14: [1, "대유(크게 가짐): 금빛 연출이 보이는 괘"],
    55: [1, "풍(풍성함): 한 번에 여러 장이 겹칠 기운"],
    11: [0.5, "태(태평): 확률이 순순히 풀리는 날"],
    42: [0.5, "익(보탬): 보너스·추가 보상이 붙는다"],
    35: [0.5, "진(나아감): 픽업 쪽으로 손이 간다"],
    24: [0.5, "복(돌아옴): 놓친 캐릭터가 복각으로 돌아온다"],
    5: [0, "수(기다림): 지금보다 다음 픽업이 낫다"],
    33: [-0.5, "둔(물러남): 깔끔하게 물러날 때"],
    41: [-0.5, "손(덜어냄): 재화만 덜어 낼 수 있다"],
    23: [-1, "박(깎임): 재화가 깎여 나간다"],
    47: [-1, "곤(곤궁): 지갑이 마른 연못"],
    29: [-1, "감(험난함): 천장 구덩이를 조심"],
  };
  const VERDICTS = [
    { min: 4.5, title: "지금이 기회! 10연차 GO", text: "괘가 활짝 열렸어요. 미뤄 둔 픽업이 있다면 오늘입니다." },
    { min: 3.5, title: "1연차로 간 보기", text: "흐름이 좋은 편이에요. 몇 번 돌려 보고 반응이 오면 이어 가세요." },
    { min: 2.5, title: "무료 뽑기만", text: "평범한 날이에요. 재화는 아끼고 무료·일일 뽑기만 챙기세요." },
    { min: 1.5, title: "존버하세요", text: "괘가 막혀 있어요. 다음 픽업이나 천장 확정 때를 노리세요." },
    { min: -Infinity, title: "지갑 봉인", text: "오늘은 앱을 닫는 게 이득입니다. 재화를 모아 두세요." },
  ];

  /** 산통점 결과를 가챠 운세로. luck은 재미용 '당첨 기운'(5~99). */
  function gachaFortune(r) {
    const bonus = [r.original.number, r.changed.number].reduce((s, n) => s + (GACHA_HEX[n] ? GACHA_HEX[n][0] : 0), 0);
    const notes = [r.original.number, r.changed.number].filter((n, i, a) => GACHA_HEX[n] && a.indexOf(n) === i).map((n) => GACHA_HEX[n][1]);
    const score = Math.min(5.5, Math.max(0.5, r.score + bonus));
    const verdict = VERDICTS.find((v) => score >= v.min);
    const luck = Math.max(5, Math.min(99, Math.round(score * 18)));
    // 동효 위치·괘 번호로 정하는 꾸밈 수치
    const luckyPulls = score >= 4.5 ? 10 : score >= 3.5 ? [1, 3, 5][r.draws.position % 3] : 1;
    const luckyHour = (r.original.number * 5 + r.draws.position * 3) % 24;
    return { score, verdict, luck, luckyPulls, luckyHour, notes, wealth: r.original.fortune.wealth, wish: r.original.fortune.wish };
  }

  const api = { draw, reading, gachaFortune, gradeOf, hexagram, VERDICTS, GACHA_HEX };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SantongCore = api;
})(typeof window !== "undefined" ? window : globalThis);
