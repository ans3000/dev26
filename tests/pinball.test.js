// 핀볼: 순위 규칙과 '모든 맵에서 경기가 끝나는지'를 화면 없이 검사한다.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const DOCS = path.join(__dirname, "..", "docs");
global.window = global;
global.requestAnimationFrame = () => 0;
global.cancelAnimationFrame = () => {};
global.Common = require(path.join(DOCS, "js/common.js"));
// 캔버스 대신 아무것도 안 하는 가짜 그리기 도구
const noopCtx = new Proxy({}, { get: () => () => {} });
global.DrawEngines = { makeCanvas: () => ({ ctx: noopCtx, width: 840, height: 560 }), colorFor: () => "#000", fitText: (c, t) => t };
require(path.join(DOCS, "js/draw-pinball-maps.js"));
require(path.join(DOCS, "js/draw-pinball.js"));
const { Pinball, rankWinner } = global.DrawEngines;
const ui = { tick() {}, status() {} };

test("순위 규칙: 앞에서 n번째 / 뒤에서 n번째", () => {
  const arrivals = ["A", "B", "C"];
  assert.equal(rankWinner(arrivals, 5, "front", 1), "A");
  assert.equal(rankWinner(arrivals, 5, "front", 3), "C");
  assert.equal(rankWinner(arrivals, 5, "front", 4), null, "4번째는 아직 안 들어옴");
  assert.equal(rankWinner(arrivals, 5, "back", 3), "C", "5명 중 뒤에서 3번째 = 3위");
  assert.equal(rankWinner(arrivals, 5, "back", 1), null, "꼴찌는 5명 다 들어와야 확정");
  assert.equal(rankWinner(["A", "B", "C", "D", "E"], 5, "back", 1), "E");
  assert.equal(rankWinner(arrivals, 3, "front", 99), "C", "n이 인원보다 크면 마지막 자리로");
});

test("맵은 8개(계단 폭포·십자 폭풍·풍차 지옥 제외)", () => {
  const keys = Object.keys(global.PinballMaps.MAPS);
  assert.equal(keys.length, 8);
  assert.ok(!["stairs", "crosswind", "windmill"].some((k) => keys.includes(k)));
});

test("결과 3위까지: 1등이 정해져도 3명이 들어올 때까지 진행하고 3위까지 돌려준다", async () => {
  const p = new Pinball({}, ui);
  p.mapKey = "classic"; p.rankFrom = "front"; p.rankN = 1; p.resultTop = 3;
  p.setEntries(Array.from({ length: 10 }, (_, i) => ({ name: `n${i}`, weight: 1 })));
  const done = p.start();
  while (p.running) p.step();
  assert.ok(p.arrivals.length >= 3);
  const result = await done;
  assert.equal(result.name, p.arrivals[0]);
  assert.deepEqual(result.order, p.arrivals.slice(0, 3));
});

test("결과 당첨자만: 순위 목록 없이 당첨자만", async () => {
  const p = new Pinball({}, ui);
  p.mapKey = "classic"; p.rankFrom = "front"; p.rankN = 1; p.resultTop = 0;
  p.setEntries(Array.from({ length: 5 }, (_, i) => ({ name: `n${i}`, weight: 1 })));
  const done = p.start();
  while (p.running) p.step();
  assert.equal((await done).order, null);
});

test("결과 전체 순위: 1등이 정해져도 전원 도착 후 전체 순위를 돌려준다", async () => {
  const p = new Pinball({}, ui);
  p.mapKey = "classic"; p.rankFrom = "front"; p.rankN = 1; p.resultTop = 9999;
  p.setEntries(Array.from({ length: 10 }, (_, i) => ({ name: `n${i}`, weight: 1 })));
  const done = p.start();
  while (p.running) p.step();
  assert.equal(p.arrivals.length, 10, "1등 확정 뒤에도 계속 진행");
  const result = await done;
  assert.equal(result.name, p.arrivals[0]);
  assert.deepEqual(result.order, p.arrivals);
});

test("맵은 원래보다 3배쯤 길고, 만들 때마다 사이 장애물이 바뀐다", () => {
  for (const [key, def] of Object.entries(global.PinballMaps.MAPS)) {
    const base = def.buildBase(), a = def.build(), b = def.build();
    assert.ok(a.height > base.height * 2.8, `${key}: ${base.height} → ${a.height}`);
    assert.ok(a.pegs.length + a.spinners.length > (base.pegs.length + base.spinners.length) * 3 - 1, key);
    const sig = (m) => JSON.stringify([m.pegs.map((p) => [Math.round(p.x), Math.round(p.y)]), m.spinners.length, m.sliders.length, m.boosters.length]);
    assert.notEqual(sig(a), sig(b), `${key}: 두 번 만든 맵이 똑같다`);
  }
});

for (const key of Object.keys(global.PinballMaps.MAPS)) {
  test(`맵 '${global.PinballMaps.MAPS[key].label}': 꼴찌까지 제한 시간 안에 들어오고 벽을 뚫지 않는다`, () => {
    const p = new Pinball({}, ui);
    p.mapKey = key; p.rankFrom = "back"; p.rankN = 1;
    p.setEntries(Array.from({ length: 15 }, (_, i) => ({ name: `n${i}`, weight: 1 })));
    p.start();
    let escaped = 0;
    while (p.running) {
      p.step();
      for (const m of p.marbles) if (m.x < 10 || m.x > 690 || m.y < -5) escaped++;
    }
    assert.ok(p.time < 480, `${Math.round(p.time)}초`);
    assert.equal(p.arrivals.length, 15, "전원 도착");
    assert.equal(p.winnerName, p.arrivals[14], "꼴찌가 당첨");
    assert.equal(escaped, 0);
  });
}
