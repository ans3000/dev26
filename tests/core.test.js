// node --test tests/  — 화면 없이 순수 로직만 검사한다.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const DOCS = path.join(__dirname, "..", "docs");
global.window = global;
require(path.join(DOCS, "data/operators.js"));
require(path.join(DOCS, "data/saju.js"));
const Common = require(path.join(DOCS, "js/common.js"));
global.Common = Common;
const Ark = require(path.join(DOCS, "js/ark-core.js"));
const Gacha = require(path.join(DOCS, "js/gacha-core.js"));
const Saju = require(path.join(DOCS, "js/saju-core.js"));
const Parse = require(path.join(DOCS, "js/draw-parse.js"));
const OPS = global.ARK_OPERATORS;

/** 재현 가능한 난수(테스트용). */
function seeded(seed) {
  let s = seed >>> 0;
  const next = () => { s = (s * 1664525 + 1013904223) >>> 0; return s; };
  return { int: (max) => next() % max, float: () => next() / 0x100000000 };
}

// ---------- 공통 ----------
test("randomInt는 범위 안의 값만 낸다", () => {
  for (let i = 0; i < 2000; i++) {
    const v = Common.randomInt(7);
    assert.ok(v >= 0 && v < 7 && Number.isInteger(v));
  }
});

// ---------- 명방 뽑기 ----------
test("필터: 같은 항목은 OR, 다른 항목은 AND", () => {
  const filter = { ...Ark.emptyFilter(), rarity: [6], position: ["가드", "메딕"] };
  const result = Ark.applyFilter(OPS, filter);
  assert.ok(result.length > 0);
  assert.ok(result.every((op) => op.rarity === 6 && ["가드", "메딕"].includes(op.position)));
  assert.ok(result.every((op) => op.server === "global"), "기본은 중국 선행 제외");
});

test("미션 후보가 수백 가지 이상 만들어진다", () => {
  const pool = Ark.buildMissionPool(OPS.filter((o) => o.server === "global"));
  assert.ok(pool.length >= 300, `미션 ${pool.length}개`);
  assert.equal(new Set(pool.map((m) => m.key)).size, pool.length, "중복 미션 없음");
});

test("drawTeam은 중복 없이 인원을 채우고 모든 미션을 지킨다", () => {
  const rng = seeded(1);
  const pool = Ark.applyFilter(OPS, Ark.emptyFilter());
  const must = pool.find((o) => o.rarity === 6);
  const missions = [
    { kind: "must", id: must.id },
    { kind: "min", field: "position", value: "메딕", count: 3 },
    { kind: "max", field: "rarity", value: 6, count: 2 },
    { kind: "ban", field: "position", value: "스나이퍼" },
  ];
  for (let i = 0; i < 30; i++) {
    const { ok, team } = Ark.drawTeam(pool, OPS, 12, missions, rng.int);
    assert.ok(ok);
    assert.equal(team.length, 12);
    assert.equal(new Set(team.map((o) => o.id)).size, 12);
    for (const m of missions) assert.ok(Ark.satisfies(team, m, true), Ark.describe(m, must.ko));
  }
});

test("불가능한 미션 조합이면 ok=false", () => {
  const pool = Ark.applyFilter(OPS, Ark.emptyFilter());
  const missions = [{ kind: "uniqueClass" }];
  assert.equal(Ark.drawTeam(pool, OPS, 9, missions, seeded(2).int, 20).ok, false, "클래스는 8개뿐");
});

test("미션을 필터에 적용: 금지·만·특정 인물 제외", () => {
  const values = Ark.fieldValues(OPS);
  const op = OPS[0];
  const next = Ark.applyMissionsToFilter(Ark.emptyFilter(), [
    { kind: "ban", field: "position", value: "가드" },
    { kind: "only", field: "rarity", value: 5, upTo: true },
    { kind: "mustNot", id: op.id },
  ], values);
  const result = Ark.applyFilter(OPS, next);
  assert.ok(result.length > 0);
  assert.ok(result.every((o) => o.position !== "가드" && o.rarity <= 5 && o.id !== op.id));
});

