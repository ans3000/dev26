// 오미쿠지 데이터·뽑기 로직 테스트.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const DOCS = path.join(__dirname, "..", "docs");
global.window = global;
require(path.join(DOCS, "data/omikuji.js"));
global.Common = require(path.join(DOCS, "js/common.js"));
const O = require(path.join(DOCS, "js/omikuji-core.js"));
const D = global.OMIKUJI_DATA;

test("오미쿠지: 7단계 확률 합 100, 7×12 문구가 모두 있다", () => {
  assert.equal(D.levels.length, 7);
  assert.equal(D.levels.reduce((s, l) => s + l.weight, 0), 100);
  assert.deepEqual(D.levels.map((l) => l.rank), [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(D.categories.length, 12);
  for (const l of D.levels) for (const c of D.categories) {
    const m = D.messages[l.id][c.id];
    assert.ok(m && m.ja && m.ko, `${l.id}/${c.id}`);
  }
});

test("오미쿠지: 뽑으면 번호 1~100, 12항목 문구가 그 단계의 것, 행운 3종", () => {
  for (let i = 0; i < 200; i++) {
    const r = O.draw(D);
    assert.ok(r.number >= 1 && r.number <= 100);
    assert.equal(r.categories.length, 12);
    for (const c of r.categories) assert.equal(c.message, D.messages[r.level.id][c.id]);
    assert.ok(D.lucky.colors.includes(r.lucky.color) && D.lucky.directions.includes(r.lucky.direction) && D.lucky.items.includes(r.lucky.item));
    assert.equal(r.bad, r.level.id === "kyo" || r.level.id === "daikyo");
  }
});

test("오미쿠지: 단계는 weight 비율대로 (난수 경계값으로 확인)", () => {
  // float 값 x(0~1)가 누적 확률 어디에 떨어지는지로 단계가 정해진다
  const at = (x) => O.draw(D, { float: () => x, int: () => 0 }).level.id;
  assert.equal(at(0), "daikichi");
  assert.equal(at(0.159), "daikichi");
  assert.equal(at(0.16), "chukichi");
  assert.equal(at(0.36), "shokichi");
  assert.equal(at(0.51), "kichi");
  assert.equal(at(0.76), "suekichi");
  assert.equal(at(0.88), "kyo");
  assert.equal(at(0.97), "daikyo");
  assert.equal(at(0.9999), "daikyo");
});

test("오미쿠지: 번호 한자 표기", () => {
  assert.equal(O.kanjiNumber(1), "一");
  assert.equal(O.kanjiNumber(10), "十");
  assert.equal(O.kanjiNumber(23), "二十三");
  assert.equal(O.kanjiNumber(99), "九十九");
  assert.equal(O.kanjiNumber(100), "百");
});
