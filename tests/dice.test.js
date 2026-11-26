// 주사위: 모양(면 수·평평함), 숫자 배치, '이 면이 정면' 회전, 합계를 화면 없이 검사한다.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const D = require(path.join(__dirname, "..", "docs", "js", "dice-core.js"));

const FACE_COUNT = { d4: 4, d6: 6, d8: 8, d10t: 10, d10: 10, d12: 12, d20: 20 };
const EDGE_COUNT = { d4: 3, d6: 4, d8: 3, d10t: 4, d10: 4, d12: 5, d20: 3 };

for (const key of D.TYPE_ORDER) {
  test(`${key}: 면 ${FACE_COUNT[key]}개, 모두 ${EDGE_COUNT[key]}각형이고 평평하며 바깥을 본다`, () => {
    const { verts, faces } = D.solid(key);
    assert.equal(faces.length, FACE_COUNT[key]);
    for (const f of faces) {
      assert.equal(f.idx.length, EDGE_COUNT[key]);
      for (const i of f.idx) assert.ok(Math.abs(D.dot(f.normal, verts[i]) - D.dot(f.normal, f.center)) < 1e-6, "평평");
      assert.ok(D.dot(f.normal, f.center) > 0, "바깥 방향");
      assert.ok(f.inr > 0.05);
    }
  });

  test(`${key}: 숫자가 겹치지 않고, '이 면 정면' 회전이 그 면을 +z로 보낸다`, () => {
    const { faces } = D.solid(key);
    assert.equal(new Set(faces.map((f) => f.label)).size, faces.length);
    for (const f of faces) {
      const R = D.faceUpRotation(f, 0.7, 0);
      const n = D.apply(R, f.normal);
      assert.ok(n[2] > 0.999, `${f.label}`);
      // 정면 면이 가장 앞에 있다(다른 면보다 z가 크다) → 화면에서 결과 면이 보인다
      for (const g of faces) if (g !== f) assert.ok(D.apply(R, g.normal)[2] < n[2]);
    }
  });
}

test("숫자 범위: d10 일의 자리 0~9, 십의 자리 00~90, d20 1~20", () => {
  assert.deepEqual(D.solid("d10").faces.map((f) => f.value).sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(D.solid("d10t").faces.map((f) => f.label).sort(), ["00", "10", "20", "30", "40", "50", "60", "70", "80", "90"]);
  assert.deepEqual(D.solid("d20").faces.map((f) => f.value).sort((a, b) => a - b), Array.from({ length: 20 }, (_, i) => i + 1));
});

test("마주 보는 면의 합이 같다(d6는 7, d20은 21)", () => {
  for (const [key, sum] of [["d6", 7], ["d8", 9], ["d12", 13], ["d20", 21]]) {
    const { faces } = D.solid(key);
    for (const f of faces) {
      const opp = faces.find((g) => D.dot(f.normal, g.normal) < -0.999);
      assert.equal(f.value + opp.value, sum, key);
    }
  }
});

test("합계와 백분위(00+0은 100)", () => {
  assert.deepEqual(D.summarize([{ type: "d6", value: 3 }, { type: "d20", value: 17 }]), { total: 20, percentile: null });
  assert.equal(D.summarize([{ type: "d10t", value: 40 }, { type: "d10", value: 7 }]).percentile, 47);
  assert.equal(D.summarize([{ type: "d10t", value: 0 }, { type: "d10", value: 0 }]).percentile, 100);
});

test("d4: 결과는 꼭짓점(1~4). 그 꼭짓점이 정면(+z)으로 오고, 나머지 꼭짓점은 뒤로", () => {
  const { verts, picks } = D.solid("d4");
  assert.deepEqual(picks.map((p) => p.value), [1, 2, 3, 4]);
  for (const p of picks) {
    const R = D.faceUpRotation(p, 0.4, 0);
    assert.ok(D.apply(R, verts[p.vertex])[2] > 0.999);
    for (const v of verts) if (v !== verts[p.vertex]) assert.ok(D.apply(R, v)[2] < 0);
  }
});

test("d4 외에는 굴림 결과 = 면", () => {
  for (const key of D.TYPE_ORDER.filter((k) => k !== "d4")) assert.equal(D.solid(key).picks, D.solid(key).faces);
});
