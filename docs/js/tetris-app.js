/* 테트리스 화면. 규칙은 TetrisCore, 여기서는 그리기와 키·터치 입력만 다룬다. */
(function () {
  "use strict";
  const { el, $, $$, store } = Common;
  const T = TetrisCore;
  const CELL = 32, ROWS = T.H - T.HIDDEN;
  const COLOR = { I: "#35c4dc", O: "#f2c53d", T: "#a86be0", S: "#5cc46a", Z: "#e2574f", J: "#4b7fe5", L: "#ee9238" };
  const DELAY = 160, REPEAT = 40; // 좌우 키를 누르고 있을 때: 첫 반복까지, 그다음 반복 간격(ms)
  const KEYS = {
    ArrowLeft: "left", ArrowRight: "right", ArrowDown: "down", ArrowUp: "cw", KeyX: "cw", KeyZ: "ccw",
    Space: "drop", KeyC: "hold", ShiftLeft: "hold", ShiftRight: "hold", KeyP: "pause", Escape: "pause",
  };
  const NAMES = ["", "1줄", "2줄", "3줄", "테트리스!"];

  let g, paused = true, started = false, best = store.get("tetris-best", 0), before = 0;
  let flash = null; // 지운 줄 번쩍임 { rows, left }
  const held = {}; // 누르고 있는 반복 동작 → 다음 반복까지 남은 시간

  const board = $("#board"), ctx = board.getContext("2d");
  board.width = T.W * CELL; board.height = ROWS * CELL;

  // ---------- 그리기 ----------
  function block(c, x, y, size, color, alpha = 1) {
    c.globalAlpha = alpha;
    c.fillStyle = color;
    c.fillRect(x + 1, y + 1, size - 2, size - 2);
    c.fillStyle = "rgba(255,255,255,.28)";
    c.fillRect(x + 1, y + 1, size - 2, size * 0.14);
    c.fillStyle = "rgba(0,0,0,.22)";
    c.fillRect(x + 1, y + size * 0.86 - 1, size - 2, size * 0.14);
    c.globalAlpha = 1;
  }

  function drawBoard() {
    ctx.fillStyle = "#12151c";
    ctx.fillRect(0, 0, board.width, board.height);
    ctx.strokeStyle = "rgba(255,255,255,.05)";
    ctx.beginPath();
    for (let c = 1; c < T.W; c++) { ctx.moveTo(c * CELL + 0.5, 0); ctx.lineTo(c * CELL + 0.5, board.height); }
    for (let r = 1; r < ROWS; r++) { ctx.moveTo(0, r * CELL + 0.5); ctx.lineTo(board.width, r * CELL + 0.5); }
    ctx.stroke();
    g.board.forEach((row, r) => row.forEach((k, c) => { if (k) block(ctx, c * CELL, (r - T.HIDDEN) * CELL, CELL, COLOR[k]); }));
    if (!g.over) {
      const color = COLOR[g.piece.kind];
      ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.globalAlpha = 0.6;
      for (const [r, c] of T.cells({ ...g.piece, r: T.ghostRow(g) })) ctx.strokeRect(c * CELL + 3, (r - T.HIDDEN) * CELL + 3, CELL - 6, CELL - 6);
      ctx.globalAlpha = 1; ctx.lineWidth = 1;
      for (const [r, c] of T.cells(g.piece)) block(ctx, c * CELL, (r - T.HIDDEN) * CELL, CELL, color);
    }
    if (flash) {
      ctx.fillStyle = `rgba(255,255,255,${(flash.left / 180) * 0.8})`;
      for (const r of flash.rows) ctx.fillRect(0, (r - T.HIDDEN) * CELL, board.width, CELL);
    }
  }

  function drawKinds(canvas, kinds, dim) {
    const size = 20, c = canvas.getContext("2d");
    canvas.width = 5 * size; canvas.height = Math.max(1, kinds.length) * 3 * size;
    kinds.forEach((k, i) => {
      const at = T.SHAPES[k][0], cols = at.map((x) => x[1]), rows = at.map((x) => x[0]);
      const w = Math.max(...cols) - Math.min(...cols) + 1, h = Math.max(...rows) - Math.min(...rows) + 1;
      for (const [r, col] of at)
        block(c, (col - Math.min(...cols) + (5 - w) / 2) * size, (i * 3 + r - Math.min(...rows) + (3 - h) / 2) * size, size, COLOR[k], dim ? 0.4 : 1);
    });
  }

  function render() {
    drawBoard();
    drawKinds($("#nextBox"), g.queue.slice(0, 4));
    drawKinds($("#holdBox"), g.hold ? [g.hold] : [], g.held);
    $("#score").textContent = g.score.toLocaleString();
    $("#best").textContent = Math.max(best, g.score).toLocaleString();
    $("#lines").textContent = g.lines;
    $("#levelNow").textContent = g.level;
    const overlay = $("#overlay");
    overlay.classList.toggle("hidden", started && !paused && !g.over);
    $("#overlayTitle").textContent = g.over ? "게임 오버" : started ? "일시정지" : "테트리스";
    $("#overlayText").textContent = g.over
      ? `${g.score.toLocaleString()}점 · ${g.lines}줄${g.score > before ? " · 최고 기록!" : ""}`
      : started ? "" : "블록을 쌓아 가로줄을 채우세요";
    $("#overlayBtn").textContent = g.over ? "다시 하기" : started ? "계속하기" : "시작";
    $("#pauseBtn").textContent = paused && started ? "계속" : "일시정지";
    $("#pauseBtn").disabled = !started || g.over;
  }

  // ---------- 동작 ----------
  function newGame() {
    const level = +$("#startLevel").value;
    store.set("tetris-level", level);
    before = best;
    g = T.create(level);
    started = true; paused = false; flash = null;
    $("#status").textContent = "";
    render();
    // 좁은 화면에서는 판과 조작 버튼이 한눈에 들어오게 맞춘다
    if (matchMedia("(max-width: 900px)").matches) $(".game-top").scrollIntoView();
  }

  const ACTIONS = {
    left: () => T.move(g, -1), right: () => T.move(g, 1), down: () => T.softDrop(g),
    cw: () => T.rotate(g, 1), ccw: () => T.rotate(g, -1), drop: () => T.hardDrop(g), hold: () => T.hold(g),
  };
  const REPEATS = { left: DELAY, right: DELAY, down: REPEAT };

  function setPaused(on) {
    if (!started || g.over) return;
    paused = on;
    release();
    render();
  }
  function press(action) {
    if (action === "pause") { setPaused(!paused); return; }
    if (paused || !started || g.over) return;
    act(action);
    if (action === "left") delete held.right;
    if (action === "right") delete held.left;
    if (REPEATS[action]) held[action] = REPEATS[action];
    render();
  }
  function release(action) {
    for (const k of action ? [action] : Object.keys(held)) delete held[k];
  }
  function act(action) {
    const last = g.last;
    ACTIONS[action]();
    if (g.last !== last) settled();
  }
  /** 조각이 굳은 뒤: 줄 지움 효과와 기록. */
  function settled() {
    release("down"); // 다음 조각까지 바로 떨어지지 않게
    const n = g.last.rows.length;
    if (n) {
      flash = { rows: g.last.rows, left: 180 };
      $("#status").textContent = `${NAMES[n]} +${g.last.gain.toLocaleString()}${g.last.combo > 0 ? ` · ${g.last.combo + 1}연속` : ""}`;
    }
    if (g.over && g.score > best) { best = g.score; store.set("tetris-best", best); }
  }

  let prev = 0;
  function frame(now) {
    const ms = Math.min(100, now - prev);
    prev = now;
    if (started && !paused && !g.over) {
      for (const k of Object.keys(held)) {
        held[k] -= ms;
        while (held[k] !== undefined && held[k] <= 0) { held[k] += REPEAT; act(k); }
      }
      const last = g.last;
      T.tick(g, ms);
      if (g.last !== last) settled();
      if (flash && (flash.left -= ms) <= 0) flash = null;
      render();
    }
    requestAnimationFrame(frame);
  }

  // ---------- 입력 ----------
  $("#startLevel").append(...Array.from({ length: 10 }, (_, i) =>
    el("option", { value: i + 1, selected: i + 1 === store.get("tetris-level", 1) }, i + 1)));
  document.addEventListener("keydown", (e) => {
    const action = KEYS[e.code];
    if (!action || e.ctrlKey || e.metaKey || e.altKey || $("#settings").open || e.target.closest("select")) return;
    if (!started || g.over || (paused && action !== "pause")) return; // 시작·계속 버튼은 키보드 기본 동작에 맡긴다
    e.preventDefault();
    if (!e.repeat) press(action);
  });
  document.addEventListener("keyup", (e) => release(KEYS[e.code] || "none"));
  for (const b of $$("[data-act]")) {
    b.addEventListener("pointerdown", (e) => { e.preventDefault(); press(b.dataset.act); });
    for (const type of ["pointerup", "pointerleave", "pointercancel"]) b.addEventListener(type, () => release(b.dataset.act));
  }
  $("#overlayBtn").addEventListener("click", () => { document.activeElement.blur(); if (started && !g.over) setPaused(false); else newGame(); });
  $("#newBtn").addEventListener("click", () => { document.activeElement.blur(); newGame(); });
  $("#pauseBtn").addEventListener("click", () => { document.activeElement.blur(); setPaused(!paused); });
  $("[data-dialog]").addEventListener("click", () => setPaused(true));
  window.addEventListener("blur", () => setPaused(true));
  document.addEventListener("visibilitychange", () => { if (document.hidden) setPaused(true); });

  g = T.create(1);
  render();
  requestAnimationFrame((now) => { prev = now; frame(now); });
})();
