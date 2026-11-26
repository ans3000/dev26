/* 산통점 화면. 계산은 SantongCore, 여기서는 산통 흔들기와 결과 그리기만 한다. */
(function () {
  "use strict";
  const { el, $, $$, store } = Common;
  const S = SantongCore;
  const DATA = window.SANTONG_DATA;
  const SAVE_KEY = "santong-last";
  // 등급 색: 좋은 운은 따뜻하게, 나쁜 운은 차갑게(오미쿠지와 같은 결)
  const GRADE_COLOR = { 대길: "#d4482f", 길: "#3f9b6b", 평: "#3b7fb8", 흉: "#7d82a0", 대흉: "#5f6480" };
  const FORTUNE_LABEL = { wealth: "재물", love: "애정", career: "직장·학업", health: "건강", wish: "소망" };
  const saved = store.get(SAVE_KEY, null);
  let mode = saved && saved.mode === "gacha" ? "gacha" : "santong";
  let last = null; // 마지막 점괘(탭을 바꾸면 같은 점괘를 다른 풀이로 보여 준다)
  let busy = false;

  const colorOf = (grade) => GRADE_COLOR[grade] || GRADE_COLOR.평;

  /** 괘 그림. moving = 동효 위치(1~6) */
  function figure(hex, moving, small) {
    return el("div", { class: `hx${small ? " small" : ""}`, role: "img", "aria-label": `${hex.fullName} 괘${moving ? `, ${moving}효가 변함` : ""}` },
      hex.lines.map((v, i) => el("span", { class: `${v ? "yang" : "yin"}${moving === i + 1 ? " moving" : ""}` })));
  }

  function gradeScale(score) {
    return el("ol", { class: "st-scale", "aria-label": `5단계 중 ${6 - score}번째` },
      [5, 4, 3, 2, 1].map((s) => el("li", { class: s === score ? "on" : null })));
  }

  function renderDraws(r) {
    const t = (n) => DATA.trigrams[n - 1];
    $("#draws").replaceChildren(...(r ? [
      el("li", {}, "상괘", el("b", {}, `${r.draws.upper} ${t(r.draws.upper).natureMeaning}`)),
      el("li", {}, "하괘", el("b", {}, `${r.draws.lower} ${t(r.draws.lower).natureMeaning}`)),
      el("li", {}, "동효", el("b", {}, `${r.draws.position}효`)),
    ] : []));
  }

  function santongCard(r) {
    const { original: o, line, changed: c } = r;
    return el("article", { class: "st-card", style: `--lv:${colorOf(r.overall.grade)};--lvl:${colorOf(line.grade)}` },
      el("div", { class: "st-head" },
        figure(o, r.draws.position),
        el("div", {},
          el("h2", { class: "st-name" }, `${o.fullName}`, el("small", {}, `${o.number}괘 · ${o.hanja}`)),
          el("p", { class: "st-sub" }, `${r.upperTrigram.natureMeaning} 위, ${r.lowerTrigram.natureMeaning} 아래 · ${o.keyword}`),
          el("div", { class: "st-grade" }, el("b", {}, r.overall.grade), gradeScale(r.overall.score), el("span", { class: "muted" }, r.overall.description)))),
      el("p", { class: "st-summary" }, o.summary),
      el("p", { class: "st-advice" }, o.advice),
      el("section", { class: "st-line" },
        el("h3", {}, `동효 ${line.name}`, el("span", {}, line.grade)),
        el("p", {}, line.text)),
      el("div", { class: "st-changed" },
        figure(c, null, true),
        el("div", {},
          el("h3", {}, `앞으로 · 변괘 ${c.fullName}`),
          el("p", {}, c.summary))),
      el("dl", { class: "st-fortune" }, Object.entries(FORTUNE_LABEL).map(([k, label]) =>
        el("div", {}, el("dt", {}, label), el("dd", {}, o.fortune[k])))),
      el("div", { class: "st-foot" }, "최종 등급 = 동효 60% · 본괘 30% · 변괘 10%"));
  }

  function gachaCard(r) {
    const g = S.gachaFortune(r);
    const grade = S.gradeOf(DATA, g.score).grade;
    return el("article", { class: "st-card", style: `--lv:${colorOf(grade)};--lvl:${colorOf(r.line.grade)}` },
      el("div", { class: "st-gacha" },
        el("div", { class: "st-ring", style: `--p:${g.luck}` }, el("b", {}, `${g.luck}`, el("small", {}, "당첨 기운"))),
        el("div", {},
          el("h2", { class: "st-verdict" }, g.verdict.title),
          el("p", {}, g.verdict.text),
          el("p", { class: "muted" }, `행운의 횟수 ${g.luckyPulls}연차 · 행운의 시간 ${g.luckyHour}시 무렵`))),
      g.notes.length ? el("ul", { class: "st-notes" }, g.notes.map((n) => el("li", {}, n))) : null,
      el("section", { class: "st-line" },
        el("h3", {}, `동효 ${r.line.name}`, el("span", {}, r.line.grade)),
        el("p", {}, r.line.text)),
      el("dl", { class: "st-fortune" },
        el("div", {}, el("dt", {}, "재화운"), el("dd", {}, g.wealth)),
        el("div", {}, el("dt", {}, "소망"), el("dd", {}, g.wish))),
      el("div", { class: "st-changed" },
        figure(r.original, r.draws.position, true),
        el("div", {},
          el("h3", {}, `${r.original.fullName} → ${r.changed.fullName}`),
          el("p", {}, r.original.summary))),
      el("a", { class: "btn small st-link no-snap", href: "gacha.html" }, "이 기운으로 헤드헌팅 돌려 보기"));
  }

  function renderResult() {
    if (!last) { $("#result").replaceChildren(); return; }
    const card = mode === "gacha" ? gachaCard(last.r) : santongCard(last.r);
    $("#result").replaceChildren(card, el("p", { class: "muted", style: "text-align:center" }, "점 결과는 재미와 참고용입니다."));
    $("#drawBtn").style.setProperty("--lv", card.style.getPropertyValue("--lv"));
  }

  function renderTabs() {
    $$("#modeTabs button").forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
  }

  const save = () => store.set(SAVE_KEY, { mode, ...(last ? last.r.draws : {}) });

  function drawOnce() {
    if (busy) return;
    busy = true;
    const box = $("#drawBtn");
    box.disabled = true;
    box.classList.remove("out", "shake");
    renderDraws(null);
    void box.offsetWidth; // 애니메이션을 처음부터 다시
    box.classList.add("shake");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setTimeout(() => {
      box.classList.remove("shake");
      box.classList.add("out");
      last = { r: S.draw(DATA) };
      renderDraws(last.r);
      renderResult();
      save();
      $("#drawHint").textContent = "산통을 다시 누르면 새로 점을 쳐요.";
      box.disabled = false;
      busy = false;
      if (window.innerWidth < 860) $("#result").scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
    }, reduce ? 50 : 950);
  }

  function restore() {
    if (!saved || !saved.upper || !saved.lower || !saved.position) return;
    if (!DATA.lookup[`${saved.upper}-${saved.lower}`] || saved.position < 1 || saved.position > 6) return;
    last = { r: S.reading(DATA, saved.upper, saved.lower, saved.position) };
    $("#drawBtn").classList.add("out");
    renderDraws(last.r);
    $("#drawHint").textContent = "산통을 다시 누르면 새로 점을 쳐요.";
  }

  $$("#modeTabs button").forEach((b) => b.addEventListener("click", () => {
    if (b.dataset.mode === mode) return;
    mode = b.dataset.mode;
    renderTabs(); renderResult(); save();
  }));
  $("#drawBtn").addEventListener("click", drawOnce);
  window.Snapshot.attachBar($("#result"), (box) => Boolean(box.querySelector(".st-card")), () => ({
    title: mode === "gacha" ? "가챠점" : `산통점 · ${last ? last.r.original.fullName : ""}`,
    nodes: [$("#result .st-card")], filename: mode === "gacha" ? "가챠점" : "산통점", width: 720,
  }));
  restore();
  renderTabs();
  renderResult();
})();
