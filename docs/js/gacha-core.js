/*
 * 명일방주 헤드헌팅 확률 엔진(순수 로직).
 * 기본 확률 6★ 2% · 5★ 8% · 4★ 50% · 3★ 40%.
 * 천장: 6★ 없이 50회가 지나면 다음 뽑기부터 6★ 확률이 회당 2%씩 오른다(51회째 4% … 99회째 100%).
 *       늘어난 만큼 나머지 등급은 비율대로 줄어든다.
 * 배너 첫 10회 안에 5★ 이상 1명 보장.
 * 일반: 6★ 픽업 2명이 6★의 50%, 5★ 픽업 3명이 5★의 50%. 150회 동안 픽업 6★가 없으면 다음 6★는 픽업(300회에 나머지 1명도).
 * 한정: 픽업 6★ 2명(한정 1 + 일반 1)이 각 35%, 나머지 30%는 일반 6★ + 같은 시리즈 이전 한정(가중치 5배). 5★ 픽업 1명 50%.
 *       300회 뽑으면 한정 오퍼레이터 1명 교환 가능.
 */
(function (root) {
  "use strict";
  const Common = root.Common || (typeof require !== "undefined" ? require("./common.js") : null);

  const BASE = { 6: 0.02, 5: 0.08, 4: 0.5, 3: 0.4 };
  const PITY_START = 50;
  const PITY_STEP = 0.02;
  const FOCUS_FIRST = 150;
  const FOCUS_SECOND = 300;
  const SPARK = 300;
  const ORUNDUM_PER_PULL = 600;

  /** 헤드헌팅에 나오는 오퍼레이터: 3~6성, 콜라보·한정 제외. includeCn이면 중국 선행(아직 글로벌 미출시)도 넣는다. */
  function standardPool(operators, { includeCn = false } = {}) {
    return operators.filter((op) => (op.server === "global" || includeCn) && !op.collab && !op.limited && op.rarity >= 3);
  }

  /** 6★ 없이 이어진 횟수(pity)일 때 이번 뽑기의 등급별 확률. */
  function rarityRates(pity) {
    const six = pity >= PITY_START ? Math.min(1, BASE[6] + PITY_STEP * (pity - PITY_START + 1)) : BASE[6];
    const scale = (1 - six) / (1 - BASE[6]);
    return { 6: six, 5: BASE[5] * scale, 4: BASE[4] * scale, 3: BASE[3] * scale };
  }

  function newCounter() {
    return { pity: 0, bannerPulls: 0, gotFiveUp: false, rateUp6Got: [], total: 0, counts: { 6: 0, 5: 0, 4: 0, 3: 0 }, history: [], sparkUsed: false };
  }

  /** 배너가 바뀔 때: 일반 배너끼리는 천장(pity)이 이어지고, 배너별 기록은 새로 시작한다. */
  function resetForNewBanner(counter, keepPity) {
    const fresh = newCounter();
    if (keepPity) fresh.pity = counter.pity;
    return fresh;
  }

  function rollRarity(counter, rng) {
    const rates = rarityRates(counter.pity);
    const isTenthWithoutFive = counter.bannerPulls === 9 && !counter.gotFiveUp;
    if (isTenthWithoutFive) return rng() < rates[6] / (rates[6] + rates[5]) ? 6 : 5;
    let point = rng();
    for (const rarity of [6, 5, 4, 3]) {
      point -= rates[rarity];
      if (point < 0) return rarity;
    }
    return 3;
  }

  const pickUniform = (list, rng) => list[Math.floor(rng() * list.length)];

  /** 픽업 강제(포커스) 대상이 있으면 돌려준다. 일반 배너 전용. */
  function focusTarget(banner, counter) {
    if (banner.type !== "standard") return null;
    const missing = banner.rateUp6.filter((id) => !counter.rateUp6Got.includes(id));
    if (counter.bannerPulls >= FOCUS_FIRST && counter.rateUp6Got.length === 0) return missing;
    if (counter.bannerPulls >= FOCUS_SECOND && counter.rateUp6Got.length === 1) return missing;
    return null;
  }

  function pickSix(banner, pool, counter, rng) {
    const focus = focusTarget(banner, counter);
    if (focus && focus.length) return { id: pickUniform(focus, rng), focus: true };
    if (banner.type === "standard") {
      if (rng() < 0.5) return { id: pickUniform(banner.rateUp6, rng) };
      return { id: pickUniform(pool[6].filter((op) => !banner.rateUp6.includes(op.id)).map((op) => op.id), rng) };
    }
    const roll = rng();
    if (roll < 0.35) return { id: banner.rateUpLimited };
    if (roll < 0.7) return { id: banner.rateUp6 };
    // 나머지 30%: 일반 6★ 가중치 1, 같은 시리즈 이전 한정 가중치 5
    const offRate = pool[6].filter((op) => op.id !== banner.rateUp6).map((op) => ({ id: op.id, w: 1 }))
      .concat(banner.previousLimited.map((id) => ({ id, w: 5 })));
    return { id: Common.weightedPick(offRate, (x) => x.w, rng).id };
  }

  function pickFive(banner, pool, rng) {
    const rateUp = banner.rateUp5;
    if (rateUp.length && rng() < 0.5) return pickUniform(rateUp, rng);
    return pickUniform(pool[5].filter((op) => !rateUp.includes(op.id)).map((op) => op.id), rng);
  }

  function groupByRarity(operators) {
    const pool = { 6: [], 5: [], 4: [], 3: [] };
    for (const op of operators) if (pool[op.rarity]) pool[op.rarity].push(op);
    return pool;
  }

  /** 한 번 뽑는다. counter를 바꾸고 결과를 돌려준다. */
  function pullOnce(banner, pool, counter, rng = Common.randomFloat) {
    const rarity = rollRarity(counter, rng);
    let id;
    let focus = false;
    if (rarity === 6) ({ id, focus } = pickSix(banner, pool, counter, rng));
    else if (rarity === 5) id = pickFive(banner, pool, rng);
    else id = pickUniform(pool[rarity], rng).id;

    counter.bannerPulls += 1;
    counter.total += 1;
    counter.counts[rarity] += 1;
    if (rarity >= 5) counter.gotFiveUp = true;
    counter.pity = rarity === 6 ? 0 : counter.pity + 1;
    const isRateUp = (rarity === 6 && (banner.type === "standard" ? banner.rateUp6.includes(id) : id === banner.rateUp6 || id === banner.rateUpLimited))
      || (rarity === 5 && banner.rateUp5.includes(id));
    if (rarity === 6 && banner.type === "standard" && banner.rateUp6.includes(id) && !counter.rateUp6Got.includes(id)) counter.rateUp6Got.push(id);
    const result = { id, rarity, number: counter.bannerPulls, rateUp: isRateUp, focus };
    if (rarity >= 5) counter.history.unshift(result);
    return result;
  }

  function pullMany(banner, pool, counter, times, rng) {
    return Array.from({ length: times }, () => pullOnce(banner, pool, counter, rng));
  }

  const canSpark = (banner, counter) => banner.type === "limited" && counter.bannerPulls >= SPARK && !counter.sparkUsed;

  const api = {
    BASE, PITY_START, FOCUS_FIRST, SPARK, ORUNDUM_PER_PULL, standardPool, rarityRates, newCounter, resetForNewBanner,
    groupByRarity, pullOnce, pullMany, canSpark, focusTarget,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.GachaCore = api;
})(typeof window !== "undefined" ? window : globalThis);
