/*
 * 가챠 시뮬레이터(명조·붕괴: 스타레일·명일방주: 엔드필드) — 순수 로직(node로 테스트).
 *
 * 확률 출처
 *  - 기본 확률·천장·픽업 확률은 각 게임이 공개한 값.
 *  - 소프트 천장(확률이 오르기 시작하는 회차와 오르는 폭)은 공식 공개가 없어 커뮤니티 집계값을 쓰고,
 *    공식 '종합 확률(천장 포함)'에 맞춰 기울기를 정했다.
 *      스타레일 캐릭터 0.6% · 74회부터 +6%/회 · 90 확정 → 종합 1.605% (공식 1.6%)
 *      스타레일 광추   0.8% · 66회부터 +7%/회 · 80 확정 → 종합 1.872% (공식 1.87%)
 *      명조           0.8% · 68회부터 +4%/회 · 80 확정 → 종합 1.805% (공식 1.8%)
 *      엔드필드 캐릭터 0.8% · 66회부터 +5%/회 · 80 확정(커뮤니티 정리 기준)
 *  - 4★ 10회 확정: 스타레일은 9회째부터 크게 오르는 흐름(캐릭터 +50% → 종합 13%, 광추 8회째부터 +42% → 14.8%),
 *    명조·엔드필드는 '10회 안에 4★(5★) 이상' 규칙이라 최고 등급도 카운트를 초기화한다(명조 종합 12%).
 *
 * 등급은 top(최고) · mid(그 아래, 10회 확정) · low(나머지) 세 단계로 다룬다.
 */
