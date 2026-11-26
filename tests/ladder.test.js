// 사다리타기·제비뽑기: 화면 없이 계산만 검사한다.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const DOCS = path.join(__dirname, "..", "docs");
global.window = global;
global.Common = require(path.join(DOCS, "js/common.js"));
const { makeRungs, tracePath, lotsFromEntries } = require(path.join(DOCS, "js/draw-ladder.js"));

test("사다리: 모두 서로 다른 칸에 도착한다(한 칸에 두 명 X)", () => {
  for (let n = 1; n <= 20; n++) {
    for (let k = 0; k < 20; k++) {
      const rungs = makeRungs(n);
      const ends = Array.from({ length: n }, (_, i) => tracePath(rungs, i).end);
      assert.deepEqual([...ends].sort((a, b) => a - b), Array.from({ length: n }, (_, i) => i), `${n}명`);
    }
  }
});

test("사다리: 같은 층에 붙은 가로줄이 없고, 이웃한 줄마다 가로줄이 하나 이상", () => {
  for (let k = 0; k < 50; k++) {
    const rungs = makeRungs(8);
    for (const row of rungs) for (const c of row) assert.ok(!row.includes(c + 1), "붙은 가로줄");
    for (let c = 0; c < 7; c++) assert.ok(rungs.some((row) => row.includes(c)), `${c}-${c + 1} 사이 가로줄 없음`);
  }
});

test("사다리: 가로줄을 따라 건넌다", () => {
  // 층 0: 0-1 연결, 층 1: 1-2 연결 → 0번은 1을 거쳐 2로
  const rungs = [[0], [1]];
  assert.equal(tracePath(rungs, 0).end, 2);
  assert.equal(tracePath(rungs, 1).end, 0);
  assert.equal(tracePath(rungs, 2).end, 1);
  assert.deepEqual(tracePath(rungs, 0).points, [[0, 0], [0, 1], [1, 1], [1, 2], [2, 2], [2, 3]]);
});

test("제비: 리스트 항목 = 제비 내용, 추첨공 수 = 장 수, 최대 장 수에서 자른다", () => {
  const lots = lotsFromEntries([{ name: "당첨", weight: 1 }, { name: "2등", weight: 2 }, { name: "꽝", weight: 7 }]);
  assert.equal(lots.length, 10);
  assert.equal(lots.filter((l) => l === "당첨").length, 1);
  assert.equal(lots.filter((l) => l === "2등").length, 2);
  assert.equal(lots.filter((l) => l === "꽝").length, 7);
  assert.equal(lotsFromEntries([{ name: "A", weight: 500 }]).length, 200);
  assert.deepEqual(lotsFromEntries([]), []);
});
