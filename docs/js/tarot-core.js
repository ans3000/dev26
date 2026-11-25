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
  // 주제마다 잘 맞는 수트: 그 수트 카드가 나오면 점수를 더 크게 본다. total(전체운)은 수트 가중치 없음
  const TOPICS = {
    total: { label: "전체운", suit: null, good: "전반적으로 흐름이 열려 있어요", care: "전반적으로 한 템포 쉬어 갈 때예요" },
    love: { label: "연애운", suit: "cups", good: "마음이 통하는 흐름이에요", care: "서운함이 쌓이기 쉬운 흐름이에요" },
    money: { label: "금전운", suit: "pentacles", good: "돈이 들어오고 모이는 흐름이에요", care: "새는 돈부터 막아야 하는 흐름이에요" },
    work: { label: "일·학업운", suit: "wands", good: "밀어붙인 만큼 성과가 나는 흐름이에요", care: "속도보다 방향을 다시 볼 흐름이에요" },
    health: { label: "건강운", suit: "wands", good: "활력이 차오르는 흐름이에요", care: "쉬어 가야 하는 흐름이에요" },
    people: { label: "인간관계운", suit: "swords", good: "말이 잘 통하고 오해가 풀리는 흐름이에요", care: "말 한마디가 오해를 부르기 쉬운 흐름이에요" },
  };
  const DAILY_AREAS = ["total", "love", "money", "work"];
  const AREA_LABEL = { total: "총운", love: "연애운", money: "금전운", work: "일·학업운" };
  // 별 개수 → 한마디. 별점만 보고도 감이 오게 한다
  const STAR_WORD = { 5: "아주 좋아요", 4: "좋아요", 3: "무난해요", 2: "주의가 필요해요", 1: "조심하세요" };

  const FORTUNE_SPREADS = [
    {
      id: "daily", name_ko: "오늘의 운세", name_en: "Daily Fortune", card_count: 4, fortune: "daily",
      positions: DAILY_AREAS.map((a, i) => ({ index: i + 1, name: AREA_LABEL[a], description: `오늘의 ${AREA_LABEL[a]}` })),
    },
  ];
  // 쓰리 카드(과거·현재·미래)는 주제를 골라 볼 수 있다(예전 '주제별 운세'를 합침)
  const TOPIC_SPREAD_ID = "three_card";

  // 주제 × 수트 풀이 [정방향, 역방향]. 같은 카드라도 주제에 따라 읽는 방향이 달라지게 한다
  const SUIT_AREA = {
    total: {
      wands: ["의욕이 차오르는 하루. 먼저 움직이면 일이 풀려요", "마음만 급하고 손이 안 따라가요. 하나만 골라 끝내세요"],
      cups: ["기분 좋은 일과 따뜻한 사람이 있는 하루예요", "감정 기복이 커요. 작은 일에 서운해하지 마세요"],
      swords: ["판단이 또렷해요. 미뤄 둔 결정을 내리기 좋아요", "생각이 꼬이고 말이 날카로워지기 쉬워요"],
      pentacles: ["현실적인 성과가 손에 잡히는 하루예요", "돈·몸·시간 관리가 흐트러지기 쉬워요"],
    },
    love: {
      wands: ["설렘과 적극성이 통해요. 먼저 연락해 보세요", "밀어붙이면 부담이 돼요. 속도를 상대에게 맞추세요"],
      cups: ["마음이 잘 통하고 감정이 깊어지는 흐름이에요", "서운함이 쌓이기 쉬워요. 솔직하게 말로 꺼내세요"],
      swords: ["대화로 오해를 풀고 관계를 정리하기 좋아요", "말 한마디가 상처가 될 수 있어요. 말투를 조심하세요"],
      pentacles: ["화려하진 않아도 꾸준히 신뢰가 쌓이는 관계예요", "현실 문제(돈·시간)로 부딪히기 쉬워요"],
    },
    money: {
      wands: ["적극적으로 움직인 만큼 수입 기회가 생겨요", "충동 지출과 무리한 투자를 조심하세요"],
      cups: ["사람을 통해 들어오는 도움·선물 운이 있어요", "기분 따라 쓰는 돈이 새요. 장바구니는 하루 묵히세요"],
      swords: ["계산이 정확해요. 계약·비교·정리에 좋아요", "계산 실수나 손해 보는 판단을 조심하세요"],
      pentacles: ["돈이 들어오고 모이는 흐름이에요", "새는 돈을 막아야 해요. 고정 지출부터 점검하세요"],
    },
    work: {
      wands: ["추진력이 좋아요. 새 일을 시작하거나 밀어붙이기 좋아요", "일을 벌이기만 하고 마무리가 약해요"],
      cups: ["팀 분위기가 좋고 도움을 주고받기 좋아요", "의욕이 떨어지기 쉬워요. 작은 목표부터 잡으세요"],
      swords: ["분석·기획·시험처럼 머리 쓰는 일에 강해요", "판단 착오나 갈등을 조심하세요. 한 번 더 확인하세요"],
      pentacles: ["꾸준히 한 만큼 성과와 평가가 따라와요", "성과가 더디게 느껴져요. 기본기를 다시 다지세요"],
    },
    health: {
      wands: ["활력이 넘쳐요. 운동을 시작하기 좋아요", "무리하면 탈이 나요. 열·염증·과로를 조심하세요"],
      cups: ["마음이 편해지면 몸도 가벼워져요", "감정 소모와 수면 부족을 조심하세요"],
      swords: ["몸 상태를 정확히 알고 관리하기 좋아요", "긴장과 두통·스트레스성 피로를 조심하세요"],
      pentacles: ["규칙적인 식사와 생활이 몸을 지켜 줘요", "먹는 것·자는 시간이 흐트러지기 쉬워요"],
    },
    people: {
      wands: ["먼저 다가가면 새 인연이 생겨요", "기 싸움이 붙기 쉬워요. 한발 물러서세요"],
      cups: ["정이 오가고 오래된 사이가 더 가까워져요", "서운함이 쌓이는 사람이 있어요. 거리를 조절하세요"],
      swords: ["솔직한 대화로 오해가 풀려요", "말이 와전되기 쉬워요. 뒷말은 피하세요"],
      pentacles: ["믿을 만한 사람과 실속 있는 관계가 이어져요", "돈이 얽힌 부탁은 거절해도 괜찮아요"],
    },
  };

  // 메이저 카드는 수트가 없어, 카드 본래 뜻 앞에 주제를 붙여 읽는다
  const AREA_FRAME = { total: "", love: "연애에서는 ", money: "돈 문제에서는 ", work: "일·공부에서는 ", health: "몸과 마음은 ", people: "사람 사이에서는 " };

  /** 이 카드를 이 주제로 읽은 문장. */
  function areaReading(pick, area) {
    const r = reading(pick);
    if (pick.card.arcana === "major") return `${AREA_FRAME[area] || ""}${r.meaning}`;
    return SUIT_AREA[area][pick.card.suit][pick.reversed ? 1 : 0];
  }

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

  /** 오늘의 운세: 4장이 각각 총운·연애·금전·일 자리. 영역별 별점 + 한 줄 요약 + 행운의 색·숫자. */
  function dailyFortune(picks) {
    const areas = DAILY_AREAS.map((area, i) => {
      const pick = picks[i];
      const score = fortuneCardScore(pick, TOPICS[area].suit);
      const stars = starsOf(score, MAX_CARD_SCORE);
      return { area, label: AREA_LABEL[area], pick, score, stars, word: STAR_WORD[stars], keywords: reading(pick).keywords, text: areaReading(pick, area) };
    });
    const details = areas.slice(1);
    const best = details.reduce((a, b) => (b.score > a.score ? b : a));
    const worst = details.reduce((a, b) => (b.score < a.score ? b : a));
    const totalPick = picks[0];
    const summary = best.score === worst.score
      ? `오늘은 영역마다 기운이 고르게 ${best.score >= 0 ? "좋아요" : "가라앉아 있어요"}.`
      : `오늘은 ${best.label}이 가장 좋고, ${worst.label}은 ${worst.score < 0 ? "조심하는 게 좋아요" : "조금 약해요"}.`;
    return {
      areas, best, worst, summary,
      // 오늘의 한마디: 총운 카드의 첫 키워드
      word: `${reading(totalPick).keywords[0]}${totalPick.reversed ? "을(를) 경계하는 하루" : "의 하루"}`,
      luckyColor: ELEMENT_COLOR[totalPick.card.element] || "흰색",
      luckyNumber: (picks.reduce((s, p) => s + p.card.number, 0) % 9) + 1,
    };
  }

  /**
   * 쓰리 카드 운세(과거·현재·미래) + 주제. 미래가 가장 중요하므로 가중치 과거 0.5 · 현재 1 · 미래 2.
   * 문장은 모두 '뽑힌 카드를 이 주제로 읽은 것'이다.
   */
  function threeCardFortune(picks, topicKey = "total") {
    const topic = TOPICS[topicKey] || TOPICS.total;
    const weights = [0.5, 1, 2];
    const scores = picks.map((p) => fortuneCardScore(p, topic.suit));
    const total = scores.reduce((s, v, i) => s + v * weights[i], 0);
    const stars = starsOf(total, MAX_CARD_SCORE * 3.5);
    const [past, now, future] = picks;
    const kw = (p) => reading(p).keywords[0];
    // 흐름 문장: 과거 → 현재 → 미래 키워드. 미래가 좋아지는지 나빠지는지도 덧붙인다
    const trend = scores[2] > scores[1] ? "점점 나아지는 흐름" : scores[2] < scores[1] ? "지금보다 조심해야 할 흐름" : "지금의 흐름이 이어지는 모습";
    return {
      topic, scores, total, stars, word: STAR_WORD[stars],
      headline: total >= 0 ? topic.good : topic.care,
      flow: `${kw(past)} → ${kw(now)} → ${kw(future)} · ${trend}`,
      lines: picks.map((p) => areaReading(p, topicKey)),
      // 현재 카드가 정방향이면 살릴 점, 역방향이면 고칠 점
      advice: `${now.reversed ? "고칠 것" : "살릴 것"}: ${reading(now).keywords.join(", ")}${future.reversed ? " — 미래 카드가 역방향이라 지금 바꾸는 게 중요해요" : ""}`,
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

  const api = { GACHA_SPREAD, FORTUNE_SPREADS, TOPICS, TOPIC_SPREAD_ID, STAR_WORD, dailyFortune, threeCardFortune, fortuneCardScore, areaReading, drawCards, reading, rankLabel, toRoman, summarize, yesNo, gachaFortune, gachaCardScore };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.TarotCore = api;
})(typeof window !== "undefined" ? window : globalThis);