test("randomMissions는 실제로 뽑을 수 있는 조합만 준다", () => {
  const rng = seeded(3);
  const pool = Ark.applyFilter(OPS, Ark.emptyFilter());
  const missionPool = Ark.buildMissionPool(pool);
  for (let i = 0; i < 10; i++) {
    const picked = Ark.randomMissions(missionPool, 4, pool, OPS, 12, rng.int);
    assert.equal(picked.length, 4);
    assert.ok(Ark.drawTeam(pool, OPS, 12, picked, rng.int).ok);
  }
});

test("통합전략: 모집권 클래스 여러 개 중에서만 뽑는다", () => {
  const rng = seeded(41);
  const pool = Ark.applyFilter(OPS, Ark.emptyFilter());
  for (let i = 0; i < 50; i++) {
    const op = Ark.pickRecruit(pool, ["메딕", "서포터"], [], [], rng.int);
    assert.ok(["메딕", "서포터"].includes(op.position));
  }
  assert.ok(Ark.pickRecruit(pool, [], [], [], rng.int), "비면 아무 클래스");
});

test("통합전략: 모집권 클래스만, 이미 모집한 사람은 다시 안 나온다", () => {
  const rng = seeded(4);
  const pool = Ark.applyFilter(OPS, Ark.emptyFilter());
  const roster = [];
  const vanguards = pool.filter((o) => o.position === "뱅가드").length;
  for (let i = 0; i < vanguards; i++) roster.push(Ark.pickRecruit(pool, "뱅가드", roster, [], rng.int));
  assert.ok(roster.every((o) => o.position === "뱅가드"));
  assert.equal(new Set(roster.map((o) => o.id)).size, vanguards);
  assert.equal(Ark.pickRecruit(pool, "뱅가드", roster, [], rng.int), null);
});

// ---------- 헤드헌팅 ----------
test("천장: 50회까지 2%, 51회째 4%, 99회째 100%", () => {
  assert.equal(Gacha.rarityRates(0)[6], 0.02);
  assert.equal(Gacha.rarityRates(49)[6], 0.02);
  assert.ok(Math.abs(Gacha.rarityRates(50)[6] - 0.04) < 1e-12);
  assert.equal(Gacha.rarityRates(98)[6], 1);
  const r = Gacha.rarityRates(70);
  assert.ok(Math.abs(r[3] + r[4] + r[5] + r[6] - 1) < 1e-12, "합은 1");
});

function standardBanner(pool) {
  return { type: "standard", rateUp6: pool[6].slice(0, 2).map((o) => o.id), rateUp5: pool[5].slice(0, 3).map((o) => o.id) };
}

test("시뮬레이션 통계: 6★ 평균 약 2.9%, 6★ 사이 간격 최대 99회", () => {
  const pool = Gacha.groupByRarity(Gacha.standardPool(OPS));
  const banner = standardBanner(pool);
  const counter = Gacha.newCounter();
  const rng = seeded(5).float;
  let gap = 0, maxGap = 0;
  const N = 300000;
  for (let i = 0; i < N; i++) {
    const r = Gacha.pullOnce(banner, pool, counter, rng);
    gap = r.rarity === 6 ? 0 : gap + 1;
    maxGap = Math.max(maxGap, gap);
  }
  const six = counter.counts[6] / N;
  assert.ok(six > 0.0275 && six < 0.0305, `6★ ${six}`); // 천장 포함 이론값 약 2.89%
  assert.ok(maxGap <= 98, `최대 간격 ${maxGap}`);
  const five = counter.counts[5] / N;
  assert.ok(five > 0.075 && five < 0.085, `5★ ${five}`);
});

test("첫 10회 안에 5★ 이상 보장", () => {
  const pool = Gacha.groupByRarity(Gacha.standardPool(OPS));
  const banner = standardBanner(pool);
  for (let seed = 0; seed < 300; seed++) {
    const counter = Gacha.newCounter();
    const rng = seeded(seed).float;
    const results = Gacha.pullMany(banner, pool, counter, 10, rng);
    assert.ok(results.some((r) => r.rarity >= 5));
  }
});

