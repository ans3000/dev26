/* 증강 장기 화면. 규칙·컴퓨터는 JanggiCore, 증강 카드·표시는 AugmentUI. 나는 초(아래, 파랑), 컴퓨터는 한(위, 빨강). */
(function () {
  "use strict";
  const { el, $, store } = Common;
  const J = JanggiCore;
  const U = AugmentUI;
  const { W, H } = J;
  const HANJA = { c: { K: "楚", A: "士", R: "車", C: "包", H: "馬", E: "象", P: "卒" },
    h: { K: "漢", A: "士", R: "車", C: "包", H: "馬", E: "象", P: "兵" } };
  const SIZE = { K: "big", A: "small", P: "small" };
  const ME = "c";
  const SVG_NS = "http://www.w3.org/2000/svg";

  let state, history, log, level, selected = null, last = null, busy = false, turnId = 0;
  let phase = "wait", offers = [], chosen = null, doneText = "";

  const pos = (sq) => `${(((sq % W) + 0.5) / W) * 100}%`;
  const posY = (sq) => `${((((sq / W) | 0) + 0.5) / H) * 100}%`;
  const where = (sq) => `${(sq / W) | 0}${sq % W}`; // 줄·칸 번호
  const nameIn = (s) => (sq, piece = s.board[sq]) => (piece ? `${piece[0] === "c" ? "초" : "한"} ${J.NAME[piece[1]]}(${where(sq)})` : `${where(sq)} 자리`);
  // 증강 주기: "1"~"5"턴마다, "off"는 끔. 각 진영의 k번째 턴은 floor(ply/2) = k
  const every = () => ($("#augMode").value === "off" ? 0 : +$("#augMode").value || 1);
  const augOn = () => every() > 0 && Math.floor(state.ply / 2) % every() === 0;
  const augNote = () => {
    if (!every()) return "증강이 꺼져 있습니다(⚙에서 켤 수 있음).";
    const left = every() - (Math.floor(state.ply / 2) % every());
    return `증강은 ${every()}턴마다 — 다음 증강까지 ${left}턴`;
  };

  function drawLines() {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.setAttribute("preserveAspectRatio", "none");
    const line = (x1, y1, x2, y2) => {
      const l = document.createElementNS(SVG_NS, "line");
      Object.entries({ x1: x1 + 0.5, y1: y1 + 0.5, x2: x2 + 0.5, y2: y2 + 0.5 }).forEach(([k, v]) => l.setAttribute(k, v));
      svg.append(l);
    };
    for (let r = 0; r < H; r++) line(0, r, W - 1, r);
    for (let c = 0; c < W; c++) line(c, 0, c, H - 1);
    for (const top of [0, 7]) { line(3, top, 5, top + 2); line(5, top, 3, top + 2); }
    return svg;
  }

  function saveOpts() { store.set("janggi-opts", { setup: $("#setup").value, level: $("#level").value, aug: $("#augMode").value }); }

  function newGame() {
    level = $("#level").value;
    saveOpts();
    const hanSetups = ["마상상마", "상마마상", "마상마상", "상마상마"];
    state = J.initial($("#setup").value, hanSetups[Math.floor(Math.random() * hanSetups.length)]);
    history = []; log = []; selected = null; last = null; busy = false;
    beginTurn();
  }

  function beginTurn() {
    turnId++;
    selected = null; chosen = null; doneText = "";
    if (J.status(state).over) { phase = "wait"; render(); return; }
    if (state.turn === ME) {
      offers = augOn() ? J.offerAugments(state) : [];
      phase = offers.length ? "pick" : "move";
      history.push({ state, last, log: log.slice(), offers });
      render();
    } else {
      phase = "wait";
      render();
      const id = turnId;
      setTimeout(() => { if (id === turnId) aiTurn(); }, 350);
    }
  }

  /** 컴퓨터 차례. 생각하는 동안 새 게임을 누르면(turnId가 바뀌면) 그만둔다. */
  function aiTurn() {
    const id = turnId, alive = () => id === turnId;
    busy = true; render();
    setTimeout(() => {
      if (!alive()) return;
      if (augOn()) {
        const pick = J.aiAugment(state, J.offerAugments(state), level);
        if (pick) { log.push(U.logText("컴", pick.state.lastAug, nameIn(pick.state))); state = pick.state; }
      }
      U.runThink(J.think(state, level), alive, (m) => {
        if (m) move(m);
        busy = false;
        beginTurn();
      });
    }, 30);
  }

  function move(m) {
    const side = state.turn === ME ? "나" : "컴";
    if (m.pass) { log.push(`${side}: 한수쉼`); state = J.makeMove(state, m); last = null; return; }
    state = J.makeMove(state, m);
    const trapped = !state.board[m.to];
    log.push(`${side}: ${J.NAME[m.piece[1]]} ${where(m.from)}→${where(m.to)}${m.capture ? ` (${J.NAME[m.capture[1]]} 잡음)` : ""}${trapped ? (m.capture ? " — 가시에 찔려 함께 쓰러짐!" : " — 함정에 빠짐!") : ""}`);
    last = m;
  }

  function pickCard(id) {
    if (!AugmentCore.needsTarget(id)) return useAugment(id, null);
    chosen = id; phase = "target"; render();
  }

  function useAugment(id, sq) {
    state = J.applyAugment(state, id, sq);
    log.push(U.logText("나", state.lastAug, nameIn(state)));
    doneText = `${AugmentCore.LIST[id].icon} ${AugmentCore.LIST[id].name}`;
    phase = "move"; chosen = null;
    render();
  }

  function clickPoint(sq) {
    if (busy || state.turn !== ME || J.status(state).over) return;
    if (phase === "target") {
      if (J.augmentTargets(state, chosen).includes(sq)) useAugment(chosen, sq);
      return;
    }
    if (phase !== "move") { Common.toast("먼저 증강 카드를 고르거나 건너뛰세요."); return; }
    const p = state.board[sq];
    if (selected !== null) {
      const m = J.legalMoves(state).find((x) => x.from === selected && x.to === sq);
      if (m) { move(m); beginTurn(); return; }
    }
    selected = p && p[0] === ME && selected !== sq ? sq : null;
    render();
  }

  function pass() {
    if (busy || state.turn !== ME || J.status(state).over) return;
    if (phase !== "move") { Common.toast("먼저 증강 카드를 고르거나 건너뛰세요."); return; }
    if (J.inCheck(state)) { Common.toast("장군을 받은 상태에서는 쉴 수 없습니다."); return; }
    move({ pass: true }); beginTurn();
  }

  function undo() {
    if (busy || !history.length) return;
    turnId++; // 예약된 컴퓨터 차례가 있으면 취소
    if (history[history.length - 1].state === state && history.length > 1) history.pop();
    const snap = history[history.length - 1];
    ({ state, last, offers } = snap);
    log = snap.log.slice();
    selected = null; chosen = null; doneText = "";
    phase = offers.length ? "pick" : "move";
    render();
  }

  /** 범위 마법을 고르는 중이면, 마우스를 올린 자리 둘레 3×3을 미리 보여 준다. */
  function areaPreview(board, geo) {
    board.onmouseover = (e) => {
      board.querySelectorAll(".aug-area").forEach((b) => b.classList.remove("aug-area"));
      const b = e.target.closest("[data-sq]");
      if (!b || phase !== "target" || AugmentCore.LIST[chosen].type !== "area") return;
      for (const sq of U.areaOf(+b.dataset.sq, geo)) { const t = board.querySelector(`[data-sq="${sq}"]`); if (t) t.classList.add("aug-area"); }
    };
  }

  function render() {
    const st = J.status(state);
    areaPreview($("#board"), J.RULES.geo);
    const moves = selected !== null ? J.legalMoves(state).filter((m) => m.from === selected) : [];
    const augTargets = phase === "target" ? new Set(J.augmentTargets(state, chosen)) : new Set();
    const checkSq = st.check ? state.board.indexOf(state.turn + "K") : -1;
    const board = $("#board");
    board.replaceChildren(drawLines());
    for (let sq = 0; sq < W * H; sq++) {
      const p = state.board[sq];
      const hint = moves.some((m) => m.to === sq);
      const mark = U.fieldMark(state, sq, ME);
      if (!p && !hint && !mark && !augTargets.has(sq) && !(last && last.from === sq)) continue;
      const cls = ["pt", hint ? (p ? "hint cap" : "hint") : "", selected === sq ? "sel" : "", augTargets.has(sq) ? "aug-target" : "",
        last && last.to === sq ? "last" : "", last && last.from === sq && !p ? "from" : "", sq === checkSq ? "check" : ""].join(" ");
      board.append(el("button", { type: "button", class: cls + (p && AugmentCore.frozen(state, sq) ? " frozen" : ""), dataset: { sq }, style: `left:${pos(sq)};top:${posY(sq)}`,
        "aria-label": p ? J.NAME[p[1]] : "빈 자리", onclick: () => clickPoint(sq) },
        mark,
        p ? el("span", { class: `pc ${p[0]} ${SIZE[p[1]] || ""}` }, HANJA[p[0]][p[1]]) : null,
        p ? U.badges(state, sq) : null));
    }
    // 빈 곳을 누르면 선택 취소
    board.onclick = (e) => { if (e.target === board || e.target.closest("svg")) { selected = null; render(); } };

    const status = $("#status");
    status.className = "game-status";
    if (st.over) {
      const why = st.result === "points" ? `점수 판정 (초 ${st.points.c} : 한 ${st.points.h})` : st.result === "kingTaken" ? "궁을 잡음" : "외통";
      status.textContent = `${why} — ${st.winner === ME ? "승리!" : "패배"}`;
      status.classList.add(st.winner === ME ? "win" : "lose");
    } else if (busy || state.turn !== ME) {
      status.textContent = "컴퓨터가 생각 중"; status.classList.add("thinking");
    } else {
      const step = { pick: "증강 카드를 고르세요", target: "증강 대상을 누르세요", move: "말을 움직이세요" }[phase] || "";
      status.textContent = `당신 차례(초) — ${step}` + (st.check ? " (장군!)" : "");
    }
    U.renderPanel($("#augPanel"), {
      offers, chosen, done: doneText, desc: J.augmentDesc,
      phase: st.over || busy || state.turn !== ME ? "wait" : phase === "move" && !offers.length ? "none" : phase,
      note: augNote(),
      onPick: pickCard, onSkip: () => { phase = "move"; render(); }, onCancel: () => { phase = "pick"; chosen = null; render(); },
    });
    const pts = J.score(state.board);
    $("#points").textContent = `남은 말 점수 — 초 ${pts.c} · 한 ${pts.h} (${state.ply}수)`;
    $("#log").replaceChildren(...log.map((t) => el("li", {}, t)));
    $("#log").scrollTop = 1e6;
    $("#undoBtn").disabled = busy || !history.length;
    $("#passBtn").disabled = busy || st.over || state.turn !== ME || phase !== "move";
  }

  document.addEventListener("DOMContentLoaded", () => {
    const saved = store.get("janggi-opts", null);
    U.fillLevels($("#level"), saved && saved.level);
    if (saved) { $("#setup").value = saved.setup; if (saved.aug) $("#augMode").value = saved.aug === "on" ? "1" : saved.aug; }
    $("#newBtn").addEventListener("click", newGame);
    $("#undoBtn").addEventListener("click", undo);
    $("#passBtn").addEventListener("click", pass);
    $("#level").addEventListener("change", () => { level = $("#level").value; saveOpts(); });
    $("#augMode").addEventListener("change", saveOpts);
    newGame();
  });
})();
