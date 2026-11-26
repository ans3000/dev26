// 버튜버·캐릭터 사주와 타로(가챠 운세) 순수 로직 테스트.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const DOCS = path.join(__dirname, "..", "docs");
global.window = global;
require(path.join(DOCS, "data/saju.js"));
require(path.join(DOCS, "data/tarot.js"));
global.Common = require(path.join(DOCS, "js/common.js"));
global.SajuCore = require(path.join(DOCS, "js/saju-core.js"));
const V = require(path.join(DOCS, "js/vtuber-core.js"));
const T = require(path.join(DOCS, "js/tarot-core.js"));
const S = global.SajuCore;
const D = global.SAJU_DATA;
const TD = global.TAROT_DATA;
const names = (idx) => ["year", "month", "day", "hour"].map((k) => (idx[k] === null ? null : S.ganjiName(idx[k])));
const today = new Date(2026, 10, 25);

// ---------- 버튜버 ----------
test("버튜버: 데이터 예시 '루미나'(생일=데뷔일) 원국이 같다", () => {
  const r = V.analyzeCharacter({ mode: "character", month: 3, day: 14, birthHour: 20, birthMinute: 0,
    debut: { year: 2022, month: 3, day: 14, hour: 20, minute: 0 }, daewoonGender: "여" }, D, { today });
  assert.deepEqual(names(r.idx), ["임인", "계묘", "병인", "무술"]);
});

test("버튜버: '카게로' 1000살 → 대리 연도 1984, 데뷔 사주도 예시와 같다", () => {
  const r = V.analyzeCharacter({ mode: "hybrid", month: 10, day: 31, loreAge: 1000,
    debut: { year: 2024, month: 6, day: 1, hour: 21, minute: 0 }, daewoonGender: "남" }, D, { today });
  assert.equal(r.birth.year, 1984);
  assert.deepEqual(names(r.idx).slice(0, 3), ["갑자", "갑술", "무술"]);
  assert.deepEqual(names(r.debutPillars), ["갑진", "기사", "병신", "기해"]);
  assert.ok(r.birth.flags.some((f) => f.includes("데뷔 방송 시각")), "하이브리드: 시주는 데뷔 시각");
});

test("버튜버: 나이 역산 — 기준일에 생일이 안 지났으면 1년 더 뺀다", () => {
  const debut = { year: 2023, month: 1, day: 10, hour: 19, minute: 0 };
  assert.equal(V.resolveBirth({ mode: "character", month: 5, day: 1, loreAge: 17, debut }).year, 2005); // 5월생: 데뷔(1월) 땐 아직 16세
  assert.equal(V.resolveBirth({ mode: "character", month: 1, day: 5, loreAge: 17, debut }).year, 2006);
});

test("버튜버: 없는 날짜 보정, 생일 없으면 데뷔일, 데뷔 사주는 데뷔 순간", () => {
  const debut = { year: 2024, month: 7, day: 7, hour: 21, minute: 30 };
  const b1 = V.resolveBirth({ mode: "character", month: 2, day: 30, birthYear: 2001, debut });
  assert.equal(b1.day, 28);
  const b2 = V.resolveBirth({ mode: "character", birthYear: 2001, debut });
  assert.deepEqual([b2.month, b2.day], [7, 7]);
  const b3 = V.resolveBirth({ mode: "debut", debut });
  assert.deepEqual([b3.year, b3.hour, b3.minute], [2024, 21, 30]);
  assert.throws(() => V.resolveBirth({ mode: "debut" }));
});

test("버튜버: 연출 보정은 최대 1.0만 더하고 원국 숫자는 그대로", () => {
  const counts = { 목: 1, 화: 1, 토: 2, 금: 2, 수: 2 };
  const f = V.flavorCounts(counts, "용·드래곤", ["검정", "보라", "빨강"], D.vtuber.flavor_correction);
  const added = S.ELEMENTS.reduce((s, e) => s + f.after[e] - counts[e], 0);
  assert.ok(Math.abs(added - 1) < 1e-9);
  assert.equal(counts.토, 2);
});