test("일반 배너: 150회 동안 픽업 6★가 없으면 다음 6★는 픽업", () => {
  const pool = Gacha.groupByRarity(Gacha.standardPool(OPS));
  const banner = standardBanner(pool);
  const counter = { ...Gacha.newCounter(), bannerPulls: 150, gotFiveUp: true, pity: 98 };
  const result = Gacha.pullOnce(banner, pool, counter, () => 0.999); // 0.999면 원래는 픽업이 아님
  assert.equal(result.rarity, 6);
  assert.ok(banner.rateUp6.includes(result.id));
  assert.ok(result.focus);
});

test("중국 선행 포함을 켜면 글로벌 미출시 오퍼레이터도 풀에 들어간다", () => {
  const off = Gacha.standardPool(OPS);
  const on = Gacha.standardPool(OPS, { includeCn: true });
  assert.ok(off.every((o) => o.server === "global"));
  assert.ok(on.some((o) => o.server === "cn_only"));
  assert.ok(on.length > off.length);
  assert.ok(on.every((o) => !o.limited && !o.collab));
});

test("한정 배너: 6★ 중 픽업 2명이 약 70%, 한정 픽업 약 35%", () => {
  const pool = Gacha.groupByRarity(Gacha.standardPool(OPS));
  const limited = OPS.filter((o) => o.limited === "festival" && o.server === "global");
  const banner = { type: "limited", series: "festival", rateUpLimited: limited[0].id, rateUp6: pool[6][0].id, rateUp5: [pool[5][0].id], previousLimited: limited.slice(1).map((o) => o.id) };
  const counter = Gacha.newCounter();
  const rng = seeded(9).float;
  let six = 0, lim = 0, up = 0, prev = 0;
  for (let i = 0; i < 400000; i++) {
    const r = Gacha.pullOnce(banner, pool, counter, rng);
    if (r.rarity !== 6) continue;
    six++;
    if (r.id === banner.rateUpLimited) lim++;
    if (r.rateUp) up++;
    if (banner.previousLimited.includes(r.id)) prev++;
  }
  assert.ok(Math.abs(up / six - 0.7) < 0.02, `픽업 ${up / six}`);
  assert.ok(Math.abs(lim / six - 0.35) < 0.02, `한정 ${lim / six}`);
  assert.ok(prev > 0, "이전 한정도 가끔 나온다");
  assert.ok(Gacha.standardPool(OPS).every((o) => !o.limited && !o.collab));
});

// ---------- 사주 ----------
test("사주: 파이썬 참조 구현과 400개 시각에서 원국·대운·용신이 같다", () => {
  const cases = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/saju_ref.json"), "utf8"));
  for (const c of cases) {
    const p = Saju.calcPillars({ ...c.input, trueSolar: true }, global.SAJU_DATA);
    const got = ["year", "month", "day", "hour"].map((k) => Saju.ganjiName(p.indexes[k]));
    assert.deepEqual(got, c.pillars, JSON.stringify(c.input));
    const dw = Saju.daewoon(p, c.input.gender, global.SAJU_DATA);
    assert.deepEqual(dw.list.slice(0, 3).map((x) => x.name), c.dw);
    const ys = Saju.yongsin(p.indexes);
    assert.equal(ys.strength.level, c.level);
    assert.equal(ys.gyeokguk.normal, c.gk);
    assert.equal(ys.element, c.yong);
  }
});

test("음력 변환: 설날·추석·윤달", () => {
  const months = global.SAJU_DATA.lunarMonths;
  assert.deepEqual(Saju.lunarToSolar(2024, 1, 1, false, months), { year: 2024, month: 2, day: 10 });
  assert.deepEqual(Saju.lunarToSolar(2025, 8, 15, false, months), { year: 2025, month: 10, day: 6 });
  assert.deepEqual(Saju.solarToLunar(2026, 2, 17, months), { year: 2026, month: 1, day: 1, leap: false });
  assert.doesNotThrow(() => Saju.lunarToSolar(2023, 2, 1, true, months), "2023년 윤2월");
  assert.throws(() => Saju.lunarToSolar(2024, 2, 1, true, months), "2024년엔 윤2월 없음");
});

