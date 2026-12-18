/* 타로 화면: 스프레드 고르기 → 섞기 → 덱에서 카드 고르기 → 뒤집기 → 풀이. */
(function () {
  "use strict";
  const { el, $, $$, store, toast } = Common;
  const T = TarotCore;
  const DATA = window.TAROT_DATA;
  // 운세(오늘의 운세·주제별) → 기본 스프레드 → 가챠 운세 순서로 탭을 놓는다
  // 예/아니오는 원 카드와 같은 1장이라 원 카드에 합친다(원 카드 결과에 예/아니오 답을 함께 보여 줌)
  const ONE_CARD = { ...DATA.spreads.find((sp) => sp.id === "one_card"), name_ko: "원 카드 · 예/아니오",
    positions: [{ index: 1, name: "오늘의 메시지 · 답", description: "지금 가장 필요한 조언, 질문에 대한 예/아니오" }] };
  const SPREADS = [...T.FORTUNE_SPREADS, ...DATA.spreads.filter((sp) => sp.id !== "yes_no").map((sp) => (sp.id === "one_card" ? ONE_CARD : sp)), T.GACHA_SPREAD];
  const SUIT_MARK = { wands: "火", cups: "水", swords: "風", pentacles: "地" };

  const state = {
    // 예전에 저장된 'yes_no'는 합쳐진 원 카드로 연다
    spreadId: store.get("tarot-spread", "daily") === "yes_no" ? "one_card" : store.get("tarot-spread", "daily"),
    topic: T.TOPICS[store.get("tarot-topic", "total")] ? store.get("tarot-topic", "total") : "total",
    deckSize: store.get("tarot-deck", 22) === 78 ? 78 : 22, // 기본은 메이저 22장, 78장 전체도 고를 수 있다
    deck: [],       // 섞인 78장 {card, reversed}
    picks: [],      // 고른 카드
    opened: new Set(),
  };
  const THREE_POSITIONS = DATA.spreads.find((sp) => sp.id === "three_card").positions;

  /**
   * 지금 스프레드. '오늘의 운세'는 주제에 따라 모양이 바뀐다:
   * 종합 = 4장(총운·연애·금전·일), 주제 하나 = 3장(과거·현재·미래를 그 주제로 읽음).
   */
  function spread() {
    const base = SPREADS.find((s) => s.id === state.spreadId) || SPREADS[0];
    if (base.id !== "daily" || state.topic === "total") return base;
    return { ...base, name_ko: `오늘의 운세 · ${T.TOPICS[state.topic].label}`, card_count: 3, positions: THREE_POSITIONS };
  }
  /** 이 스프레드의 i번째 자리를 어떤 주제로 읽을지. null이면 카드 본래 뜻만. */
  function areaOf(s, i) {
    if (s.id === "daily") return state.topic === "total" ? ["total", "love", "money", "work"][i] : state.topic;
    if (s.id === T.TOPIC_SPREAD_ID) return "total";
    return null;
  }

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
    }, s.id === "daily" ? s.name_ko : `${s.name_ko} (${s.card_count}장)`))); // 오늘의 운세는 주제에 따라 4장/3장이라 장 수를 안 씀
  }

  /** 오늘의 운세에서만 주제 칩을 보여 준다. 주제를 바꾸면 장 수가 달라질 수 있어 처음부터 다시 뽑는다. */
  function renderTopics() {
    const box = $("#topicBox");
    box.classList.toggle("hidden", state.spreadId !== "daily");
    box.replaceChildren(el("span", { class: "muted" }, "주제: "), ...Object.entries(T.TOPICS).map(([key, t]) => el("span", {
      class: `chip${state.topic === key ? " on" : ""}`,
      onclick() { if (state.topic === key) return; state.topic = key; store.set("tarot-topic", key); reset(); },
    }, key === "total" ? "종합 (4장)" : `${t.label} (3장)`)));
  }

  function renderDeck() {
    const need = spread().card_count;
    $("#spreadInfo").textContent = state.deck.length
      ? `카드 ${need}장을 골라 주세요 — ${state.picks.length}/${need}`
      : `${spread().id === "one_card" ? "예/아니오가 궁금하면 질문을 마음속으로 떠올리고 " : ""}'카드 섞기'를 누르면 ${state.deckSize}장이 펼쳐집니다. ${spread().positions.map((p) => p.name).join(" · ")}`;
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
    const blocks = [];
    if (s.id === "one_card") {
      const pick = state.picks[0];
      const r = T.reading(pick);
      const yn = T.yesNo(pick);
      blocks.push(el("section", { class: "panel" },
        el("h2", {}, "오늘의 메시지"),
        el("p", { class: "flow" }, r.meaning),
        el("p", { class: "muted" }, `${pick.card.name_ko}${pick.reversed ? " (역방향)" : ""} · ${r.keywords.join(", ")}`),
        el("div", { class: "yn-box" },
          el("div", { class: "muted" }, "떠올린 질문이 있다면"),
          el("div", { class: "big-answer" }, yn.answer),
          el("div", {}, yn.text))));
    }
    if (s.id === "gacha") blocks.push(gachaBlock());
    if (s.id === "daily") blocks.push(state.topic === "total" ? dailyBlock() : threeCardBlock(state.topic, `오늘의 ${T.TOPICS[state.topic].label}`));
    if (s.id === T.TOPIC_SPREAD_ID) blocks.push(threeCardBlock("total", "쓰리 카드"));
    blocks.push(el("section", { class: "panel" },
      el("h2", {}, "카드별 풀이"),
      ...state.picks.map((pick, i) => {
        const r = T.reading(pick);
        // 운세 스프레드면 카드 뜻을 그 자리 주제(총운·연애…)로 읽은 문장을 함께 보여 준다
        const area = areaOf(s, i);
        return el("div", { class: "reading-card" },
          el("div", { class: "pnum" }, i + 1),
          el("div", {},
            el("b", {}, `${s.positions[i].name} — ${pick.card.name_ko}${pick.reversed ? " (역방향)" : ""}`),
            el("div", { class: "muted" }, s.positions[i].description),
            el("div", { class: "kw" }, r.keywords.map((k) => el("span", {}, k))),
            el("div", {}, area ? el("b", {}, T.areaReading(pick, area)) : null),
            // 메이저는 위 문장에 본래 뜻이 이미 들어가 있어 다시 쓰지 않는다
            area && pick.card.arcana === "major" ? null : el("div", { class: area ? "muted" : "" }, area ? `카드 본래 뜻: ${r.meaning}` : r.meaning)));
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
        el("b", {}, a.label), el("div", { class: "stars" }, starText(a.stars), el("span", { class: "star-word" }, a.word)),
        el("div", { class: "muted" }, `${a.pick.card.name_ko}${a.pick.reversed ? " (역)" : ""} · ${a.keywords.join(", ")}`),
        el("div", {}, a.text)))),
      el("p", { class: "flow" }, `${d.summary} 오늘의 한마디: ${d.word}.`),
      el("p", { class: "muted" }, `행운의 색 ${d.luckyColor} · 행운의 숫자 ${d.luckyNumber}`));
  }

  function threeCardBlock(topicKey, title) {
    const f = T.threeCardFortune(state.picks, topicKey);
    const s = spread();
    return el("section", { class: "panel" },
      el("h2", {}, title),
      el("div", { class: "stars big" }, starText(f.stars), el("span", { class: "star-word" }, f.word)),
      el("p", {}, el("b", {}, f.headline)),
      el("p", { class: "flow" }, f.flow),
      el("ul", {}, s.positions.map((pos, i) => el("li", {}, el("b", {}, `${pos.name}: `), f.lines[i]))),
      el("p", {}, f.advice),
      f.topic.suit && state.deckSize === 78 ? el("p", { class: "muted" }, `${DATA.suits[f.topic.suit].name_ko} 카드는 이 주제와 잘 맞는 카드로 보고 점수를 더 크게 칩니다. 미래 카드는 두 배로 칩니다.`)
        : el("p", { class: "muted" }, "미래 카드를 가장 크게(과거 0.5 · 현재 1 · 미래 2) 쳐서 별점을 냅니다."));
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
    const deck = state.deckSize === 22 ? DATA.cards.filter((c) => c.arcana === "major") : DATA.cards;
    state.deck = T.drawCards(deck, deck.length, { reversedOn: $("#reversedOn").checked });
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
  document.querySelectorAll("input[name=deckSize]").forEach((radio) => {
    radio.checked = Number(radio.value) === state.deckSize;
    radio.addEventListener("change", () => { state.deckSize = Number(radio.value); store.set("tarot-deck", state.deckSize); reset(); });
  });
  $("#flipAll").addEventListener("click", () => state.picks.forEach((_, i) => setTimeout(() => openCard(i), i * 180)));
  // 풀이가 나오면 카드 배치 + 풀이를 한 장으로 저장·복사할 수 있게 한다
  window.Snapshot.attachBar($("#result"), (box) => Boolean(box.querySelector("section.panel")), () => ({
    title: `타로 · ${spread().name_ko}`, nodes: [$("#spreadPanel"), $("#result")], filename: `타로_${spread().name_ko}`,
  }));
  render();
})();
