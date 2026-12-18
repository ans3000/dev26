/* 블랙잭 화면. 규칙은 BlackjackCore. 칩은 브라우저에 저장된다. */
(function () {
  "use strict";
  const { el, $, store } = Common;
  const B = BlackjackCore;
  const START = 1000;
  const CHIPS = [10, 50, 100, 500];
  const ACTION_KO = { hit: "히트", stand: "스탠드", double: "더블", split: "스플릿" };
  const OUTCOME_KO = { blackjack: "블랙잭!", win: "승리", push: "무승부", lose: "패배" };
  const shuffle = (list) => Common.shuffle(list);

  let state, bet = 0, reveal = 0, timer = null;
  const stats = store.get("bj-stats", { rounds: 0, win: 0, lose: 0, push: 0, best: START });

  function cardEl(card, hidden) {
    if (hidden) return el("div", { class: "pcard back" });
    const red = card.suit === "H" || card.suit === "D";
    const face = (B.RANK_NAME[card.rank] || card.rank) + B.SUIT_MARK[card.suit];
    return el("div", { class: `pcard ${red ? "red" : ""}`, "aria-label": B.label(card) },
      el("span", {}, face), el("span", { class: "mid" }, B.SUIT_MARK[card.suit]), el("span", { class: "bot" }, face));
  }

  function save() {
    store.set("bj-chips", state.chips);
    store.set("bj-stats", stats);
  }

  function addBet(v) {
    if (state.phase === "play" || reveal) return;
    bet = Math.min(state.chips, bet + v);
    render();
  }

  function dealRound() {
    if (state.phase === "play" || reveal) return;
    if (!bet) { Common.toast("칩을 눌러 베팅하세요."); return; }
    store.set("bj-lastbet", bet);
    state = B.deal(state, bet, shuffle);
    if (state.reshuffled) Common.toast("카드를 새로 섞었습니다.");
    after();
  }

  function act(name) {
    if (state.phase !== "play" || reveal) return;
    state = B[name](state);
    after();
  }

  /** 판이 끝나면 딜러 카드를 한 장씩 뒤집어 보여 준 뒤 결과를 낸다. */
  function after() {
    if (state.phase === "done") {
      reveal = 1;
      const tick = () => {
        reveal++;
        if (reveal > state.dealer.length) {
          reveal = 0;
          stats.rounds++;
          for (const r of state.results) stats[r.outcome === "blackjack" ? "win" : r.outcome]++;
          stats.best = Math.max(stats.best, state.chips);
          bet = Math.min(store.get("bj-lastbet", 0), state.chips);
          save();
          render();
          return;
        }
        render();
        timer = setTimeout(tick, 450);
      };
      render();
      timer = setTimeout(tick, 450);
    } else {
      save();
      render();
    }
  }

  function reset() {
    if (state.phase === "play" || reveal) return;
    if (!confirm("칩을 1000으로 되돌리고 전적을 지울까요?")) return;
    state = B.create(START, shuffle);
    Object.assign(stats, { rounds: 0, win: 0, lose: 0, push: 0, best: START });
    bet = 0; save(); render();
  }

  function render() {
    const s = state, playing = s.phase === "play";
    const showAll = s.phase === "done";
    const shown = showAll ? (reveal ? reveal : s.dealer.length) : 0;
    const dealerCards = s.dealer.map((c, i) => cardEl(c, playing ? i === 1 : i >= shown));
    const dealerScore = !s.dealer.length ? "" : playing ? `${B.score([s.dealer[0]]).total} + ?` : String(B.score(s.dealer.slice(0, shown)).total);

    const table = $("#table");
    if (!s.dealer.length) { // 첫 판 전: 가운데에 베팅 금액만
      table.replaceChildren(el("div", { class: "bj-empty" }, el("span", {}, "베팅"), el("b", {}, `${bet}칩`),
        el("small", {}, "아래 칩을 눌러 금액을 정하고 시작하세요")));
    } else table.replaceChildren(
      el("div", { class: "bj-row" }, el("div", { class: "bj-label" }, "딜러(컴퓨터)", dealerScore ? el("b", {}, dealerScore) : null),
        el("div", { class: "bj-cards" }, dealerCards)),
      el("div", { class: "bj-hands" }, s.hands.map((h, i) => {
        const sc = B.score(h.cards), res = !reveal && s.results[i];
        return el("div", { class: `bj-hand ${playing && i === s.active ? "active" : ""} ${res ? res.outcome : ""}` },
          el("div", { class: "bj-label" }, s.hands.length > 1 ? `핸드 ${i + 1}` : "나",
            el("b", {}, sc.total > 21 ? `${sc.total} 버스트` : `${sc.soft ? "소프트 " : ""}${sc.total}`),
            el("span", { class: "bj-bet" }, `${h.bet}칩${h.doubled ? " (더블)" : ""}`)),
          el("div", { class: "bj-cards" }, h.cards.map((c) => cardEl(c))),
          res ? el("div", { class: "bj-result" }, `${OUTCOME_KO[res.outcome]} ${res.delta > 0 ? "+" : ""}${res.delta}`) : null);
      })));

    const controls = $("#controls");
    if (playing) {
      const tip = $("#hint").checked ? B.advice(s) : null;
      const btn = (name, ok) => el("button", { class: `btn ${tip === name ? "primary" : ""}`, type: "button", disabled: !ok, onclick: () => act(name) },
        ACTION_KO[name]);
      controls.replaceChildren(btn("hit", true), btn("stand", true), btn("double", B.canDouble(s)), btn("split", B.canSplit(s)),
        tip ? el("span", { class: "muted" }, `추천: ${ACTION_KO[tip]}`) : null);
    } else {
      controls.replaceChildren(
        ...CHIPS.map((v) => el("button", { class: `chip-btn c${v}`, type: "button", disabled: !!reveal || s.chips < v, onclick: () => addBet(v) }, v)),
        el("button", { class: "btn small", type: "button", disabled: !!reveal, onclick: () => { bet = 0; render(); } }, "초기화"),
        el("button", { class: "btn gold big", type: "button", disabled: !!reveal || !bet, onclick: dealRound }, `${bet}칩 걸고 시작`));
    }

    const status = $("#status");
    status.className = "game-status";
    if (playing) status.textContent = s.hands.length > 1 ? `핸드 ${s.active + 1} 차례 — 히트 또는 스탠드` : "히트 또는 스탠드";
    else if (reveal) { status.textContent = "딜러가 카드를 엽니다"; status.classList.add("thinking"); }
    else if (s.results.length) {
      const sum = s.results.reduce((a, r) => a + r.delta, 0);
      status.textContent = `${s.results.map((r) => OUTCOME_KO[r.outcome]).join(" · ")} (${sum > 0 ? "+" : ""}${sum}칩)`;
      if (sum) status.classList.add(sum > 0 ? "win" : "lose");
    } else status.textContent = s.chips ? "칩을 눌러 베팅하고 시작하세요" : "칩이 없습니다. 칩 초기화를 누르세요.";

    $("#chips").textContent = s.chips;
    $("#record").textContent = `${stats.rounds}판 · ${stats.win}승 ${stats.lose}패 ${stats.push}무 · 최고 ${stats.best}칩`;
  }

  document.addEventListener("DOMContentLoaded", () => {
    state = B.create(store.get("bj-chips", START), shuffle);
    bet = Math.min(store.get("bj-lastbet", 0), state.chips);
    $("#resetBtn").addEventListener("click", reset);
    $("#hint").checked = store.get("bj-hint", false);
    $("#hint").addEventListener("change", () => { store.set("bj-hint", $("#hint").checked); render(); });
    render();
  });
})();