test("서머타임(1988년 여름)은 UTC+10으로 계산한다", () => {
  const t = global.SAJU_DATA.dstTransitions;
  assert.equal(Saju.koreaOffsetHours(Date.UTC(1988, 6, 1, 12), t), 10);
  assert.equal(Saju.koreaOffsetHours(Date.UTC(1958, 0, 1, 12), t), 8.5);
  assert.equal(Saju.koreaOffsetHours(Date.UTC(2000, 0, 1, 12), t), 9);
});

test("일주 해석 표의 순서는 60갑자 순서와 같다", () => {
  global.SAJU_DATA.ilju.forEach((row, i) => assert.equal(row.name, Saju.ganjiName(i)));
});

// ---------- 추첨 명단 ----------
test("글 나누기: 줄바꿈·쉼표·슬래시, 이름*3", () => {
  const entries = Parse.parseText("가, 나/다\n라*3\t마;Max3");
  assert.deepEqual(entries.map((e) => e.name), ["가", "나", "다", "라", "마", "Max3"]);
  assert.equal(entries[3].weight, 3);
});

test("CSV: 이름 열과 응모 수 열을 찾고 전화번호 열은 무시", () => {
  const rows = Parse.parseCsv('번호,name,phone,tickets\n1,"Kim, A",010-1111-2222,2\n2,Lee,010-3333-4444,1\n');
  const { entries, info } = Parse.parseTable(rows);
  assert.deepEqual(entries, [{ name: "Kim, A", weight: 2 }, { name: "Lee", weight: 1 }]);
  assert.match(info, /tickets/);
});

test("CSV: 머리글이 없으면 글자 열을 이름으로, 옆 숫자 열을 추첨공으로", () => {
  const { entries } = Parse.parseTable(Parse.parseCsv("철수,3\n영희,1\n민수,2"));
  assert.deepEqual(entries.map((e) => e.weight), [3, 1, 2]);
});

test("이름 옆이 전화번호면 추첨공으로 쓰지 않는다", () => {
  const { entries } = Parse.parseTable([["이름", "전화"], ["가", "01012345678"], ["나", "01099998888"]]);
  assert.ok(entries.every((e) => e.weight === 1));
});

test("XLSX: 공유 문자열·머리글·응모 횟수", async () => {
  const buffer = fs.readFileSync(path.join(__dirname, "fixtures/entries.xlsx"));
  const rows = await Parse.parseXlsx(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength));
  const { entries, info } = Parse.parseTable(rows);
  assert.deepEqual(entries, [{ name: "김철수", weight: 3 }, { name: "이영희", weight: 1 }, { name: "박<민수>", weight: 5 }]);
  assert.match(info, /응모 횟수/);
});

test("XLSX: 머리글 없는 시트", async () => {
  const buffer = fs.readFileSync(path.join(__dirname, "fixtures/noheader.xlsx"));
  const { entries } = await Parse.parseFile("x.xlsx", buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength));
  assert.deepEqual(entries, [{ name: "홍길동", weight: 2 }, { name: "아무개", weight: 1 }, { name: "tester", weight: 4 }]);
});

test("EUC-KR CSV도 읽는다", () => {
  const bytes = new Uint8Array([0xc0, 0xcc, 0xb8, 0xa7, 0x0a, 0xc8, 0xab]); // "이름\n홍"
  assert.equal(Parse.decodeText(bytes.buffer), "이름\n홍");
});

// ---------- 궁합 · 연도별 운세 ----------
const G = () => global.SAJU_DATA.gunghap;
const pillarsOf = (y, m, d, h = null) => Saju.calcPillars({ year: y, month: m, day: d, hour: h, minute: 0, longitude: 126.98, trueSolar: true }, global.SAJU_DATA).indexes;