test("버튜버: 성별은 남·여뿐이고, 남녀는 대운 방향이 반대다", () => {
  const base = { mode: "debut", debut: { year: 2024, month: 6, day: 1, hour: 21, minute: 0 } };
  const m = V.analyzeCharacter({ ...base, daewoonGender: "남" }, D, { today }).dw.direction;
  const f = V.analyzeCharacter({ ...base, daewoonGender: "여" }, D, { today }).dw.direction;
  assert.notEqual(m, f);
  // 예전에 저장된 다른 값은 여로 본다
  assert.equal(V.analyzeCharacter({ ...base, daewoonGender: "순행" }, D, { today }).dw.direction, f);
});

test("버튜버: 무성은 대운이 항상 순행", () => {
  for (const year of [2023, 2024]) {
    const r = V.analyzeCharacter({ mode: "debut", debut: { year, month: 6, day: 1, hour: 21, minute: 0 }, daewoonGender: "무성" }, D, { today });
    assert.equal(r.dw.direction, "순행");
  }
});

test("버튜버: RGB 테마색 → 오행, 여러 색을 넣어도 보정은 최대 1.0", () => {
  const cases = {
    // 분홍 계열은 연하든 진하든 화
    "#ffc0cb": "화", "#ffb6c1": "화", "#ff69b4": "화", "#ff1493": "화", "#ffb7c5": "화", "#f8c8dc": "화", "#fc8eac": "화",
    "#ffe4e1": "화", "#db7093": "화", "#c71585": "화", "#ff00ff": "화", "#ffa6c9": "화",
    "#ff0000": "화", "#dc143c": "화", "#ff8c00": "화", "#ff7f50": "화", "#ffdab9": "화",
    "#ffff00": "토", "#ffd400": "토", "#8b4513": "토", "#f5f5dc": "토", "#d2b48c": "토", "#808000": "토",
    "#ffffff": "금", "#c0c0c0": "금", "#808080": "금", "#d4af37": "금",
    "#000000": "수", "#000080": "수", "#191970": "수", "#800080": "수", "#e6e6fa": "수", "#c8a2c8": "수", "#7b68ee": "수",
    "#00ff00": "목", "#98ff98": "목", "#008080": "목", "#40e0d0": "목", "#87ceeb": "목", "#0000ff": "목", "#4169e1": "목",
    "FF0000": "화" };
  for (const [hex, e] of Object.entries(cases)) assert.equal(V.colorElement(hex), e, hex);
  assert.equal(V.colorElement("빨강"), null);
  assert.equal(V.colorInfo("#FFC0CB").name, "분홍");
  // 기준표의 색은 자기 이름으로 찾아진다
  for (const [name, hex, e] of V.PALETTE) assert.deepEqual([V.colorInfo(hex).name, V.colorInfo(hex).element], [name, e]);
  const counts = { 목: 2, 화: 2, 토: 2, 금: 1, 수: 1 };
  const f = V.flavorCounts(counts, "", ["#ff0000", "#ff69b4", "#ffa500", "#d9483b", "#cc0000"], D.vtuber.flavor_correction);
  const added = Object.values(f.after).reduce((a, b) => a + b, 0) - 8;
  assert.ok(Math.abs(added - 1) < 1e-9);
  assert.ok(f.after.화 > counts.화);
});

test("버튜버: 다음 기념일과 몇 주년", () => {
  const debut = { year: 2022, month: 3, day: 14 };
  assert.deepEqual(V.nextAnniversary(debut, today), { year: 2027, month: 3, day: 14, nth: 5 });
  assert.equal(V.nextAnniversary({ year: 2020, month: 12, day: 1 }, today).year, 2026);
});

// ---------- 타로 ----------
test("타로: 78장, 메이저 22 · 마이너 56", () => {
  assert.equal(TD.cards.length, 78);
  assert.equal(TD.cards.filter((c) => c.arcana === "major").length, 22);
});

test("타로: 같은 카드가 두 번 나오지 않고, 역방향 끄면 모두 정방향", () => {
  const picks = T.drawCards(TD.cards, 10);
  assert.equal(new Set(picks.map((p) => p.card.id)).size, 10);
  assert.ok(T.drawCards(TD.cards, 78, { reversedOn: false }).every((p) => !p.reversed));
});

