/* 핀볼 게임 화면. 물리와 규칙은 PinballCore, 여기서는 그리기와 입력만 다룬다. */
(function () {
  "use strict";
  const { $, $$, store } = Common;
  const P = PinballCore;
  const SCALE = 2; // 선명하게 보이도록 두 배로 그린다
  const FULL_CHARGE = 1.1; // 끝까지 당기는 데 걸리는 시간(초)
  const KEYS = { ArrowLeft: "left", KeyZ: "left", ArrowRight: "right", Slash: "right", Space: "launch", ArrowDown: "launch", KeyP: "pause", Escape: "pause" };
  const TEXT = { targets: "표적 완성! 배수 +1", lanes: "위쪽 등 완성! 배수 +1", save: "공을 돌려받았습니다", drain: "공이 빠졌습니다" };

  let g = P.create(), started = false, paused = false, charge = null, best = store.get("pinball-best", 0), before = best;
  let pops = [], glow = {}, trail = [];
  const canvas = $("#board"), ctx = canvas.getContext("2d");
  canvas.width = P.W * SCALE; canvas.height = P.H * SCALE;

  // ---------- 그리기 ----------
  function segments(list, color, width) {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = "round";
    ctx.beginPath();
    for (const s of list) { ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); }
    ctx.stroke();
  }
  function disc(x, y, r, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }

  function draw() {
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    const bg = ctx.createLinearGradient(0, 0, 0, P.H);
    bg.addColorStop(0, "#1b2745"); bg.addColorStop(1, "#0f1526");
    ctx.fillStyle = bg; ctx.fillRect(0, 0, P.W, P.H);

    ctx.fillStyle = "rgba(255,255,255,.08)"; ctx.textAlign = "center"; ctx.font = "800 64px system-ui";
    ctx.fillText(`×${g.mult}`, 193, 450);

    P.LANES.forEach((l, i) => {
      disc(l.x, l.y, 9, g.lanes[i] ? "#ffd45e" : "rgba(255,212,94,.18)");
    });
    segments(P.WALLS, "#8fa6d8", 4);
    segments([P.GATE], "rgba(143,166,216,.35)", 2);
    P.SLINGS.forEach((s, i) => segments([s], glow[`sling${i}`] ? "#fff" : "#ff7d6b", 6));
    P.TARGETS.forEach((t, i) => segments([t], g.targets[i] ? "#ffd45e" : "#4b6fb8", 6));
    P.BUMPERS.forEach((b, i) => {
      const lit = glow[`bumper${i}`];
      disc(b.x, b.y, b.r + (lit ? 3 : 0), lit ? "#fff" : "#ff7d6b");
      disc(b.x, b.y, b.r - 6, "#22304f");
      ctx.fillStyle = "#ffd9d3"; ctx.font = "700 13px system-ui";
      ctx.fillText("100", b.x, b.y + 4.5);
    });
    for (const f of g.flippers) {
      const end = P.tip(f);
      segments([{ x1: f.x, y1: f.y, x2: end.x, y2: end.y }], "#ffd45e", P.FLIPPER.r * 2);
      disc(f.x, f.y, 3, "#22304f");
    }
    // 발사대: 당긴 만큼 내려가고 막대가 찬다
    const mid = (P.LANE.left + P.LANE.right) / 2, pull = charge || 0;
    segments([{ x1: mid, y1: P.LANE.floor + 3 + pull * 10, x2: mid, y2: P.H }], "#c7d3ef", 8);
    if (charge !== null) {
      ctx.fillStyle = "rgba(255,255,255,.15)"; ctx.fillRect(P.LANE.left + 6, 500, 6, 150);
      ctx.fillStyle = "#ffd45e"; ctx.fillRect(P.LANE.left + 6, 650 - 150 * pull, 6, 150 * pull);
    }
    trail.forEach((t, i) => disc(t.x, t.y, P.R * (i / trail.length) * 0.8, "rgba(200,220,255,.12)"));
    if (!g.over) {
      disc(g.ball.x, g.ball.y, P.R, "#dfe6f5");
      disc(g.ball.x - 3, g.ball.y - 3, 3, "#fff");
    }
    ctx.font = "800 15px system-ui";
    for (const p of pops) {
      ctx.fillStyle = `rgba(255,236,170,${Math.min(1, p.left * 2)})`;
      ctx.fillText(p.text, Math.max(30, Math.min(P.W - 30, p.x)), p.y - (0.8 - p.left) * 40);
    }
  }

  function renderInfo() {
    $("#score").textContent = g.score.toLocaleString();
    $("#best").textContent = Math.max(best, g.score).toLocaleString();
    $("#balls").textContent = g.balls;
    $("#mult").textContent = `×${g.mult}`;
    $("#overlay").classList.toggle("hidden", started && !paused && !g.over);
    $("#overlayTitle").textContent = g.over ? "게임 오버" : started ? "일시정지" : "핀볼";
    $("#overlayText").textContent = g.over ? `${g.score.toLocaleString()}점${g.score > before ? " · 최고 기록!" : ""}`
      : started ? "" : "스페이스(발사 버튼)를 길게 눌렀다 놓으세요";
    $("#overlayBtn").textContent = g.over ? "다시 하기" : started ? "계속하기" : "시작";
    $("#pauseBtn").textContent = paused ? "계속" : "일시정지";
    $("#pauseBtn").disabled = !started || g.over;
  }

  // ---------- 동작 ----------
  function newGame() {
    before = best;
    g = P.create();
    started = true; paused = false; charge = null; pops = []; glow = {}; trail = [];
    $("#status").textContent = "";
    renderInfo();
    // 좁은 화면에서는 판과 조작 버튼이 한눈에 들어오게 맞춘다
    if (matchMedia("(max-width: 900px)").matches) $(".game-top").scrollIntoView();
  }
  function setPaused(on) {
    if (!started || g.over) return;
    paused = on;
    g.keys.left = g.keys.right = false; charge = null;
    renderInfo();
  }
  function press(action) {
    if (action === "pause") { setPaused(!paused); return; }
    if (!started || paused || g.over) return;
    if (action === "launch") { if (P.ready(g) && charge === null) charge = 0; } else g.keys[action] = true;
  }
  function release(action) {
    if (action === "left" || action === "right") g.keys[action] = false;
    if (action === "launch" && charge !== null) { P.launch(g, charge); charge = null; }
  }

  function takeEvents() {
    for (const e of g.events) {
      if (e.points) pops.push({ x: e.x, y: e.y - 14, text: `+${e.points.toLocaleString()}`, left: 0.8 });
      if (e.type === "bumper" || e.type === "sling") glow[e.type + e.index] = 0.12;
      if (TEXT[e.type]) $("#status").textContent = TEXT[e.type];
      if (e.type === "drain" || e.type === "save") trail = [];
    }
    g.events.length = 0;
    pops = pops.slice(-12);
    if (g.over && g.score > best) { best = g.score; store.set("pinball-best", best); }
  }

  let prev = 0;
  function frame(now) {
    const sec = Math.min(0.05, (now - prev) / 1000);
    prev = now;
    if (started && !paused && !g.over) {
      if (charge !== null) charge = Math.min(1, charge + sec / FULL_CHARGE);
      P.advance(g, sec);
      trail = [...trail, { x: g.ball.x, y: g.ball.y }].slice(-10);
      takeEvents();
      pops = pops.filter((p) => (p.left -= sec) > 0);
      for (const k of Object.keys(glow)) if ((glow[k] -= sec) <= 0) delete glow[k];
      renderInfo();
      draw();
    }
    requestAnimationFrame(frame);
  }

  // ---------- 입력 ----------
  document.addEventListener("keydown", (e) => {
    const action = KEYS[e.code];
    if (!action || e.ctrlKey || e.metaKey || e.altKey || $("#settings").open) return;
    if (!started || g.over || (paused && action !== "pause")) return; // 시작·계속 버튼은 키보드 기본 동작에 맡긴다
    e.preventDefault();
    if (!e.repeat) press(action);
  });
  document.addEventListener("keyup", (e) => { if (KEYS[e.code]) release(KEYS[e.code]); });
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

  renderInfo();
  draw();
  requestAnimationFrame((now) => { prev = now; frame(now); });
})();
