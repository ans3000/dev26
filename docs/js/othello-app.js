/* 오셀로 화면. 규칙·컴퓨터는 OthelloCore. */
(function () {
  "use strict";
  const { el, $, store } = Common;
  const O = OthelloCore;

  let state, history, me, level, last = -1, busy = false, note = "";

  function newGame() {
    me = +$("#side").value;
    level = $("#level").value;
    store.set("othello-opts", { side: me, level });
    state = O.initial(); history = []; last = -1; note = "";
    render();
    if (state.turn !== me) setTimeout(aiTurn, 400);
  }

  function apply(idx) {
    history.push({ state, last });
    const who = state.turn;
    state = O.play(state, idx);
    last = idx;
    note = state.pass ? (who === me ? "컴퓨터가 둘 곳이 없어 차례를 넘깁니다." : "둘 곳이 없어 차례가 넘어갑니다.") : "";
  }

  function aiTurn() {
    if (state.over || state.turn === me) return;
    busy = true; render();
    setTimeout(() => {
      apply(O.bestMove(state, level));
      busy = false; render();
      if (!state.over && state.turn !== me) setTimeout(aiTurn, 500); // 내가 넘김 당했을 때
    }, 350);
  }

  function clickCell(idx) {
    if (busy || state.over || state.turn !== me || !O.flips(state.board, idx, me).length) return;
    apply(idx); render();
    if (!state.over && state.turn !== me) setTimeout(aiTurn, 300);
  }

  function undo() {
    if (busy || !history.length) return;
    do { ({ state, last } = history.pop()); } while (history.length && state.turn !== me);
    note = "";
    render();
    if (state.turn !== me) setTimeout(aiTurn, 300);
  }

  function render() {
    const canMove = !busy && !state.over && state.turn === me ? new Set(O.moves(state.board, me)) : new Set();
    $("#board").replaceChildren(...state.board.map((v, i) => el("button", {
      type: "button", class: [canMove.has(i) ? "can" : "", i === last ? "last" : ""].join(" "),
      "aria-label": `${(i / O.N | 0) + 1}행 ${(i % O.N) + 1}열`, onclick: () => clickCell(i),
    }, v ? el("span", { class: "disc " + (v === 1 ? "b" : "w") }) : null)));
    const { black, white } = O.count(state.board);
    $("#scoreB").textContent = black; $("#scoreW").textContent = white;
    const status = $("#status");
    status.className = "game-status";
    if (state.over) {
      const mine = me === 1 ? black : white, ai = me === 1 ? white : black;
      status.textContent = mine > ai ? `승리! ${mine} : ${ai}` : mine < ai ? `패배 ${mine} : ${ai}` : `무승부 ${mine} : ${ai}`;
      if (mine !== ai) status.classList.add(mine > ai ? "win" : "lose");
    } else if (busy) {
      status.textContent = "컴퓨터가 생각 중"; status.classList.add("thinking");
    } else {
      status.textContent = (state.turn === me ? "당신 차례" : "컴퓨터 차례") + (note ? " — " + note : "");
    }
    $("#undoBtn").disabled = busy || !history.length;
  }

  document.addEventListener("DOMContentLoaded", () => {
    const saved = store.get("othello-opts", null);
    if (saved) { $("#side").value = String(saved.side); $("#level").value = saved.level; }
    $("#newBtn").addEventListener("click", newGame);
    $("#undoBtn").addEventListener("click", undo);
    $("#level").addEventListener("change", () => { level = $("#level").value; store.set("othello-opts", { side: me, level }); });
    newGame();
  });
})();