test("타로: 예/아니오는 정방향 = 예, 역방향 = 아니오", () => {
  assert.equal(T.yesNo({ card: TD.cards[0], reversed: false }).answer, "예");
  assert.equal(T.yesNo({ card: TD.cards[0], reversed: true }).answer, "아니오");
});

test("가챠 운세: 수레바퀴·태양·별 정방향이면 10연차, 탑·달·펜타클 역방향이면 존버", () => {
  const byId = (id, reversed = false) => ({ card: TD.cards.find((c) => c.id === id), reversed });
  const good = T.gachaFortune([byId("major_10"), byId("major_19"), byId("major_17")]);
  assert.equal(good.verdict.title, "지금이 기회! 10연차 GO");
  assert.equal(good.luckyPulls, 10);
  const bad = T.gachaFortune([byId("major_16"), byId("major_18"), byId("pentacles_05", true)]);
  assert.equal(bad.verdict.title, "존버하세요");
  assert.ok(good.luck > bad.luck && bad.luck >= 5 && good.luck <= 99);
});

test("가챠 운세: 무작위 3장이어도 항상 판정·수치가 나온다", () => {
  for (let i = 0; i < 200; i++) {
    const g = T.gachaFortune(T.drawCards(TD.cards, 3));
    assert.ok(g.verdict && g.luck >= 5 && g.luck <= 99 && g.luckyHour >= 0 && g.luckyHour < 24);
  }
});

test("타로: 메이저 번호는 로마 숫자", () => {
  assert.deepEqual([0, 4, 9, 14, 19, 21].map(T.toRoman), ["0", "IV", "IX", "XIV", "XIX", "XXI"]);
});

test("버튜버: -200세부터 지구 나이(45억 살)까지 — 달력 밖이면 같은 간지 연도로", () => {
  const debut = { year: 2024, month: 6, day: 1, hour: 21, minute: 0 };
  for (const age of [-200, -1, 0, 17, 199, 200, 1000, 4500000000, 4540000000]) {
    const b = V.resolveBirth({ mode: "character", month: 1, day: 1, loreAge: age, debut });
    assert.ok(b.year >= 1901 && b.year <= 2099, `${age}세 → ${b.year}`);
    const real = 2024 - age;
    assert.equal(((real - b.year) % 60 + 60) % 60, 0, `${age}세: 실제 ${real}년과 간지가 같아야 함`);
  }
  // 범위 안이면 그대로: 17세(1월생, 6월 데뷔) → 2007
  assert.equal(V.resolveBirth({ mode: "character", month: 1, day: 1, loreAge: 17, debut }).year, 2007);
  // 데이터 예시: 2024년 기준 1000살 → 1984(갑자년)
  assert.equal(V.resolveBirth({ mode: "character", month: 10, day: 31, loreAge: 1000, debut }).year, 1984);
  const r = V.analyzeCharacter({ mode: "character", month: 4, day: 22, loreAge: 4540000000, debut, daewoonGender: "여" }, D, { today });
  assert.ok(r.birth.flags.some((f) => f.includes("달력 밖")));
});

test("타로 운세: 오늘의 운세 4영역 별점·행운 숫자 1~9", () => {
  for (let i = 0; i < 100; i++) {
    const d = T.dailyFortune(T.drawCards(TD.cards, 4));
    assert.deepEqual(d.areas.map((a) => a.label), ["총운", "연애운", "금전운", "일·학업운"]);
    assert.ok(d.areas.every((a) => a.stars >= 1 && a.stars <= 5));
    assert.ok(d.luckyNumber >= 1 && d.luckyNumber <= 9 && d.luckyColor);
    assert.notEqual(d.best.area, "total", "가장 좋은 운은 총운 말고 세부 영역에서");
  }
});

test("타로 운세: 주제와 맞는 수트는 점수를 1.5배로 본다", () => {
  const cup = TD.cards.find((c) => c.id === "cups_02");
  assert.equal(T.fortuneCardScore({ card: cup, reversed: false }, "cups"), 1.5);
  assert.equal(T.fortuneCardScore({ card: cup, reversed: true }, "pentacles"), -1);
  const allGood = T.threeCardFortune([cup, cup, cup].map((card) => ({ card, reversed: false })), "love");
  assert.equal(allGood.stars, 5);
  assert.equal(allGood.word, "아주 좋아요");
  const allBad = T.threeCardFortune([cup, cup, cup].map((card) => ({ card, reversed: true })), "love");
  assert.equal(allBad.stars, 1);
  assert.equal(allBad.headline, T.TOPICS.love.care);
  assert.ok(allBad.advice.startsWith("고칠 것"));
});