(function (root) {
  "use strict";

  const GAMES = {
    hsr: {
      name: "붕괴: 스타레일", short: "스타레일", currency: "성옥", perPull: 160,
      tiers: { top: "5★", mid: "4★", low: "3★" },
      banners: {
        char: {
          label: "캐릭터 이벤트 워프", item: "캐릭터",
          top: { base: 0.006, softStart: 74, softInc: 0.06, hard: 90, featured: 0.5, guarantee: true },
          mid: { base: 0.051, softStart: 9, softInc: 0.5, hard: 10, featured: 0.5, guarantee: true },
          names: { topF: "픽업 5★ 캐릭터", topS: "상시 5★ 캐릭터", midF: "픽업 4★ 캐릭터", midS: "4★ 캐릭터·광추", low: "3★ 광추" },
        },
        weapon: {
          label: "광추 이벤트 워프", item: "광추",
          top: { base: 0.008, softStart: 66, softInc: 0.07, hard: 80, featured: 0.75, guarantee: true },
          mid: { base: 0.066, softStart: 8, softInc: 0.42, hard: 10, featured: 0.75, guarantee: true },
          names: { topF: "픽업 5★ 광추", topS: "상시 5★ 광추", midF: "픽업 4★ 광추", midS: "4★ 캐릭터·광추", low: "3★ 광추" },
        },
      },
      notes: ["캐릭터: 5★ 0.6%(종합 1.6%), 90회 확정, 픽업 50% · 픽뚫 다음 5★는 픽업 확정. 4★ 5.1%(종합 13%), 10회 확정, 픽업 50%. 3★ 광추 94.3%.",
        "광추: 5★ 0.8%(종합 1.87%), 80회 확정, 픽업 75% · 픽뚫 다음 픽업 확정. 4★ 6.6%(종합 14.8%), 10회 확정, 픽업 75%. 3★ 광추 92.6%.",
        "천장·확정은 같은 종류 배너끼리 이어집니다."],
    },
    wuwa: {
      name: "명조: 워더링 웨이브", short: "명조", currency: "성음", perPull: 160,
      tiers: { top: "5★", mid: "4★", low: "3★" },
      banners: {
        char: {
          label: "한정 캐릭터 튜닝", item: "공명자",
          top: { base: 0.008, softStart: 68, softInc: 0.04, hard: 80, featured: 0.5, guarantee: true },
          mid: { base: 0.06, softStart: 0, softInc: 0, hard: 10, featured: 0.5, guarantee: true, resetByTop: true },
          names: { topF: "픽업 5★ 공명자", topS: "상시 5★ 공명자", midF: "픽업 4★ 공명자", midS: "4★ 공명자·무기", low: "3★ 무기" },
        },
        weapon: {
          label: "한정 무기 튜닝", item: "무기",
          top: { base: 0.008, softStart: 68, softInc: 0.04, hard: 80, featured: 1, guarantee: false },
          mid: { base: 0.06, softStart: 0, softInc: 0, hard: 10, featured: 0.5, guarantee: true, resetByTop: true },
          names: { topF: "픽업 5★ 무기", topS: "상시 5★ 무기", midF: "픽업 4★ 무기", midS: "4★ 공명자·무기", low: "3★ 무기" },
        },
      },
      notes: ["캐릭터: 5★ 0.8%(종합 1.8%), 80회 확정, 픽업 50% · 픽뚫 다음 5★는 픽업 확정. 4★ 6%(종합 12%), 10회 안에 4★ 이상 확정(5★가 나와도 새로 셈). 3★ 무기 93.2%.",
        "무기: 5★ 0.8%(종합 1.8%), 80회 확정, 5★가 나오면 100% 픽업 무기. 4★ 6%, 3★ 무기 93.2%.",
        "천장·확정은 같은 종류 배너끼리 이어집니다."],
    },
    endfield: {
      name: "명일방주: 엔드필드", short: "엔드필드", currency: "오로베릴", perPull: 500,
      tiers: { top: "6★", mid: "5★", low: "4★" },
      banners: {
        char: {
          label: "특별 헤드헌팅", item: "오퍼레이터",
          top: { base: 0.008, softStart: 66, softInc: 0.05, hard: 80, featured: 0.5, guarantee: false, spark: 120 },
          mid: { base: 0.08, softStart: 0, softInc: 0, hard: 10, featured: 0, guarantee: false, resetByTop: true },
          names: { topF: "픽업 6★ 오퍼레이터", topS: "상시 6★ 오퍼레이터", midF: "5★ 오퍼레이터", midS: "5★ 오퍼레이터", low: "4★ 오퍼레이터" },
        },
        weapon: {
          label: "무기 지급(Arsenal)", item: "무기", tenOnly: true, currency: "무기 지급권", perPull: 198,
          top: { base: 0.04, softStart: 0, softInc: 0, hard: 40, featured: 0.25, guarantee: false, spark: 80 },
          mid: { base: 0.15, softStart: 0, softInc: 0, hard: 0, featured: 0, guarantee: false },
          names: { topF: "픽업 6★ 무기", topS: "다른 6★ 무기", midF: "5★ 무기", midS: "5★ 무기", low: "4★ 무기" },
        },
      },
      notes: ["캐릭터: 6★ 0.8%, 66회부터 확률 상승(+5%/회), 80회 확정, 픽업 50% · 픽뚫해도 다음 확정은 없음. 대신 한 배너에서 120회째에 픽업 6★ 확정(배너당 1번). 5★ 8%, 10회마다 5★ 이상 확정. 4★ 91.2%.",
        "무기: 10연차로만 뽑습니다. 6★ 4%, 40회마다 6★ 확정(픽업 25%), 한 배너에서 80회째에 픽업 6★ 무기 확정(1번). 5★ 15%, 4★ 81%.",
        "80회 천장은 특별 헤드헌팅끼리 이어지고, 120회·무기 천장은 배너마다 새로 셉니다. 30회 무료 10연차 같은 보너스는 시뮬레이터에 넣지 않았습니다."],
    },
  };

  /** 천장 카운트 n번째(1부터) 뽑기에서의 확률. */
  function rate(t, n) {
    if (t.hard && n >= t.hard) return 1;
    if (t.softStart && n >= t.softStart) return Math.min(1, t.base + t.softInc * (n - t.softStart + 1));
    return t.base;
  }

  /** 새 기록. 천장 카운트는 '마지막 당첨 뒤로 몇 번 뽑았나'. */
  function newState() {
    return {
      total: 0, topPity: 0, midPity: 0, topGuar: false, midGuar: false,
      bannerPulls: 0, sparkUsed: false, gotFeatured: false,
      counts: { topF: 0, topS: 0, midF: 0, midS: 0, low: 0 },
      history: [], // 최고 등급만: { no, pity, featured, kind }
    };
  }

  /**
   * 한 번 뽑기. 새 상태와 결과를 돌려준다. rand()는 0~1 난수.
   * 결과: { tier: "top"|"mid"|"low", kind: "topF"|"topS"|"midF"|"midS"|"low", pity, spark?, guaranteed? }
   */
  const clone = (st) => ({ ...st, counts: { ...st.counts }, history: st.history.slice() });

  function pullOnce(state, banner, rand = Math.random) {
    const s = clone(state);
    return { state: s, result: step(s, banner, rand) };
  }

  /** s를 직접 바꾸며 한 번 뽑는다. */
  function step(s, banner, rand) {
    const { top, mid } = banner;
    const wasGuar = s.topGuar;
    s.total++; s.bannerPulls++; s.topPity++; s.midPity++;
    let res;
    const sparkNow = top.spark && !s.sparkUsed && !s.gotFeatured && s.bannerPulls >= top.spark;
    if (sparkNow || rand() < rate(top, s.topPity)) {
      // 최고 등급: 120·80회 확정(spark) > 픽뚫 뒤 확정 > 픽업 확률
      let featured;
      if (sparkNow) { featured = true; s.sparkUsed = true; }
      else if (s.topGuar) featured = true;
      else featured = rand() < top.featured;
      if (top.guarantee) s.topGuar = !featured;
      if (featured) s.gotFeatured = true;
      res = { tier: "top", kind: featured ? "topF" : "topS", pity: s.topPity, spark: sparkNow, guaranteed: !sparkNow && wasGuar };
      s.history.push({ no: s.total, pity: s.topPity, featured, spark: sparkNow, guaranteed: res.guaranteed });
      s.topPity = 0;
      // 명조·엔드필드는 최고 등급도 '10회 안에 4★(5★) 이상'을 채운다. 스타레일은 mid 천장이 그대로 쌓인다.
      if (mid.resetByTop) s.midPity = 0;
    } else if (rand() < (mid.hard || mid.base ? rate(mid, s.midPity) : 0)) {
      let featured;
      if (!mid.featured) featured = false;
      else if (s.midGuar) featured = true;
      else featured = rand() < mid.featured;
      if (mid.guarantee) s.midGuar = !featured;
      res = { tier: "mid", kind: mid.featured ? (featured ? "midF" : "midS") : "midF", pity: s.midPity };
      s.midPity = 0;
    } else {
      res = { tier: "low", kind: "low" };
    }
    s.counts[res.kind]++;
    return res;
  }

  function pull(state, banner, times, rand = Math.random) {
    const results = [];
    const s = clone(state);
    for (let i = 0; i < times; i++) results.push(step(s, banner, rand));
    return { state: s, results };
  }

  /** 픽업 최고 등급이 나올 때까지(안전하게 최대 limit회). 10연차 전용이면 10회씩. */
  function pullUntilFeatured(state, banner, rand = Math.random, limit = 1000) {
    const s = clone(state), results = [];
    const n = banner.tenOnly ? 10 : 1;
    const before = state.counts.topF;
    while (s.counts.topF === before && results.length < limit) {
      for (let i = 0; i < n; i++) results.push(step(s, banner, rand));
    }
    return { state: s, results };
  }

  /** 새 배너(같은 종류)로 넘어가기: 이어지는 천장·확정은 남기고, 배너마다 새로 세는 것만 초기화. */
  function newBanner(state, game, type) {
    const s = { ...state, bannerPulls: 0, sparkUsed: false, gotFeatured: false };
    if (game === "endfield" && type === "weapon") s.topPity = 0; // 무기 지급 천장은 배너마다
    return s;
  }

  const api = { GAMES, rate, newState, pullOnce, pull, pullUntilFeatured, newBanner };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.GachaSimCore = api;
})(typeof window !== "undefined" ? window : globalThis);