test("궁합: 순서를 바꿔도 점수가 같고 0~100 안이다", () => {
  const rng = seeded(77);
  for (let i = 0; i < 100; i++) {
    const a = pillarsOf(1950 + rng.int(60), 1 + rng.int(12), 1 + rng.int(28), rng.int(24));
    const b = pillarsOf(1950 + rng.int(60), 1 + rng.int(12), 1 + rng.int(28), rng.int(2) ? null : rng.int(24));
    const ab = Saju.compatibility(a, b, G()), ba = Saju.compatibility(b, a, G());
    assert.equal(ab.score, ba.score);
    assert.ok(ab.score >= 0 && ab.score <= 100);
    assert.ok(G().scoring.grades.some((g) => g.name === ab.grade));
  }
});

test("궁합: 일간 판정 순서(합 → 충 → 상생 → 같은 오행 → 상극)", () => {
  assert.equal(Saju.dayStemRelation(0, 5), "combine"); // 갑기합
  assert.equal(Saju.dayStemRelation(0, 6), "clash"); // 갑경충
  assert.equal(Saju.dayStemRelation(0, 2), "generate"); // 목생화
  assert.equal(Saju.dayStemRelation(0, 1), "same");
  assert.equal(Saju.dayStemRelation(0, 4), "control"); // 목극토
});

test("궁합: 지지 관계 — 자형은 same·punishment 둘 다, 자미는 원진·해", () => {
  const rel = G().branchRelations;
  assert.deepEqual(Saju.branchKeys(6, 6, rel), ["same", "punishment"]); // 오오 자형
  assert.deepEqual(Saju.branchKeys(0, 3, rel), ["punishment"]); // 자묘 무례지형
  assert.deepEqual(Saju.branchKeys(0, 7, rel), ["resentment", "harm"]);
  assert.deepEqual(Saju.branchKeys(0, 6, rel), ["clash"]);
  assert.deepEqual(Saju.branchKeys(0, 1, rel), ["sixCombine"]);
});

test("궁합: 지지 점수는 좋은 것 최대 1개 + 나쁜 것 최대 1개 × 자리 가중치", () => {
  // 일지만 다르고 나머지는 같은 두 원국을 만들어 일지 부분만 확인한다
  const base = pillarsOf(1990, 3, 10, 12);
  const r = Saju.compatibility(base, base, G());
  const day = r.parts.find((p) => p.part === "일지");
  const b = G().scoring.branch;
  const selfPunish = G().branchRelations.punishment.self.map(Saju.branchByName).includes(base.day % 12);
  assert.equal(day.score, (b.scores.same + (selfPunish ? b.scores.punishment : 0)) * b.pillarWeights.day);
});

test("연도별 운세: 내년·내후년 간지와 삼재", () => {
  const me = pillarsOf(1995, 5, 15, 9); // 해(돼지)띠 → 사·오·미년 삼재
  const ys = Saju.yongsin(me);
  const f26 = Saju.yearFortune(me, 2026, ys.element, null);
  const f27 = Saju.yearFortune(me, 2027, ys.element, null);
  const f28 = Saju.yearFortune(me, 2028, ys.element, null);
  assert.deepEqual([f26.name, f27.name, f28.name], ["병오", "정미", "무신"]);
  assert.deepEqual([f26.samjae, f27.samjae, f28.samjae], ["눌삼재", "날삼재", null]);
  for (const f of [f26, f27, f28]) assert.ok(f.stars >= 1 && f.stars <= 5);
});

// ---------- 팀 나누기 ----------
const Team = require(path.join(DOCS, "js/team-core.js"));

test("명단 읽기: '이름#2'는 티어, '*3'과 같이 써도 된다", () => {
  const e = Parse.parseText("가#1, 나*2#3, 다#5*4, 라");
  assert.deepEqual(e, [{ name: "가", weight: 1, tier: 1 }, { name: "나", weight: 2, tier: 3 }, { name: "다", weight: 4, tier: 5 }, { name: "라", weight: 1 }]);
  const t = Parse.parseTable([["이름", "티어", "응모"], ["A", "2", "3"], ["B", "5티어", "1"]]);
  assert.deepEqual(t.entries, [{ name: "A", weight: 3, tier: 2 }, { name: "B", weight: 1, tier: 5 }]);
  assert.match(t.info, /티어/);
  assert.deepEqual(Parse.mergeEntries([{ name: "A", weight: 1, tier: 2 }, { name: "A", weight: 2 }]), [{ name: "A", weight: 3, tier: 2 }]);
});

