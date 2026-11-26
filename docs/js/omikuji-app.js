/* 오미쿠지 화면. 계산은 OmikujiCore, 여기서는 통 흔들기와 종이 그리기만 한다. */
(function () {
  "use strict";
  const { el, $, store } = Common;
  const O = OmikujiCore;
  const DATA = window.OMIKUJI_DATA;
  const SAVE_KEY = "omikuji-last";
  let busy = false;

  function renderOdds() {
    $("#odds").replaceChildren(...DATA.levels.map((l) => el("div", { class: "omk-odds-row" },
      el("b", {}, `${l.ja} ${l.ko}`),
      el("div", { class: "bar" }, el("i", { style: `width:${l.weight * 4}%;background:${O.BAD.has(l.id) ? "#6b6b78" : "#b3261e"}` })),
      el("span", {}, `${l.weight}%`))));
  }

  /** 결과 종이. r은 OmikujiCore.draw의 결과(저장했다 다시 불러온 값도 같은 모양). */
  function renderSlip(r) {
    const { level, lucky } = r;
    const slip = el("article", { class: `omk-slip${r.bad ? " bad" : ""}` },
      el("div", { class: "omk-head" },
        el("span", { class: "omk-no" }, `第${O.kanjiNumber(r.number)}番`),
        el("div", { class: "omk-level" },
          el("span", { class: "ja" }, level.ja),
          el("span", { class: "rd" }, level.reading),
          el("span", { class: "ko" }, `${level.ko} · ${level.en}`)),
        el("span", { class: "omk-brand" }, "御神籤")),
      el("div", { class: "omk-overall" },
        el("div", { class: "ko" }, level.overall.ko),
        el("div", { class: "ja", lang: "ja" }, level.overall.ja)),
      el("div", { class: "omk-cats" }, r.categories.map((c) => el("div", { class: "omk-cat" },
        el("div", { class: "label" }, c.ja, el("small", {}, c.ko)),
        el("div", { class: "ko" }, c.message.ko),
        el("div", { class: "ja", lang: "ja" }, c.message.ja)))),
      el("div", { class: "omk-lucky" },
        el("div", {}, el("span", {}, "행운의 색 · ラッキーカラー"),
          el("b", {}, el("i", { class: "omk-swatch", style: `background:${lucky.color.hex}` }), `${lucky.color.ko} (${lucky.color.ja})`)),
        el("div", {}, el("span", {}, "행운의 방향 · 方角"), el("b", {}, `${lucky.direction.ko} (${lucky.direction.ja})`)),
        el("div", {}, el("span", {}, "행운의 물건 · ラッキーアイテム"), el("b", {}, `${lucky.item.ko} (${lucky.item.ja})`))),
      r.bad ? el("div", { class: "omk-tip" },
        "🎋 신사에서는 흉·대흉 제비를 경내의 나무나 줄에 묶어 두고 갑니다. 나쁜 운을 그곳에 두고 간다는 뜻이에요. 다시 뽑아도 괜찮습니다.") : null,
      el("div", { class: "omk-foot" }, r.drawnAt ? `뽑은 날 ${r.drawnAt}` : ""));
    $("#result").replaceChildren(slip, el("p", { class: "muted", style: "text-align:center" }, "오미쿠지는 재미와 참고용입니다."));
  }

  const today = () => {
    const d = new Date();
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  };

  function drawOnce() {
    if (busy) return;
    busy = true;
    const box = $("#drawBtn");
    box.disabled = true; $("#drawBtn2").disabled = true;
    box.classList.remove("out", "shake");
    void box.offsetWidth; // 애니메이션을 처음부터 다시
    box.classList.add("shake");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setTimeout(() => {
      box.classList.remove("shake");
      box.classList.add("out");
      const r = { ...O.draw(DATA), drawnAt: today() };
      // 저장은 id만(데이터가 바뀌어도 다시 그릴 수 있게)
      store.set(SAVE_KEY, { number: r.number, level: r.level.id, color: r.lucky.color.ko, direction: r.lucky.direction.ko, item: r.lucky.item.ko, drawnAt: r.drawnAt });
      renderSlip(r);
      $("#drawBtn2").textContent = "다시 뽑기";
      box.disabled = false; $("#drawBtn2").disabled = false;
      busy = false;
      if (window.innerWidth < 860) $("#result").scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
    }, reduce ? 50 : 950);
  }

  /** 지난번 결과를 데이터에서 다시 찾아 그린다. 못 찾으면 보여 주지 않는다. */
  function restore() {
    const s = store.get(SAVE_KEY, null);
    if (!s) return;
    const level = DATA.levels.find((l) => l.id === s.level);
    const find = (list, ko) => list.find((x) => x.ko === ko);
    const lucky = { color: find(DATA.lucky.colors, s.color), direction: find(DATA.lucky.directions, s.direction), item: find(DATA.lucky.items, s.item) };
    if (!level || !lucky.color || !lucky.direction || !lucky.item) return;
    renderSlip({
      number: s.number, level, lucky, drawnAt: s.drawnAt, bad: O.BAD.has(level.id),
      categories: DATA.categories.map((c) => ({ ...c, message: DATA.messages[level.id][c.id] })),
    });
    $("#drawBtn").classList.add("out");
    $("#drawBtn2").textContent = "다시 뽑기";
  }

  renderOdds();
  $("#drawBtn").addEventListener("click", drawOnce);
  $("#drawBtn2").addEventListener("click", drawOnce);
  window.Snapshot.attachBar($("#result"), (box) => Boolean(box.querySelector(".omk-slip")), () => {
    const slip = $("#result .omk-slip");
    const level = slip ? slip.querySelector(".omk-level .ja").textContent : "";
    return { title: `오미쿠지 · ${level}`, nodes: [slip], filename: `오미쿠지_${level}`, width: 760 };
  });
  restore();
})();
