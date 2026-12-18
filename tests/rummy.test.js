// 타일 러미: 세트 판정, 턴 검사, 바닥 재배치, 컴퓨터 4인 대전 테스트.
const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../docs/js/rummy-core.js");

function rng(seed) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// id: (벌)*52 + 색*13 + (숫자-1), 조커 104·105
const id = (c, n, copy = 0) => copy * 52 + c * 13 + (n - 1);
const J = 104, J2 = 105;

test("타일은 106장", () => {
  assert.equal(R.TILES.length, 106);
  assert.equal(R.TILES.filter((t) => t.j).length, 2);
});

test("세트 판정: 그룹·런·조커", () => {
  assert.equal(R.setInfo([id(0, 7), id(1, 7), id(2, 7)]).kind, "group");
  assert.equal(R.setInfo([id(0, 7), id(1, 7), id(2, 7), id(3, 7)]).value, 28);
  assert.ok(!R.setInfo([id(0, 7), id(0, 7, 1), id(2, 7)]).ok, "같은 색 두 장 그룹은 안 됨");
  assert.ok(!R.setInfo([id(0, 7), id(1, 7), id(2, 7), id(3, 7), J]).ok, "그룹은 4장까지");
  assert.equal(R.setInfo([id(1, 3), id(1, 4), id(1, 5)]).kind, "run");
  assert.ok(!R.setInfo([id(1, 3), id(1, 4), id(2, 5)]).ok);
  assert.ok(!R.setInfo([id(1, 12), id(1, 13), id(1, 1)]).ok, "13 다음 1로 이어지지 않음");
  const r = R.setInfo([id(1, 5), J, id(1, 7)]);
  assert.ok(r.ok); assert.deepEqual(r.order, [id(1, 5), J, id(1, 7)]); assert.equal(r.value, 18);
  assert.equal(R.setInfo([id(2, 12), id(2, 13), J]).value, 36, "조커는 11 자리");
  assert.ok(!R.setInfo([id(0, 1), id(1, 1)]).ok, "2장은 세트가 아님");
});

function stateWith(racks, table = [], melded = [false, false, false, false]) {
  return { pool: [], racks, table, melded, turn: 0, passes: 0, over: null, meldMin: 30, round: 1 };
}

test("첫 등록: 30점 이상, 바닥 세트 못 건드림", () => {
  const rack = [id(0, 10), id(1, 10), id(2, 10), id(0, 1), id(0, 2)];
  const s = stateWith([rack, [], [], []]);
  assert.ok(R.checkTurn(s, 0, [[id(0, 10), id(1, 10), id(2, 10)]], [id(0, 1), id(0, 2)]).ok);
  const low = stateWith([[id(0, 1), id(0, 2), id(0, 3), id(3, 9)], [], [], []]);
  assert.match(R.checkTurn(low, 0, [[id(0, 1), id(0, 2), id(0, 3)]], [id(3, 9)]).msg, /30점/);
  // 바닥 세트에 붙이기는 첫 등록 전엔 안 됨
  const t = [[id(3, 4), id(3, 5), id(3, 6)]];
  const s2 = stateWith([[id(3, 7), id(0, 11), id(1, 11), id(2, 11)], [], [], []], t);
  assert.ok(!R.checkTurn(s2, 0, [[id(3, 4), id(3, 5), id(3, 6), id(3, 7)], [id(0, 11), id(1, 11), id(2, 11)]], []).ok);
});

test("등록 뒤엔 바닥을 나누고 합칠 수 있지만, 바닥 타일을 패로 가져올 순 없다", () => {
  const table = [[id(0, 3), id(0, 4), id(0, 5), id(0, 6)]];
  const s = stateWith([[id(1, 3), id(2, 3), id(3, 9)], [], [], []], table, [true, false, false, false]);
  // 0색 3을 떼어 그룹 3·3·3, 남은 4-5-6 런
  const ok = R.checkTurn(s, 0, [[id(0, 4), id(0, 5), id(0, 6)], [id(0, 3), id(1, 3), id(2, 3)]], [id(3, 9)]);
  assert.ok(ok.ok, ok.msg);
  assert.ok(!R.checkTurn(s, 0, [[id(0, 4), id(0, 5), id(0, 6)]], [id(1, 3), id(2, 3), id(3, 9), id(0, 3)]).ok);
  assert.ok(!R.checkTurn(s, 0, [[id(0, 4), id(0, 5)], [id(0, 3), id(0, 6), id(1, 3), id(2, 3)]], [id(3, 9)]).ok, "틀린 세트");
});

test("바닥 재배치(partition)", () => {
  const ids = [id(0, 3), id(0, 4), id(0, 5), id(0, 6), id(1, 3), id(2, 3)];
  const p = R.partition(ids);
  assert.ok(p && p.every((s) => R.setInfo(s).ok));
  assert.equal(p.flat().length, ids.length);
  assert.equal(R.partition([id(0, 1), id(1, 5)]), null);
  const withJ = R.partition([id(2, 9), id(2, 10), J, id(3, 1), id(3, 2), id(3, 3)]);
  assert.ok(withJ && withJ.every((s) => R.setInfo(s).ok));
});

test("패만으로 세트 찾기: 첫 등록 점수", () => {
  const rack = [id(0, 10), id(1, 10), id(2, 10), id(3, 1), id(3, 2), id(3, 3), id(1, 5)];
  const r = R.bestRackSets(rack, "points");
  assert.equal(r.value, 36);
  assert.ok(r.sets.every((s) => R.setInfo(s).ok));
});

test("컴퓨터 4명이 끝까지 둬도 규칙 위반·타일 손실이 없다", () => {
  const lv = ["easy", "normal", "hard", "hard"];
  for (let gNo = 0; gNo < 12; gNo++) {
    let s = R.newGame(rng(gNo + 100));
    let n = 0;
    while (!s.over && n < 2000) {
      const p = s.turn, a = R.aiPlay(s, p, lv[p]);
      if (a.played.length) {
        const c = R.checkTurn(s, p, a.table, a.rack);
        assert.ok(c.ok, `${lv[p]}: ${c.msg}`);
        s = R.commit(s, p, a.table, a.rack);
      } else s = R.drawPass(s, p);
      n++;
    }
    assert.ok(s.over, "게임이 끝나야 함");
    const all = [...s.pool, ...s.racks.flat(), ...s.table.flat()];
    assert.equal(new Set(all).size, 106);
    assert.ok(s.table.every((t) => R.setInfo(t).ok));
  }
});
