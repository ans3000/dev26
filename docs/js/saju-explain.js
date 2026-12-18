/*
 * 사주 계산 + 궁합 풀이 도우미. 사주 화면(saju-app.js)과 단체 궁합 화면(group-app.js)이 같이 쓴다.
 * 화면(DOM)에는 손대지 않는다.
 */
(function (root) {
  "use strict";
  const { el } = root.Common;
  const S = root.SajuCore;
  const D = root.SAJU_DATA;

  // ---------- 계산 ----------
  function analyze(input) {
    if (input.year < 1901 || input.year > 2099) throw new Error("1901~2099년만 계산할 수 있습니다");
    const solar = input.calendar === "lunar"
      ? S.lunarToSolar(input.year, input.month, input.day, input.leap, D.lunarMonths)
      : validSolar(input);
    const pillars = S.calcPillars({ ...input, ...solar }, D);
    const idx = pillars.indexes;
    return {
      input, solar, pillars,
      lunar: S.solarToLunar(solar.year, solar.month, solar.day, D.lunarMonths),
      counts: S.elementCounts(idx),
      ys: S.yongsin(idx),
      sinsal: S.sinsal(idx, D.sinsalRules),
      daewoon: S.daewoon(pillars, input.gender, D),
    };
  }

  function validSolar({ year, month, day }) {
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) throw new Error("없는 날짜입니다");
    return { year, month, day };
  }

  const section = (title, ...children) => el("section", { class: "panel" }, el("h2", {}, title), ...children);

  // ---------- 궁합 풀이 (쉬운 풀이 · 자세한 풀이) ----------
  const AREA = { "일간": "타고난 성격", "일지": "일상과 속마음", "월지": "사회생활과 가치관", "연지(띠)": "집안과 바탕 성향", "십성": "서로에게 어떤 사람인지", "오행 보완": "서로 채워 주는 기운" };
  const area = (p) => AREA[p.part] || p.part;
  // 쉬운 풀이에서는 '지지가 원진입니다' 같은 용어 문장을 뺀다
  const plain = (t) => t.replace(/지지가 [^.]*입니다\.\s*/g, "").replace(/지지 사이에 특별한 관계가 없습니다\.\s*/g, "");

  const goodParts = (c) => c.parts.filter((p) => p.score > 0).sort((a, b) => b.score - a.score);
  const badParts = (c) => c.parts.filter((p) => p.score < 0).sort((a, b) => a.score - b.score);

  /** 왜 이 점수인지 한 줄(용어 없이). */
  function whyLine(c) {
    const good = goodParts(c), bad = badParts(c);
    return (good.length ? `${good.slice(0, 2).map(area).join("·")}에서 잘 맞고` : "크게 잘 맞는 부분은 적고")
      + (bad.length ? `, ${bad.slice(0, 2).map(area).join("·")}에서는 부딪힐 수 있습니다.` : ", 크게 부딪히는 부분이 없습니다.");
  }

  /** 용어 없이: 왜 이 점수인지 한 줄 + 잘 맞는 이유 · 조심할 점 · 무난한 부분. */
  function easyWhy(c) {
    const good = goodParts(c), bad = badParts(c);
    const so = c.parts.filter((p) => p.score === 0);
    const lead = `${c.score}점(${c.grade})인 이유: ${whyLine(c)}`;
    const block = (title, list) => (list.length ? [
      el("h3", { style: "margin:.8rem 0 .3rem;font-size:1rem" }, title),
      el("ul", { style: "margin:0;padding-left:1.2rem" }, list.map((p) => el("li", { style: "margin:.25rem 0" }, el("b", {}, area(p)), ` — ${plain(p.text)}`))),
    ] : []);
    return [el("p", {}, el("b", {}, lead)), ...block("👍 잘 맞는 이유", good), ...block("⚠️ 조심할 점", bad), ...block("🙂 무난한 부분", so)];
  }

  /** 용어와 점수: 항목마다 더하고 뺀 점수, 관계 이름, 풀이 글. */
  function detailParts(c) {
    return [el("p", { class: "muted" }, `기본 ${c.base}점에서 항목별로 더하고 뺍니다.`),
      ...c.parts.map((part) => el("div", { class: `compat-part ${part.score > 0 ? "plus" : part.score < 0 ? "minus" : ""}` },
        el("span", { class: "pt" }, `${part.score > 0 ? "+" : ""}${Math.round(part.score * 10) / 10}`),
        el("b", {}, part.part), part.relation ? el("span", { class: "muted" }, ` ${part.relation}`) : null,
        el("p", { style: "margin:.2rem 0 0" }, part.text)))];
  }

  root.SajuExplain = { analyze, validSolar, section, area, plain, whyLine, easyWhy, detailParts };
})(window);
