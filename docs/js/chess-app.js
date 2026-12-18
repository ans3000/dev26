/* 증강 체스 화면. 규칙·컴퓨터는 ChessCore, 증강 카드·표시는 AugmentUI. */
(function () {
  "use strict";
  const { el, $, store } = Common;
  const C = ChessCore;
  const U = AugmentUI;
  // \uFE0E: 이모지 말고 글자 모양으로 보이게
  const GLYPH = { K: "♚\uFE0E", Q: "♛\uFE0E", R: "♜\uFE0E", B: "♝\uFE0E", N: "♞\uFE0E", P: "♟\uFE0E" };
  const PIECE_KO = { K: "킹", Q: "퀸", R: "룩", B: "비숍", N: "나이트", P: "폰" };
  const RESULT = { checkmate: "체크메이트", stalemate: "스테일메이트 — 무승부", draw50: "50수 규칙 — 무승부", material: "기물 부족 — 무승부" };

  // phase: pick(카드 고르기) → target(대상 고르기) → move(수 두기) / wait(컴퓨터 차례)
  let state, history, log, me, level, selected = null, last = null, busy = false;
  let phase = "wait", offers = [], chosen = null, doneText = "";

  const nameOf = (sq) => (state.board[sq] ? `${PIECE_KO[state.board[sq][1]]}(${C.sqName(sq)})` : C.sqName(sq));
  const augOn = () => $("#augMode").value !== "off";

  function newGame() {
    me = $("#side").value === "random" ? (Math.random() < 0.5 ? "w" : "b") : $("#side").value;
    level = $("#level").value;
    saveOpts();
    state = C.initial(); history = []; log = []; selected = null; last = null;
    beginTurn();
  }

  function saveOpts() { store.set("chess-opts", { side: $("#side").value, level: $("#level").value, aug: $("#augMode").value }); }

  /** 차례가 시작될 때: 내 차례면 되돌리기용으로 저장하고 증강 카드를 낸다. */
  function beginTurn() {
    selected = null; chosen = null; doneText = "";
    if (C.status(state).over) { phase = "wait"; render(); return; }
    if (state.turn === me) {
      offers = augOn() ? C.offerAugments(state) : [];
      phase = offers.length ? "pick" : "move";
      history.push({ state, last, log: log.slice(), offers });
      render();
    } else {
      phase = "wait";
      render();
      setTimeout(aiTurn, 350);
    }
  }

  function aiTurn() {
    busy = true; render();
    setTimeout(() => {
      if (augOn()) {
        const pick = C.aiAugment(state, C.offerAugments(state));
        if (pick) { log.push(U.logText("컴", pick.state.lastAug, (sq) => (pick.state.board[sq] ? `${PIECE_KO[pick.state.board[sq][1]]}(${C.sqName(sq)})` : C.sqName(sq)))); state = pick.state; }
      }
      const m = C.bestMove(state, level);
      if (m) move(m);
      busy = false;
      beginTurn();
    }, 30);
  }

  function move(m) {
    const who = state.turn === me ? "나" : "컴";
    const before = state;
    state = C.makeMove(state, m);
    const trapped = !state.board[m.to] && before.board[m.from] && before.board[m.from][1] !== "K";
    log.push(`${who}: ${GLYPH[m.piece[1]]} ${C.sqName(m.from)}→${C.sqName(m.to)}${m.capture ? " ×" : ""}${m.promo ? "=" + GLYPH[m.promo] : ""}${m.castle ? (m.castle === "K" ? " (O-O)" : " (O-O-O)") : ""}${trapped ? " — 함정에 빠짐!" : ""}`);
    last = m;
  }

  function pickCard(id) {
    if (AugmentCore.LIST[id].type === "global") return useAugment(id, null);
    chosen = id; phase = "target"; render();
  }

  function useAugment(id, sq) {
    state = C.applyAugment(state, id, sq);
    log.push(U.logText("나", state.lastAug, nameOf));
    doneText = `${AugmentCore.LIST[id].icon} ${AugmentCore.LIST[id].name}`;
    phase = "move"; chosen = null;
    if (C.status(state).over) { phase = "wait"; } // 증강만으로 끝나는 일은 거의 없지만 혹시
    render();
  }

  function clickSquare(sq) {
    if (busy || state.turn !== me || C.status(state).over) return;
    if (phase === "target") {
      if (C.augmentTargets(state, chosen).includes(sq)) useAugment(chosen, sq);
      return;
    }
    if (phase !== "move") { Common.toast("먼저 증강 카드를 고르거나 건너뛰세요."); return; }
    const p = state.board[sq];
    if (selected !== null) {
      const m = C.legalMoves(state).find((x) => x.from === selected && x.to === sq && (!x.promo || x.promo === "Q"));
      if (m) { move(m); beginTurn(); return; }
    }
    selected = p && p[0] === me && selected !== sq ? sq : null;
    render();
  }

  function undo() {
    if (busy || !history.length) return;
    // 이번 턴에서 아무것도 안 했으면 이전 내 턴으로, 뭔가 했으면 이번 턴 처음으로
    if (history[history.length - 1].state === state && history.length > 1) history.pop();
    const snap = history[history.length - 1];
    ({ state, last, offers } = snap);
    log = snap.log.slice();
    selected = null; chosen = null; doneText = "";
    phase = offers.length ? "pick" : "move";
    render();
  }

  function captured(color) {
    const start = { P: 8, N: 2, B: 2, R: 2, Q: 1 };
    const now = { P: 0, N: 0, B: 0, R: 0, Q: 0 };
    for (const p of state.board) if (p && p[0] === color && p[1] !== "K") now[p[1]]++;
    return "QRBNP".split("").map((k) => GLYPH[k].repeat(Math.max(0, start[k] - now[k]))).join("");
  }

  function render() {
    const st = C.status(state);
    const moves = selected !== null ? C.legalMoves(state).filter((m) => m.from === selected) : [];
    const augTargets = phase === "target" ? new Set(C.augmentTargets(state, chosen)) : new Set();
    const checkSq = st.check ? state.board.indexOf(state.turn + "K") : -1;
    const board = $("#board");
    board.replaceChildren();
    for (let i = 0; i < 64; i++) {
      const sq = me === "b" ? 63 - i : i;
      const r = sq >> 3, c = sq & 7, p = state.board[sq];
      const hint = moves.some((m) => m.to === sq);
      const cls = [(r + c) % 2 ? "dark" : "light",
        last && (last.from === sq || last.to === sq) ? "last" : "", selected === sq ? "sel" : "",
        sq === checkSq ? "check" : "", augTargets.has(sq) ? "aug-target" : "",
        hint ? (p || moves.some((m) => m.to === sq && m.enpassant) ? "hint cap" : "hint") : ""].join(" ");
      board.append(el("button", { type: "button", class: cls, "aria-label": C.sqName(sq), onclick: () => clickSquare(sq) },
        U.fieldMark(state, sq, me),
        p ? el("span", { class: p[0] === "w" ? "pw" : "pb" }, GLYPH[p[1]]) : null,
        p ? U.badges(state, sq) : null,
        i % 8 === 0 ? el("span", { class: "coord r" }, 8 - r) : null,
        i >= 56 ? el("span", { class: "coord f" }, "abcdefgh"[c]) : null));
    }
    const status = $("#status");
    status.className = "game-status";
    if (st.over) {
      status.textContent = RESULT[st.result] + (st.winner ? (st.winner === me ? " — 승리!" : " — 패배") : "");
      if (st.winner) status.classList.add(st.winner === me ? "win" : "lose");
    } else if (busy || state.turn !== me) {
      status.textContent = "컴퓨터가 생각 중"; status.classList.add("thinking");
    } else {
      const step = { pick: "증강 카드를 고르세요", target: "증강 대상을 누르세요", move: "말을 움직이세요" }[phase] || "";
      status.textContent = `당신 차례 — ${step}` + (st.check ? " (체크!)" : "");
    }
    U.renderPanel($("#augPanel"), {
      offers, chosen, done: doneText,
      phase: st.over || busy || state.turn !== me ? "wait" : phase,
      onPick: pickCard, onSkip: () => { phase = "move"; render(); }, onCancel: () => { phase = "pick"; chosen = null; render(); },
    });
    $("#capMe").textContent = captured(C.other(me));
    $("#capAi").textContent = captured(me);
    $("#log").replaceChildren(...log.map((t) => el("li", {}, t)));
    $("#log").scrollTop = 1e6;
    $("#undoBtn").disabled = busy || !history.length;
  }

  document.addEventListener("DOMContentLoaded", () => {
    const saved = store.get("chess-opts", null);
    if (saved) { $("#side").value = saved.side; $("#level").value = saved.level; if (saved.aug) $("#augMode").value = saved.aug; }
    $("#newBtn").addEventListener("click", newGame);
    $("#undoBtn").addEventListener("click", undo);
    $("#level").addEventListener("change", () => { level = $("#level").value; saveOpts(); });
    $("#augMode").addEventListener("change", saveOpts);
    newGame();
  });
})();