test("팀 나누기: 인원 차이는 최대 1명, 같은 티어는 팀마다 고르게", () => {
  const rng = seeded(31);
  for (const teamCount of [2, 3, 4, 7, 10]) {
    const players = [];
    for (let t = 1; t <= 5; t++) for (let i = 0; i < 2 * teamCount + (t % 3); i++) players.push({ name: `${t}-${i}`, tier: t });
    const teams = Team.splitTeams(players, teamCount, { rng: rng.int });
    assert.equal(teams.length, teamCount);
    const sizes = teams.map((x) => x.members.length);
    assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, `${teamCount}팀 인원 ${sizes}`);
    for (let t = 1; t <= 5; t++) {
      const per = teams.map((x) => Team.tierCounts(x)[t]);
      assert.ok(Math.max(...per) - Math.min(...per) <= 1, `${teamCount}팀 ${t}티어 ${per}`);
    }
    assert.equal(teams.flatMap((x) => x.members).length, players.length, "빠진 사람 없음");
  }
});

test("팀 나누기: 티어가 한쪽에 몰려도 인원은 최대 1명 차이(남는 사람은 1명씩 나눔)", () => {
  const rng = seeded(33);
  for (let n = 4; n <= 23; n++) {
    for (const teamCount of [2, 3, 4, 5]) {
      if (n < teamCount) continue;
      // 1티어가 잔뜩, 나머지 소수 — 티어 우선 규칙만으로는 인원이 벌어질 수 있는 분포
      const players = Array.from({ length: n }, (_, i) => ({ name: `p${i}`, tier: i % 7 === 0 ? 5 : i % 3 === 0 ? null : 1 }));
      for (const balanced of [true, false]) {
        const sizes = Team.splitTeams(players, teamCount, { balanced, rng: rng.int }).map((t) => t.members.length);
        assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, `${n}명 ${teamCount}팀 ${sizes}`);
      }
    }
  }
});

test("팀 나누기: 혼자인 팀이 생기면 팀 수를 줄인다", () => {
  assert.equal(Team.fitTeamCount(5, 4), 2);  // 2·1·1·1 대신 3·2
  assert.equal(Team.fitTeamCount(7, 4), 3);  // 2·2·2·1 대신 3·2·2
  assert.equal(Team.fitTeamCount(8, 4), 4);
  assert.equal(Team.fitTeamCount(20, 6), 6);
  assert.equal(Team.fitTeamCount(3, 3), 2);  // 3명은 2팀(2·1)이 최선
});

test("팀 나누기: 균형 모드가 무작위보다 전력 차이가 작다(평균)", () => {
  const rng = seeded(32);
  const players = Array.from({ length: 20 }, (_, i) => ({ name: `p${i}`, tier: (i % 5) + 1 }));
  let balanced = 0, random = 0;
  for (let i = 0; i < 200; i++) {
    balanced += Team.powerGap(Team.splitTeams(players, 4, { rng: rng.int }));
    random += Team.powerGap(Team.splitTeams(players, 4, { balanced: false, rng: rng.int }));
  }
  assert.ok(balanced < random, `균형 ${balanced / 200} / 무작위 ${random / 200}`);
  assert.ok(balanced / 200 <= 2);
});

test("팀 나누기: 티어 미지정도 섞이고, 팀 수·인원 검사", () => {
  const teams = Team.splitTeams([{ name: "a" }, { name: "b", tier: 1 }, { name: "c" }], 2);
  assert.equal(teams.flatMap((t) => t.members).length, 3);
  assert.throws(() => Team.splitTeams([{ name: "a" }], 2));
  assert.throws(() => Team.splitTeams([{ name: "a" }, { name: "b" }], 11));
});
