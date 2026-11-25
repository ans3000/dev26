/* 타로 화면: 스프레드 고르기 → 섞기 → 덱에서 카드 고르기 → 뒤집기 → 풀이. */
(function () {
  "use strict";
  const { el, $, $$, store, toast } = Common;
  const T = TarotCore;
  const DATA = window.TAROT_DATA;
  // 운세(오늘의 운세·주제별) → 기본 스프레드 → 가챠 운세 순서로 탭을 놓는다
  const SPREADS = [...T.FORTUNE_SPREADS, ...DATA.spreads, T.GACHA_SPREAD];
  const SUIT_MARK = { wands: "火", cups: "水", swords: "風", pentacles: "地" };

  const state = {
    spreadId: store.get("tarot-spread", "daily"),
    topic: store.get("tarot-topic", "love"),
    deck: [],       // 섞인 78장 {card, reversed}
    picks: [],      // 고른 카드
    opened: new Set(),
  };
  const spread = () => SPREADS.find((s) => s.id === state.spreadId) || SPREADS[0];

  // ---------- 카드 한 장 ----------
  function cardFront(pick) {
    const c = pick.card;
    const artClass = c.arcana === "major" ? "major" : c.suit;
    const mark = c.arcana === "major" ? T.toRoman(c.number) : SUIT_MARK[c.suit];
    return el("div", { class: "tface tfront" },
      el("div", { class: "rank" }, c.arcana === "major" ? "MAJOR" : T.rankLabel(c)),
      el("div", { class: `art ${artClass}${mark.length > 3 ? " long" : ""}` }, mark),
      el("div", {}, el("div", { class: "nm" }, c.name_ko), el("div", { class: "en" }, c.name_en),
        pick.reversed ? el("div", { class: "rev" }, "▼ 역방향") : null));
  }

  function cardView(pick, index) {
    const node = el("div", { class: `tcard${pick.reversed ? " reversed" : ""}${state.opened.has(index) ? " open" : ""}`, title: "눌러서 뒤집기" },
      el("div", { class: "inner" }, el("div", { class: "tface tback" }), cardFront(pick)));
    node.addEventListener("click", () => openCard(index));
    return node;
  }

  // ---------- 그리기 ----------
  function renderTabs() {
    $("#spreadTabs").replaceChildren(...SPREADS.map((s) => el("button", {
      type: "button", class: s.id === state.spreadId ? "active" : "",
      onclick() { state.spreadId = s.id; store.set("tarot-spread", s.id); reset(); },
    }, `${s.name_ko} (${s.card_count}장)`)));
  }

  /** 주제별 운세일 때만 주제 칩을 보여 준다. */
  function renderTopics() {
    const box = $("#topicBox");
    box.classList.toggle("hidden", state.spreadId !== "topic");
    box.replaceChildren(el("span", { class: "muted" }, "주제: "), ...Object.entries(T.TOPICS).map(([key, t]) => el("span", {
      class: `chip${state.topic === key ? " on" : ""}`,
      onclick() { state.topic = key; store.set("tarot-topic", key); renderTopics(); renderResult(); },
    }, t.label)));
  }

  function renderDeck() {
    const need = spread().card_count;
    $("#spreadInfo").textContent = state.deck.length
      ? `카드 ${need}장을 골라 주세요 — ${state.picks.length}/${need}`
      : `'카드 섞기'를 누르면 78장이 펼쳐집니다. ${spread().positions.map((p) => p.name).join(" · ")}`;
    const deck = $("#deck");
    deck.classList.toggle("locked", state.picks.length >= need);
    deck.replaceChildren(...state.deck.map((pick, i) => {
      const mini = el("div", { class: `mini${state.picks.includes(pick) ? " taken" : ""}`, style: `animation-delay:${Math.min(i * 6, 500)}ms`, title: "이 카드 고르기" });
      mini.addEventListener("click", () => choose(pick));
      return mini;
    }));
  }

  function renderSpread() {
    const s = spread();
    $("#spreadPanel").classList.toggle("hidden", !state.deck.length);
    $("#spreadTitle").textContent = s.name_ko;
    const box = $("#spread");
    box.classList.toggle("celtic", s.id === "celtic_cross");
    box.replaceChildren(...s.positions.map((pos, i) => {
      const pick = state.picks[i];
      return el("div", { class: "slot", style: s.id === "celtic_cross" ? `grid-area:c${i + 1}` : "" },
        pick ? cardView(pick, i) : el("div", { class: "tcard empty" }),
        el("div", { class: "pos" }, `${pos.index}. ${pos.name}`));
    }));
    $("#flipAll").disabled = state.picks.length < s.card_count;
  }

  function renderResult() {
    const s = spread();
    const done = state.picks.length === s.card_count && state.opened.size === s.card_count;
    if (!done) { $("#result").replaceChildren(); return; }
    const q = $("#question").value.trim();
    const blocks = [];
    if (s.id === "yes_no") {
      const yn = T.yesNo(state.picks[0]);
      blocks.push(el("section", { class: "panel" }, el("h2", {}, q ? `질문: ${q}` : "예 / 아니오"),
        el("div", { class: "big-answer" }, yn.answer), el("p", { style: "text-align:center" }, yn.text)));
    }
    if (s.id === "gacha") blocks.push(gachaBlock());
    if (s.id === "daily") blocks.push(dailyBlock());
    if (s.id === "topic") blocks.push(topicBlock());
    blocks.push(el("section", { class: "panel" },
      el("h2", {}, s.id === "gacha" ? "카드별 풀이" : q && s.id !== "yes_no" ? `질문: ${q}` : "카드별 풀이"),
      ...state.picks.map((pick, i) => {
        const r = T.reading(pick);
        return el("div", { class: "reading-card" },
          el("div", { class: "pnum" }, i + 1),
          el("div", {},
            el("b", {}, `${s.positions[i].name} — ${pick.card.name_ko}${pick.reversed ? " (역방향)" : ""}`),
            el("div", { class: "muted" }, s.positions[i].description),
            el("div", { class: "kw" }, r.keywords.map((k) => el("span", {}, k))),
            el("div", {}, r.meaning)));
      })));
    if (state.picks.length > 1) {
      const sum = T.summarize(state.picks, DATA.suits);
      blocks.push(el("section", { class: "panel" }, el("h2", {}, "전체 흐름"), ...sum.lines.map((l) => el("p", {}, l)),
        el("p", { class: "muted" }, `메이저 ${sum.majors}장 · 정방향 ${sum.upright}/${state.picks.length}장`)));
    }
    blocks.push(el("p", { class: "muted" }, "타로 풀이는 재미와 참고용입니다."));
    $("#result").replaceChildren(...blocks);
  }

  const starText = (n) => "★".repeat(n) + "☆".repeat(5 - n);

  function dailyBlock() {
    const d = T.dailyFortune(state.picks);
    return el("section", { class: "panel" },
      el("h2", {}, "오늘의 운세"),
      el("div", { class: "fortune-grid" }, d.areas.map((a) => el("div", { class: "fortune-area" },
        el("b", {}, a.label), el("div", { class: "stars" }, starText(a.stars)),
        el("div", { class: "muted" }, `${a.pick.card.name_ko}${a.pick.reversed ? " (역)" : ""}`),
        el("div", {}, a.text)))),
      el("p", {}, `오늘 가장 좋은 운: ${d.best.label} · 행운의 색: ${d.luckyColor} · 행운의 숫자: ${d.luckyNumber}`));
  }

  function topicBlock() {
    const f = T.topicFortune(state.picks, state.topic);
    return el("section", { class: "panel" },
      el("h2", {}, `${f.topic.label}`),
      el("div", { class: "stars big" }, starText(f.stars)),
      el("p", {}, el("b", {}, f.headline)),
      el("p", {}, f.advice),
      el("p", { class: "muted" }, `${DATA.suits[f.topic.suit].name_ko} 카드가 나오면 이 주제와 잘 맞는 카드로 보고 점수를 더 크게 칩니다. 결과 카드는 두 배로 칩니다.`));
  }

  function gachaBlock() {
    const g = T.gachaFortune(state.picks);
    return el("section", { class: "panel" },
      el("h2", {}, "오늘의 가챠 운세"),
      el("div", { class: "gacha-box" },
        el("div", { class: "luck-ring", style: `--p:${g.luck}` }, el("b", {}, `${g.luck}`, el("small", {}, "당첨 기운"))),
        el("div", {},
          el("h2", { style: "margin:0 0 .3rem" }, g.verdict.title),
          el("p", {}, g.verdict.text),
          el("p", {}, `행운의 횟수: ${g.luckyPulls}연차 · 행운의 시간: ${g.luckyHour}시 무렵`),
          el("ul", {}, g.scored.map((p, i) => el("li", {}, `${T.GACHA_SPREAD.positions[i].name}: ${p.note} (${p.score > 0 ? "+" : ""}${p.score})`))),
          el("a", { class: "btn small gold", href: "gacha.html" }, "이 기운으로 헤드헌팅 돌려 보기 →"))));
  }

  function render() { renderTabs(); renderTopics(); renderDeck(); renderSpread(); renderResult(); }

  // ---------- 동작 ----------
  function reset() {
    state.deck = []; state.picks = []; state.opened = new Set();
    render();
  }

  function shuffle() {
    state.deck = T.drawCards(DATA.cards, DATA.cards.length, { reversedOn: $("#reversedOn").checked });
    state.picks = []; state.opened = new Set();
    render();
  }

  function choose(pick) {
    const need = spread().card_count;
    if (state.picks.length >= need || state.picks.includes(pick)) return;
    state.picks.push(pick);
    renderDeck(); renderSpread();
    if (state.picks.length === need) toast("다 골랐어요. 카드를 눌러 뒤집으세요");
  }

  function openCard(index) {
    if (state.opened.has(index)) return;
    state.opened.add(index);
    const node = $$("#spread .tcard")[index];
    if (node) node.classList.add("open");
    renderResult();
  }

  $("#shuffleBtn").addEventListener("click", shuffle);
  $("#flipAll").addEventListener("click", () => state.picks.forEach((_, i) => setTimeout(() => openCard(i), i * 180)));
  render();
})();
