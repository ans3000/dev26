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

test("새 맵 8개를 포함해 11개 맵이 있다", () => {
  assert.equal(Object.keys(global.PinballMaps.MAPS).length, 11);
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
    assert.ok(p.time < 240, `${Math.round(p.time)}초`);
    assert.equal(p.arrivals.length, 15, "전원 도착");
    assert.equal(p.winnerName, p.arrivals[14], "꼴찌가 당첨");
    assert.equal(escaped, 0);
  });
}
