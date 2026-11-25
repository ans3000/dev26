/* 헤드헌팅 시뮬레이터 화면. */
(function () {
  "use strict";
  const { el, $, $$, store, toast, randomInt, shuffle } = Common;
  const G = GachaCore;
  const OPS = window.ARK_OPERATORS;
  const OP_BY_ID = new Map(OPS.map((op) => [op.id, op]));
  const SAVE_KEY = "ark-gacha-v1";
  const savedAll = store.get(SAVE_KEY, {});
  let includeCn = Boolean(savedAll.includeCn);
  // 중국 선행 포함 여부에 따라 풀이 달라지므로 다시 만들 수 있게 let으로 둔다
  let POOL = G.groupByRarity(G.standardPool(OPS, { includeCn }));
  const SERIES = { festival: "페스티벌(춘절)", celebration: "셀레브레이션", carnival: "카니발(여름)" };
  const limitedOf = (series) => OPS.filter((op) => op.limited === series && (includeCn || op.server === "global"));

  const byName = (a, b) => a.ko.localeCompare(b.ko, "ko");
  const randomIds = (list, n) => shuffle(list).slice(0, n).map((op) => op.id);

  function randomBanner(type, series = "festival") {
    if (type === "standard") return { type, rateUp6: randomIds(POOL[6], 2), rateUp5: randomIds(POOL[5], 3) };
    const limited = limitedOf(series);
    return withPrevious({ type, series, rateUpLimited: limited[randomInt(limited.length)].id, rateUp6: randomIds(POOL[6], 1)[0], rateUp5: randomIds(POOL[5], 1) });
  }
  /** 같은 시리즈의 다른 한정은 '이전 한정'으로 5배 가중치를 받는다. */
  function withPrevious(banner) {
    return { ...banner, previousLimited: limitedOf(banner.series).map((op) => op.id).filter((id) => id !== banner.rateUpLimited) };
  }

  const saved = savedAll;
  const state = {
    type: saved.type || "standard",
    banners: saved.banners || { standard: randomBanner("standard"), limited: randomBanner("limited") },
    counters: saved.counters || { standard: G.newCounter(), limited: G.newCounter() },
    revealing: false,
  };
  const save = () => store.set(SAVE_KEY, { type: state.type, banners: state.banners, counters: state.counters, includeCn });
  const banner = () => state.banners[state.type];
  const counter = () => state.counters[state.type];

  // ---------- 그리기 ----------
  function bannerOp(id, { lim } = {}) {
    const op = OP_BY_ID.get(id);
    return el("div", { class: `banner-op r${op.rarity}` },
      el("img", { src: `images/ops/${op.id}.png`, alt: op.ko }),
      el("div", { class: lim ? "lim" : "" }, lim ? "[한정] " : "", op.ko),
      el("div", {}, "★".repeat(op.rarity)));
  }

  function renderBanner() {
    const b = banner();
    $("#banner").classList.toggle("limited", b.type === "limited");
    $("#bannerTitle").replaceChildren(
      b.type === "standard" ? "일반 헤드헌팅" : `한정 헤드헌팅 · ${SERIES[b.series]}`,
      el("small", {}, b.type === "standard"
        ? "픽업 6★ 2명이 6★의 50% · 픽업 5★ 3명이 5★의 50% · 150회 픽업 보장"
        : "픽업 6★ 2명이 각 35% · 이전 한정 5배 · 300회 교환"));
    const ids = b.type === "standard" ? [...b.rateUp6, ...b.rateUp5] : [b.rateUpLimited, b.rateUp6, ...b.rateUp5];
    $("#bannerOps").replaceChildren(...ids.map((id) => bannerOp(id, { lim: id === b.rateUpLimited })));
    $$("#typeTabs button").forEach((btn) => btn.classList.toggle("active", btn.dataset.type === state.type));
  }

  function renderStats() {
    const c = counter();
    const rate = G.rarityRates(c.pity)[6];
    const focus = G.focusTarget(banner(), c);
    const rows = [
      ["총 뽑기", `${c.total}회`],
      ["사용 합성옥", (c.total * G.ORUNDUM_PER_PULL).toLocaleString()],
      ["6★ / 5★", `${c.counts[6]} / ${c.counts[5]}`],
      ["6★ 없이 연속", `${c.pity}회`],
      ["다음 6★ 확률", `${(rate * 100).toFixed(0)}%`],
      ["이 배너 뽑기", `${c.bannerPulls}회`],
      ["첫 10회 5★ 보장", c.gotFiveUp ? "사용함" : `${Math.max(0, 10 - c.bannerPulls)}회 안에 보장`],
    ];
    if (banner().type === "standard") rows.push(["픽업 6★ 보장", focus && focus.length ? "다음 6★는 픽업!" : `${Math.max(0, G.FOCUS_FIRST - c.bannerPulls)}회 남음`]);
    else rows.push(["300회 교환", c.sparkUsed ? "받음" : `${c.bannerPulls}/300`]);
    $("#stats").replaceChildren(...rows.map(([k, v]) => el("tr", {}, el("th", {}, k), el("td", {}, v))));
    $("#sparkBtn").classList.toggle("hidden", banner().type !== "limited");
    $("#sparkBtn").disabled = !G.canSpark(banner(), c);
  }

  function renderHistory() {
    const c = counter();
    $("#history").replaceChildren(...c.history.slice(0, 200).map((h) => {
      const op = OP_BY_ID.get(h.id);
      return el("li", { class: `r${h.rarity}` }, `${"★".repeat(h.rarity)} ${op.ko} — ${h.number}회째${h.rateUp ? " (픽업)" : ""}${h.focus ? " [보장]" : ""}${h.spark ? " [교환]" : ""}`);
    }));
  }

  function selectFor(rarityList, value, onChange) {
    const select = el("select", { style: "width:100%" }, rarityList.slice().sort(byName).map((op) => el("option", { value: op.id, selected: op.id === value }, op.ko)));
    select.addEventListener("change", () => onChange(select.value));
    return select;
  }

  function renderSetup() {
    const b = banner();
    const body = $("#setupBody");
    const apply = (next) => { setBanner(next); };
    const label = (text) => el("div", { class: "muted", style: "margin-top:.5rem" }, text);
    const parts = [el("button", { class: "btn small gold", type: "button", onclick() { apply(randomBanner(b.type, b.series)); } }, "랜덤 배너")];
    if (b.type === "standard") {
      b.rateUp6.forEach((id, i) => parts.push(label(`픽업 6★ ${i + 1}`), selectFor(POOL[6], id, (v) => { const ids = b.rateUp6.slice(); ids[i] = v; apply({ ...b, rateUp6: ids }); })));
      b.rateUp5.forEach((id, i) => parts.push(label(`픽업 5★ ${i + 1}`), selectFor(POOL[5], id, (v) => { const ids = b.rateUp5.slice(); ids[i] = v; apply({ ...b, rateUp5: ids }); })));
    } else {
      const seriesSelect = el("select", { style: "width:100%" }, Object.entries(SERIES).map(([k, v]) => el("option", { value: k, selected: k === b.series }, v)));
      seriesSelect.addEventListener("change", () => apply(randomBanner("limited", seriesSelect.value)));
      parts.push(label("시리즈"), seriesSelect,
        label("픽업 한정 6★"), selectFor(limitedOf(b.series), b.rateUpLimited, (v) => apply(withPrevious({ ...b, rateUpLimited: v }))),
        label("픽업 일반 6★"), selectFor(POOL[6], b.rateUp6, (v) => apply({ ...b, rateUp6: v })),
        label("픽업 5★"), selectFor(POOL[5], b.rateUp5[0], (v) => apply({ ...b, rateUp5: [v] })));
    }
    parts.push(el("p", { class: "muted" }, "배너를 바꾸면 이 배너 기록이 새로 시작됩니다. 일반 헤드헌팅의 6★ 천장 횟수는 다음 일반 배너로 이어집니다."));
    body.replaceChildren(...parts);
  }

  function renderRules() {
    $("#rulesBody").replaceChildren(...[
      "기본 확률: 6★ 2%, 5★ 8%, 4★ 50%, 3★ 40%.",
      "6★ 없이 50회가 지나면 51회째부터 6★ 확률이 회당 2%씩 올라 99회째에 100%가 됩니다. 늘어난 만큼 다른 등급이 비율대로 줄어듭니다.",
      "배너마다 첫 10회 안에 5★ 이상 1명이 보장됩니다.",
      "일반: 6★가 나오면 50% 확률로 픽업 2명 중 1명, 5★는 50% 확률로 픽업 3명 중 1명. 150회 동안 픽업 6★가 없으면 다음 6★는 픽업, 300회에 나머지 픽업 6★도 보장(배너당 1번).",
      "한정: 6★가 나오면 픽업 한정 35%, 픽업 일반 35%, 나머지 30%는 일반 6★와 같은 시리즈 이전 한정(5배 가중치)에서. 300회 뽑으면 픽업 한정 1명을 교환할 수 있습니다.",
      "천장은 일반 배너끼리 이어지고, 한정 배너는 배너마다 따로 셉니다.",
      "'중국 선행 오퍼레이터 포함'을 켜면 아직 글로벌(한국) 서버에 없는 오퍼레이터도 일반 풀·픽업·한정 선택지에 들어갑니다.",
      "오퍼레이터 풀은 글로벌 출시 3~6★ 중 콜라보·한정을 뺀 목록입니다. 이벤트 배포·상점 전용 오퍼레이터가 섞여 있을 수 있어 개별 인물 확률은 실제와 조금 다를 수 있습니다(등급 확률은 동일).",
    ].map((t) => el("p", {}, t)));
  }

  function render() { renderBanner(); renderStats(); renderHistory(); renderSetup(); }

  // ---------- 동작 ----------
  /** 배너에 지금 풀에 없는 오퍼레이터(예: 중국 선행을 끈 뒤)가 있으면 새 배너로 바꾼다. */
  function bannerIsValid(b) {
    const ids = new Set([...POOL[6], ...POOL[5]].map((op) => op.id));
    const limitedIds = new Set(OPS.filter((op) => op.limited && (includeCn || op.server === "global")).map((op) => op.id));
    const used = b.type === "standard" ? [...b.rateUp6, ...b.rateUp5] : [b.rateUp6, ...b.rateUp5];
    return used.every((id) => ids.has(id)) && (b.type === "standard" || limitedIds.has(b.rateUpLimited));
  }

  function setIncludeCn(on) {
    includeCn = on;
    POOL = G.groupByRarity(G.standardPool(OPS, { includeCn }));
    for (const type of ["standard", "limited"]) {
      const b = state.banners[type];
      if (!bannerIsValid(b)) {
        state.banners[type] = randomBanner(type, b.series);
        state.counters[type] = G.resetForNewBanner(state.counters[type], type === "standard");
      } else if (type === "limited") state.banners[type] = withPrevious(b); // 이전 한정 목록도 다시 계산
    }
    save();
    render();
  }

  function setBanner(next) {
    state.banners[state.type] = next;
    state.counters[state.type] = G.resetForNewBanner(counter(), state.type === "standard");
    save();
    render();
    $("#results").replaceChildren(el("p", { class: "muted" }, "새 배너입니다."));
  }

  function resultCard(result) {
    const op = OP_BY_ID.get(result.id);
    return el("div", { class: "pull-card", dataset: { r: result.rarity } },
      el("div", { class: "pull-inner" },
        el("div", { class: "pull-face pull-back" }, "RHODES"),
        el("div", { class: "pull-face pull-front" },
          el("img", { src: `images/ops/${op.id}.png`, alt: op.ko }),
          result.rateUp ? el("span", { class: "up" }, "UP") : null,
          el("div", { class: "n" }, op.ko),
          el("div", { class: "s" }, "★".repeat(result.rarity)))));
  }

  function pull(times) {
    if (state.revealing) return;
    const results = G.pullMany(banner(), POOL, counter(), times);
    save();
    renderStats();
    renderHistory();
    const cards = results.map(resultCard);
    $("#results").replaceChildren(...cards);
    // 카드를 하나씩 뒤집어 보여 준다. 버튼은 다 열릴 때까지 잠근다.
    state.revealing = true;
    $("#pull1").disabled = $("#pull10").disabled = true;
    cards.forEach((card, i) => setTimeout(() => card.classList.add("open"), 250 + i * 160));
    setTimeout(() => { state.revealing = false; $("#pull1").disabled = $("#pull10").disabled = false; }, 250 + cards.length * 160 + 300);
  }

  function bindEvents() {
    $$("#typeTabs button").forEach((btn) => btn.addEventListener("click", () => {
      state.type = btn.dataset.type; save(); render();
      $("#results").replaceChildren(el("p", { class: "muted" }, "버튼을 눌러 헤드헌팅을 시작하세요."));
    }));
    $("#includeCn").checked = includeCn;
    $("#includeCn").addEventListener("change", (e) => setIncludeCn(e.target.checked));
    $("#pull1").addEventListener("click", () => pull(1));
    $("#pull10").addEventListener("click", () => pull(10));
    $("#resetCounter").addEventListener("click", () => {
      if (!confirm("이 배너 종류의 기록과 천장을 모두 초기화할까요?")) return;
      state.counters[state.type] = G.newCounter(); save(); render();
    });
    $("#sparkBtn").addEventListener("click", () => {
      const c = counter();
      if (!G.canSpark(banner(), c)) return;
      c.sparkUsed = true;
      c.history.unshift({ id: banner().rateUpLimited, rarity: 6, number: c.bannerPulls, rateUp: true, spark: true });
      save(); renderStats(); renderHistory();
      toast(`${OP_BY_ID.get(banner().rateUpLimited).ko}을(를) 교환했습니다`);
    });
  }

  // 저장된 배너가 지금 풀과 안 맞으면(설정을 바꾼 뒤 등) 새로 만든다
  for (const type of ["standard", "limited"]) if (!bannerIsValid(state.banners[type])) state.banners[type] = randomBanner(type, state.banners[type].series);

  bindEvents();
  renderRules();
  render();
})();
