// 산통점(주역 64괘·384효)과 가챠점 테스트.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const DOCS = path.join(__dirname, "..", "docs");
global.window = global;
require(path.join(DOCS, "data/santong.js"));
global.Common = require(path.join(DOCS, "js/common.js"));
const S = require(path.join(DOCS, "js/santong-core.js"));
const D = global.SANTONG_DATA;

test("산통점: 64괘, 상괘·하괘 조합 64개가 모두 다른 괘", () => {
  assert.equal(D.hexagrams.length, 64);
  assert.equal(new Set(Object.values(D.lookup)).size, 64);
  for (let u = 1; u <= 8; u++) for (let l = 1; l <= 8; l++) {
    const h = S.hexagram(D, D.lookup[`${u}-${l}`]);
    assert.deepEqual(h.lines, [...D.trigrams[l - 1].lines, ...D.trigrams[u - 1].lines], `${u}-${l}`);
  }
});

test("산통점: 384효 모두 변괘가 그 효 하나만 다르다", () => {
  for (const h of D.hexagrams) for (const line of h.changingLines) {
    const c = S.hexagram(D, line.changedHexagram);
    const diff = h.lines.map((v, i) => (v !== c.lines[i] ? i + 1 : 0)).filter(Boolean);
    assert.deepEqual(diff, [line.position], `${h.number}-${line.position}`);
  }
});

test("산통점: 뽑기 → 본괘·동효·변괘·최종 등급(동효 0.6 + 본괘 0.3 + 변괘 0.1)", () => {
  const seq = [0, 0, 4]; // 상괘 1, 하괘 1, 동효 5 → 중천건 구오
  const r = S.draw(D, () => seq.shift());
  assert.equal(r.original.fullName, "중천건");
  assert.equal(r.line.name, "구오");
  assert.equal(r.changed.fullName, "화천대유");
  assert.equal(r.score, 5 * 0.6 + 5 * 0.3 + 5 * 0.1);
  assert.equal(r.overall.grade, "대길");
  for (let i = 0; i < 300; i++) {
    const x = S.draw(D);
    assert.ok(x.draws.upper >= 1 && x.draws.upper <= 8 && x.draws.lower >= 1 && x.draws.lower <= 8);
    assert.ok(x.draws.position >= 1 && x.draws.position <= 6);
    assert.ok(["대길", "길", "평", "흉", "대흉"].includes(x.overall.grade));
  }
});

test("가챠점: 384가지 모두 판정이 나오고, 좋은 괘일수록 기운이 높다", () => {
  let best = null, worst = null;
  for (let u = 1; u <= 8; u++) for (let l = 1; l <= 8; l++) for (let p = 1; p <= 6; p++) {
    const g = S.gachaFortune(S.reading(D, u, l, p));
    assert.ok(g.verdict && g.verdict.title);
    assert.ok(g.luck >= 5 && g.luck <= 99);
    assert.ok([1, 3, 5, 10].includes(g.luckyPulls));
    assert.ok(g.luckyHour >= 0 && g.luckyHour < 24);
    if (!best || g.score > best.score) best = g;
    if (!worst || g.score < worst.score) worst = g;
  }
  assert.equal(best.verdict.title, S.VERDICTS[0].title);
  assert.ok(best.luck > worst.luck);
  // 화천대유(14) 쪽으로 가는 대길 동효는 '10연차 GO'
  assert.equal(S.gachaFortune(S.reading(D, 1, 1, 5)).verdict.title, S.VERDICTS[0].title);
});