test("타로 운세: 자리 풀이는 뽑힌 카드에서 나온다(같은 자리라도 카드가 다르면 문장이 다름)", () => {
  const card = (id) => TD.cards.find((c) => c.id === id);
  const cupUp = T.areaReading({ card: card("cups_02"), reversed: false }, "love");
  const swordUp = T.areaReading({ card: card("swords_02"), reversed: false }, "love");
  const cupDown = T.areaReading({ card: card("cups_02"), reversed: true }, "love");
  assert.notEqual(cupUp, swordUp);
  assert.notEqual(cupUp, cupDown);
  const major = T.areaReading({ card: card("major_19"), reversed: false }, "money");
  assert.ok(major.includes(card("major_19").upright.meaning), "메이저는 카드 본래 뜻을 담는다");
  for (const area of ["total", "love", "money", "work", "health", "people"]) {
    for (const c of TD.cards) for (const reversed of [false, true]) assert.ok(T.areaReading({ card: c, reversed }, area));
  }
  const d = T.dailyFortune(T.drawCards(TD.cards, 4));
  d.areas.forEach((a) => assert.equal(a.text, T.areaReading(a.pick, a.area)));
});

test("쓰리 카드 운세: 주제 없이(전체운)도 되고, 흐름 문장은 과거→현재→미래 키워드", () => {
  const card = (id) => TD.cards.find((c) => c.id === id);
  const picks = [["wands_02", true], ["cups_03", false], ["major_19", false]].map(([id, reversed]) => ({ card: card(id), reversed }));
  const f = T.threeCardFortune(picks);
  assert.equal(f.topic.label, "전체운");
  assert.ok(f.flow.startsWith(`${card("wands_02").reversed.keywords[0]} → ${card("cups_03").upright.keywords[0]} → ${card("major_19").upright.keywords[0]}`));
  assert.ok(f.flow.includes("나아지는"), "미래가 현재보다 좋으면 나아지는 흐름");
});

test("오늘의 운세: 한 줄 요약과 오늘의 한마디가 나온다", () => {
  for (let i = 0; i < 50; i++) {
    const d = T.dailyFortune(T.drawCards(TD.cards, 4));
    assert.ok(d.summary.startsWith("오늘은"));
    assert.ok(d.word.length > 2);
    d.areas.forEach((a) => assert.equal(a.word, T.STAR_WORD[a.stars]));
  }
});

test("메이저 22장 덱으로도 모든 스프레드가 된다(켈틱 크로스 10장 포함)", () => {
  const majors = TD.cards.filter((c) => c.arcana === "major");
  assert.equal(majors.length, 22);
  const picks = T.drawCards(majors, 10);
  assert.ok(picks.every((p) => p.card.arcana === "major"));
  assert.ok(T.dailyFortune(picks.slice(0, 4)).summary);
  assert.ok(T.threeCardFortune(picks.slice(0, 3), "money").flow);
  assert.ok(T.gachaFortune(picks.slice(0, 3)).verdict);
});

test("버튜버: 시청자 궁합은 전체 시청자(60일주) 기준", () => {
  const r = V.analyzeCharacter({ mode: "debut", debut: { year: 2024, month: 6, day: 1, hour: 21, minute: 0 }, daewoonGender: "여" }, D, { today });
  const au = r.audience;
  assert.equal(au.byStem.length, 10);
  assert.ok(au.overall >= 0 && au.overall <= 100);
  assert.ok(au.best[0].score >= au.worst[0].score);
  // 천간합 일간이 찰떡 1순위
  const cs = r.idx.day % 10;
  assert.equal(au.best[0].stem, (cs + 5) % 10);
  // 띠: 같은 띠는 합·충 어디에도 없다, 정반대(충) 띠는 부딪히는 쪽
  const yb = r.idx.year % 12;
  assert.ok(!au.zodiac.good.includes(yb) && !au.zodiac.bad.includes(yb));
  assert.ok(au.zodiac.bad.includes((yb + 6) % 12));
});
