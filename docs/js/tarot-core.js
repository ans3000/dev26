/*
 * 타로 순수 로직: 카드 뽑기, 스프레드 풀이, 전체 흐름 요약, 예/아니오, 가챠 운세.
 * 카드·스프레드 데이터는 TAROT_DATA(tools/build_data.py가 tarot_data에서 만든다).
 */
(function (root) {
  "use strict";
  const Common = root.Common || (typeof require !== "undefined" ? require("./common.js") : null);

  // 가챠 운세는 데이터에 없는 이 사이트 전용 스프레드다
  const GACHA_SPREAD = {
    id: "gacha", name_ko: "가챠 운세", name_en: "Gacha Fortune", card_count: 3,
    positions: [
      { index: 1, name: "지금 내 가챠 기운", description: "오늘 뽑기 운의 흐름" },
      { index: 2, name: "나올 것 같은 것", description: "결과로 다가오는 기운" },
      { index: 3, name: "지갑의 조언", description: "얼마나, 언제 돌릴지" },
    ],
  };

  // ---------- 운세 ----------
  // 주제마다 잘 맞는 수트: 그 수트 카드가 나오면 점수를 더 크게 본다
  const TOPICS = {
    love: { label: "연애운", suit: "cups", good: "마음이 통하는 흐름", care: "서운함이 쌓이기 쉬운 흐름" },
    money: { label: "금전운", suit: "pentacles", good: "돈이 들어오고 모이는 흐름", care: "새는 돈을 막아야 하는 흐름" },
    work: { label: "일·학업운", suit: "wands", good: "밀어붙이면 성과가 나는 흐름", care: "속도보다 방향을 다시 볼 흐름" },
    health: { label: "건강운", suit: "wands", good: "활력이 차오르는 흐름", care: "쉬어 가야 하는 흐름" },
    people: { label: "인간관계운", suit: "swords", good: "말이 잘 통하고 오해가 풀리는 흐름", care: "말 한마디가 오해를 부르는 흐름" },
  };
  const DAILY_AREAS = ["total", "love", "money", "work"];
  const AREA_LABEL = { total: "총운", love: "연애운", money: "금전운", work: "일·학업운" };

  const FORTUNE_SPREADS = [
    {
      id: "daily", name_ko: "오늘의 운세", name_en: "Daily Fortune", card_count: 4, fortune: "daily",
      positions: DAILY_AREAS.map((a, i) => ({ index: i + 1, name: AREA_LABEL[a], description: `오늘의 ${AREA_LABEL[a]}` })),
    },
    {
      id: "topic", name_ko: "주제별 운세", name_en: "Topic Fortune", card_count: 3, fortune: "topic",
      positions: [
        { index: 1, name: "지금의 흐름", description: "이 주제에서 지금 내가 서 있는 곳" },
        { index: 2, name: "조언", description: "흐름을 좋게 바꾸는 방법" },
        { index: 3, name: "결과", description: "조언을 따르면 다가올 모습" },
      ],
    },
  ];

  // 원소 → 행운의 색. 카드 데이터의 element(불·물·공기·흙)를 쓴다
  const ELEMENT_COLOR = { 불: "빨강·주황", 물: "파랑·남색", 공기: "하늘색·노랑", 흙: "초록·갈색" };

  /** 카드 한 장의 운세 점수: 정 +1 / 역 −1, 메이저 ×1.5, 주제와 맞는 수트 ×1.5. */
  function fortuneCardScore(pick, suit) {
    let score = pick.reversed ? -1 : 1;
    if (pick.card.arcana === "major") score *= 1.5;
    if (suit && pick.card.suit === suit) score *= 1.5;
    return score;
  }
  // 한 장 최고점: 메이저(×1.5)와 주제 수트(×1.5)는 동시에 될 수 없어서 1.5가 끝이다
  const MAX_CARD_SCORE = 1.5;
  const starsOf = (score, max) => Math.max(1, Math.min(5, Math.round(3 + (score / max) * 2)));

  /** 오늘의 운세: 4장이 각각 총운·연애·금전·일 자리. 영역별 별점 + 행운의 색·숫자. */
  function dailyFortune(picks) {
    const areas = DAILY_AREAS.map((area, i) => {
      const pick = picks[i];
      const topic = TOPICS[area];
      const score = fortuneCardScore(pick, topic ? topic.suit : null);
      const stars = starsOf(score, MAX_CARD_SCORE);
      return { area, label: AREA_LABEL[area], pick, score, stars, text: topic ? (score >= 0 ? topic.good : topic.care) : reading(pick).meaning };
    });
    const best = areas.slice(1).reduce((a, b) => (b.score > a.score ? b : a));
    const totalCard = picks[0].card;
    return {
      areas, best,
      luckyColor: ELEMENT_COLOR[totalCard.element] || "흰색",
      luckyNumber: (picks.reduce((s, p) => s + p.card.number, 0) % 9) + 1,
    };
  }

  /** 주제별 운세: 지금·조언·결과 3장. 결과 카드를 두 배로 쳐서 별점을 낸다. */
  function topicFortune(picks, topicKey) {
    const topic = TOPICS[topicKey];
    const scores = picks.map((p) => fortuneCardScore(p, topic.suit));
    const total = scores[0] + scores[1] + scores[2] * 2;
    const stars = starsOf(total, MAX_CARD_SCORE * 4); // 지금 + 조언 + 결과×2
    const advice = reading(picks[1]);
    return {
      topic, scores, total, stars,
      headline: total >= 0 ? topic.good : topic.care,
      advice: `${picks[1].reversed ? "피할 것" : "해 볼 것"}: ${advice.keywords.join(", ")}`,
    };
  }

  /** 덱에서 중복 없이 n장. reversedOn이면 각 카드가 반반 확률로 역방향. */
  function drawCards(deck, n, { reversedOn = true, rng = Common.randomInt } = {}) {
    return Common.shuffle(deck, rng).slice(0, n).map((card) => ({ card, reversed: reversedOn && rng(2) === 1 }));
  }

  const reading = (pick) => (pick.reversed ? pick.card.reversed : pick.card.upright);
  const MINOR_RANK = { 1: "에이스", 11: "시종", 12: "기사", 13: "여왕", 14: "왕" };
  const rankLabel = (card) => (card.arcana === "major" ? toRoman(card.number) : card.number <= 10 && card.number > 1 ? String(card.number) : MINOR_RANK[card.number]);

  function toRoman(n) {
    if (n === 0) return "0";
    const map = [[10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
    let out = "";
    for (const [v, s] of map) while (n >= v) { out += s; n -= v; }
    return out;
  }

  /**
   * 전체 흐름 요약: 메이저 비율(운명적인 흐름인지), 가장 많은 수트(어떤 주제인지), 정·역 비율(순탄한지).
   */
  function summarize(picks, suits) {
    const majors = picks.filter((p) => p.card.arcana === "major").length;
    const upright = picks.filter((p) => !p.reversed).length;
    const suitCount = {};
    for (const p of picks) if (p.card.suit) suitCount[p.card.suit] = (suitCount[p.card.suit] || 0) + 1;
    const topSuit = Object.keys(suitCount).sort((a, b) => suitCount[b] - suitCount[a])[0];
    const lines = [];
    if (picks.length > 1 && majors / picks.length >= 0.5) lines.push("메이저 카드가 많습니다. 내 의지보다 큰 흐름이 움직이는 시기예요.");
    else if (majors === 0 && picks.length > 1) lines.push("메이저 카드가 없습니다. 일상 속 선택으로 충분히 바꿀 수 있는 일이에요.");
    if (topSuit && suitCount[topSuit] >= 2) lines.push(`${suits[topSuit].name_ko}(${suits[topSuit].element}) 카드가 많습니다. 주제는 '${suits[topSuit].theme}'.`);
    const ratio = upright / picks.length;
    lines.push(ratio >= 0.7 ? "정방향이 많아 흐름이 순탄한 편입니다." : ratio <= 0.3 ? "역방향이 많아 막힌 곳을 먼저 풀어야 합니다." : "좋은 기운과 막힌 기운이 섞여 있습니다. 균형을 잡는 게 핵심이에요.");
    return { majors, upright, topSuit, lines };
  }

  /** 예/아니오: 정방향 = 예, 역방향 = 아니오. 메이저면 더 분명한 답으로 본다. */
  function yesNo(pick) {
    const strong = pick.card.arcana === "major";
    if (!pick.reversed) return { answer: "예", text: strong ? "분명한 예" : "예, 가능성이 높아요" };
    return { answer: "아니오", text: strong ? "분명한 아니오" : "지금은 아니오, 때를 기다려요" };
  }

  // ---------- 가챠 운세 ----------
  // 특별한 카드: 정방향/역방향 점수. 나머지는 정방향 +1, 역방향 −1(메이저는 ×1.5)
  const GACHA_SPECIAL = {
    major_10: [4, -3, "운명의 수레바퀴: 확률의 신이 지켜보고 있다"],
    major_19: [3, -1, "태양: 화면이 금빛으로 물든다"],
    major_17: [3, -1, "별: 바라던 픽업에 손이 닿는다"],
    major_21: [3, -1, "세계: 도감 완성의 기운"],
    major_01: [2, -2, "마법사: 원하는 것을 끌어오는 손"],
    major_00: [1, -2, "바보: 무심코 누른 1연차가 터질 수도"],
    major_16: [-3, -1, "탑: 천장까지 각오해야 할 수도"],
    major_18: [-2, 0, "달: 확률표의 착시. 기대가 과하다"],
    major_13: [-1, -1, "죽음: 이번 픽업은 보내 주는 것도 방법"],
  };
  const SUIT_GACHA = { wands: "기세", cups: "애정", swords: "판단", pentacles: "재화" };
  const VERDICTS = [
    { min: 6, title: "지금이 기회! 10연차 GO", text: "기운이 확실히 몰려 있어요. 미뤄 둔 픽업이 있다면 오늘입니다." },
    { min: 3, title: "1연차로 간 보기", text: "나쁘지 않은 흐름이에요. 몇 번 돌려 보고 반응이 오면 이어 가세요." },
    { min: 0, title: "무료 뽑기·일일 뽑기만", text: "애매한 날이에요. 재화는 아끼고 무료 기회만 챙기세요." },
    { min: -Infinity, title: "존버하세요", text: "오늘은 지갑을 닫을 때. 다음 픽업이나 천장 확정 때를 노리세요." },
  ];

  function gachaCardScore(pick) {
    const special = GACHA_SPECIAL[pick.card.id];
    if (special) return { score: pick.reversed ? special[1] : special[0], note: special[2] };
    let score = pick.reversed ? -1 : 1;
    if (pick.card.arcana === "major") score *= 1.5;
    // 펜타클(돈)이 역방향이면 지갑 경고를 한 번 더
    if (pick.card.suit === "pentacles" && pick.reversed) score -= 1;
    const theme = pick.card.suit ? SUIT_GACHA[pick.card.suit] : "운명";
    return { score, note: `${theme}의 카드 ${pick.reversed ? "역방향: 흐름이 막혀 있다" : "정방향: 흐름이 열려 있다"}` };
  }

  /** 세 장으로 오늘의 가챠 운세. luck은 재미용 '당첨 기운' 수치(5~99). */
  function gachaFortune(picks) {
    const scored = picks.map((p) => ({ ...p, ...gachaCardScore(p) }));
    const total = scored.reduce((s, p) => s + p.score, 0);
    const verdict = VERDICTS.find((v) => total >= v.min);
    const luck = Math.max(5, Math.min(99, Math.round(50 + total * 7)));
    const third = picks[2] || picks[0];
    // 조언 카드 번호로 '행운의 횟수·시간'을 정한다(재미 요소)
    const luckyPulls = total >= 6 ? 10 : total >= 3 ? [1, 3, 5][third.card.number % 3] : 1;
    const luckyHour = (third.card.number * 7 + (third.reversed ? 12 : 0)) % 24;
    return { scored, total, verdict, luck, luckyPulls, luckyHour };
  }

  const api = { GACHA_SPREAD, FORTUNE_SPREADS, TOPICS, dailyFortune, topicFortune, fortuneCardScore, drawCards, reading, rankLabel, toRoman, summarize, yesNo, gachaFortune, gachaCardScore };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.TarotCore = api;
})(typeof window !== "undefined" ? window : globalThis);
