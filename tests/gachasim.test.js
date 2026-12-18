// 가챠 시뮬레이터: 종합 확률·천장·픽업 확정 규칙 테스트.
const test = require("node:test");
const assert = require("node:assert/strict");
const G = require("../docs/js/gachasim-core.js");

// 재현 가능한 난수(mulberry32)
function rng(seed) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const B = (g, b) => G.GAMES[g].banners[b];

function sim(g, b, n, seed = 7) {
  const r = rng(seed);
  let s = G.newState(), maxGap = 0, maxMid = 0, midGap = 0;
  for (let i = 0; i < n; i++) {
    const o = G.pullOnce(s, B(g, b), r); s = o.state;
    if (o.result.tier === "top") maxGap = Math.max(maxGap, o.result.pity);
    if (o.result.tier === "low") midGap++; else midGap = 0;
    maxMid = Math.max(maxMid, midGap);
  }
  return { s, maxGap, maxMid };
}
const topRate = (s) => (s.counts.topF + s.counts.topS) / s.total;

test("종합 최고 등급 확률이 공식 값과 맞는다", () => {
  const N = 400000;
  const cases = [["hsr", "char", 0.016], ["hsr", "weapon", 0.0187], ["wuwa", "char", 0.018], ["wuwa", "weapon", 0.018]];
  for (const [g, b, want] of cases) {
    const { s, maxGap } = sim(g, b, N);
    assert.ok(Math.abs(topRate(s) - want) < 0.0008, `${g}/${b} ${topRate(s)}`);
    assert.ok(maxGap <= B(g, b).top.hard, `${g}/${b} 천장 초과 ${maxGap}`);
  }
});

test("4★(엔드필드 5★)은 10회 안에 반드시 나온다", () => {
  for (const [g, b] of [["hsr", "char"], ["hsr", "weapon"], ["wuwa", "char"], ["endfield", "char"]]) {
    assert.ok(sim(g, b, 50000).maxMid <= 9, g + b);
  }
});

test("50/50 배너: 픽업 비율 약 2/3(확정 포함), 픽뚫 다음은 반드시 픽업", () => {
  for (const [g, b, want] of [["hsr", "char", 2 / 3], ["wuwa", "char", 2 / 3], ["hsr", "weapon", 0.8]]) {
    const { s } = sim(g, b, 400000, 3);
    const share = s.counts.topF / (s.counts.topF + s.counts.topS);
    assert.ok(Math.abs(share - want) < 0.02, `${g}/${b} ${share}`);
    for (let i = 1; i < s.history.length; i++) if (!s.history[i - 1].featured) assert.ok(s.history[i].featured);
  }
});

test("4★ 종합 확률: 스타레일 캐릭터 13%·광추 14.8%, 명조 12%", () => {
  for (const [g, b, want] of [["hsr", "char", 0.13], ["hsr", "weapon", 0.148], ["wuwa", "char", 0.12], ["wuwa", "weapon", 0.12]]) {
    const { s } = sim(g, b, 400000, 5);
    const r = (s.counts.midF + s.counts.midS) / s.total;
    assert.ok(Math.abs(r - want) < 0.003, `${g}/${b} ${r}`);
  }
});

test("명조 무기 배너는 5★가 항상 픽업", () => {
  const { s } = sim("wuwa", "weapon", 100000);
  assert.equal(s.counts.topS, 0);
});

test("엔드필드 캐릭터: 80회 천장, 픽뚫 확정 없음, 배너당 120회 픽업 확정", () => {
  const b = B("endfield", "char");
  const { s, maxGap } = sim("endfield", "char", 200000);
  assert.ok(maxGap <= 80);
  const share = s.counts.topF / (s.counts.topF + s.counts.topS);
  assert.ok(share > 0.45 && share < 0.56, String(share)); // 50% (120회 확정은 배너를 안 바꾸면 한 번뿐)
  // 아무것도 안 나오는 난수(늘 0.999)로도 120회째엔 픽업 6★
  let st = G.newState();
  const res = G.pull(st, b, 120, () => 0.999).results;
  const feat = res.findIndex((r) => r.kind === "topF");
  assert.equal(feat, 119);
  assert.ok(res[119].spark);
  // 80회째 천장(픽뚫)도 나온다
  assert.equal(res[79].kind, "topS");
  // 새 배너가 되면 120회 확정이 다시 생기고, 80회 천장 카운트는 이어진다
  st = G.pull(G.newState(), b, 50, () => 0.999).state;
  const nb = G.newBanner(st, "endfield", "char");
  assert.equal(nb.topPity, 50); assert.equal(nb.bannerPulls, 0);
});

test("엔드필드 무기: 10연차 전용, 40회 확정, 80회 픽업 확정", () => {
  const b = B("endfield", "weapon");
  assert.ok(b.tenOnly);
  const res = G.pull(G.newState(), b, 80, () => 0.999).results;
  assert.equal(res[39].tier, "top"); assert.equal(res[39].kind, "topS");
  assert.equal(res[79].kind, "topF");
  const { s, maxGap } = sim("endfield", "weapon", 200000);
  assert.ok(maxGap <= 40);
  // 4% 기본 + 40회 천장 → 약 5% 안팎
  assert.ok(topRate(s) > 0.045 && topRate(s) < 0.06, String(topRate(s)));
  // 새 배너면 40회 천장도 새로
  assert.equal(G.newBanner({ ...G.newState(), topPity: 30 }, "endfield", "weapon").topPity, 0);
});

test("픽업까지 뽑기는 픽업이 나오면 멈춘다", () => {
  for (const [g, b] of [["hsr", "char"], ["wuwa", "weapon"], ["endfield", "weapon"]]) {
    const r = G.pullUntilFeatured(G.newState(), B(g, b), rng(11));
    assert.equal(r.state.counts.topF, 1);
    assert.equal(r.results.filter((x) => x.kind === "topF").length, 1);
    if (B(g, b).tenOnly) assert.equal(r.results.length % 10, 0);
  }
});
