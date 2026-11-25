/*
 * 핀볼(구슬 레이스) 추첨. 참가자마다 구슬(추첨공 수만큼)을 떨어뜨리고, 정한 순위(앞에서 n번째 / 뒤에서 n번째)로 들어온 사람이 당첨.
 * 결과를 미리 정하지 않고 물리 시뮬레이션으로 정한다. 시작 위치는 crypto 난수로 섞는다.
 * 순위는 '사람' 기준: 그 사람의 구슬 중 처음 들어온 것이 그 사람의 도착 시각이다.
 * 물리: 고정 시간 간격(1/240초), 원-선분·원-원 충돌, 움직이는 장치는 접점 속도를 반영한다.
 */
(function (root) {
  "use strict";
  const { randomFloat, el, store } = root.Common;
  const { makeCanvas, colorFor, fitText } = root.DrawEngines;
  const { W, MAPS } = root.PinballMaps;
  const TAU = Math.PI * 2;
  const MARBLE_R = 9;
  const GRAVITY = 620;
  const STEP = 1 / 240;
  const MAX_MARBLES = 300;
  const MAX_WARPS = 2;      // 블랙홀에 계속 빨려 경기가 안 끝나는 일을 막는다
  const TIME_LIMIT = 240;   // 초. 넘으면 현재 위치로 순위를 정한다

  // ---------- 충돌 ----------
  function collideSegment(b, x1, y1, x2, y2, t, e, surfaceVel) {
    const dx = x2 - x1, dy = y2 - y1;
    const len2 = dx * dx + dy * dy || 1;
    const u = Math.max(0, Math.min(1, ((b.x - x1) * dx + (b.y - y1) * dy) / len2));
    const px = x1 + dx * u, py = y1 + dy * u;
    let nx = b.x - px, ny = b.y - py;
    const d = Math.hypot(nx, ny);
    const minD = MARBLE_R + t;
    if (d >= minD || d === 0) return;
    nx /= d; ny /= d;
    b.x = px + nx * minD; b.y = py + ny * minD;
    const [sx, sy] = surfaceVel ? surfaceVel(px, py) : [0, 0];
    const rvx = b.vx - sx, rvy = b.vy - sy;
    const vn = rvx * nx + rvy * ny;
    if (vn < 0) {
      b.vx = rvx - (1 + e) * vn * nx + sx;
      b.vy = rvy - (1 + e) * vn * ny + sy;
    }
  }

  function collideCircle(b, c) {
    const dx = b.x - c.x, dy = b.y - c.y, d = Math.hypot(dx, dy), minD = MARBLE_R + c.r;
    if (d >= minD || d === 0) return;
    const nx = dx / d, ny = dy / d;
    b.x = c.x + nx * minD; b.y = c.y + ny * minD;
    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) { b.vx -= (1 + c.e) * vn * nx; b.vy -= (1 + c.e) * vn * ny; }
    if (c.bumper) {
      const out = b.vx * nx + b.vy * ny;
      if (out < 420) { b.vx += (420 - out) * nx; b.vy += (420 - out) * ny; }
      c.flash = 1;
    }
  }

  /** 회전 막대의 팔 끝점 목록. arms=2면 십자. */
  function spinnerArms(s) {
    const arms = [];
    for (let k = 0; k < (s.arms || 1); k++) {
      const a = s.a + (k * Math.PI) / (s.arms || 1);
      const cx = Math.cos(a) * s.len, cy = Math.sin(a) * s.len;
      arms.push([s.x - cx, s.y - cy, s.x + cx, s.y + cy]);
    }
    return arms;
  }

  const gateOpen = (g, time) => ((time + g.phase) % g.period) < g.open;

  // ---------- 순위 규칙 ----------
  /**
   * 사람별 도착 순서(arrivals)와 전체 인원(total)으로 당첨자를 정한다. 아직 모르면 null.
   * from="front": 앞에서 n번째가 들어오는 순간 확정. from="back": 뒤에서 n번째 = 앞에서 (total-n+1)번째.
   */
  function rankWinner(arrivals, total, from, n) {
    const place = from === "front" ? n : total - n + 1;
    const clamped = Math.max(1, Math.min(total, place));
    return arrivals.length >= clamped ? arrivals[clamped - 1] : null;
  }

  // ---------- 엔진 ----------
  class Pinball {
    constructor(stage, ui) {
      this.ui = ui;
      this.view = makeCanvas(stage, 840, 560); // 오른쪽 140px은 미니맵 자리
      const saved = store.get("pinball-settings", {});
      this.mapKey = MAPS[saved.mapKey] ? saved.mapKey : "maze";
      this.rankFrom = saved.rankFrom === "back" ? "back" : "front";
      this.rankN = Math.max(1, Number(saved.rankN) || 1);
      this.fullRace = Boolean(saved.fullRace); // 당첨자가 정해져도 전원 도착까지 계속(순서 정하기)
      this.entries = [];
      this.marbles = [];
      this.running = false;
      this.camY = 0;
      this.time = 0;
      this.help = "참가자마다 구슬이 떨어집니다(추첨공 수만큼, 최대 300개). 정한 순위(앞에서/뒤에서 n번째)로 들어온 사람이 당첨. 파란 막대는 회전·이동, 점선 문은 열렸다 닫히고, 보라 구멍은 블랙홀(위로 순간이동), 초록 원은 가속판입니다.";
      this.map = MAPS[this.mapKey].build();
      this.loop = this.loop.bind(this);
      this.prev = performance.now();
      this.raf = requestAnimationFrame(this.loop);
    }

    saveSettings() { store.set("pinball-settings", { mapKey: this.mapKey, rankFrom: this.rankFrom, rankN: this.rankN, fullRace: this.fullRace }); }

    options() {
      const mapSelect = el("select", { "aria-label": "핀볼 맵" },
        Object.entries(MAPS).map(([k, v]) => el("option", { value: k, selected: k === this.mapKey }, v.label)));
      mapSelect.addEventListener("change", () => { this.mapKey = mapSelect.value; this.saveSettings(); this.setEntries(this.entries); });
      const fromSelect = el("select", { "aria-label": "순위 기준" },
        el("option", { value: "front" }, "앞에서"), el("option", { value: "back" }, "뒤에서"));
      fromSelect.value = this.rankFrom;
      fromSelect.addEventListener("change", () => { this.rankFrom = fromSelect.value; this.saveSettings(); });
      const nInput = el("input", { type: "number", min: "1", value: String(this.rankN), style: "width:64px", "aria-label": "몇 번째" });
      nInput.addEventListener("change", () => { this.rankN = Math.max(1, Math.floor(Number(nInput.value) || 1)); nInput.value = this.rankN; this.saveSettings(); });
      const quick = (label, from, n) => el("button", {
        class: "btn small", type: "button",
        onclick: () => { this.rankFrom = from; this.rankN = n; fromSelect.value = from; nInput.value = n; this.saveSettings(); },
      }, label);
      const fullBox = el("input", { type: "checkbox", checked: this.fullRace });
      fullBox.addEventListener("change", () => { this.fullRace = fullBox.checked; this.saveSettings(); });
      this.optionInputs = [mapSelect, fromSelect, nInput, fullBox];
      return [mapSelect, fromSelect, nInput, el("span", {}, "번째 당첨"), quick("1등", "front", 1), quick("꼴찌", "back", 1),
        el("label", { class: "inline", title: "당첨자가 정해져도 모두 들어올 때까지 진행하고 전체 순위를 보여 줍니다" }, fullBox, " 끝까지 진행(순서 정하기)")];
    }

    setEntries(entries) {
      if (this.running) return;
      this.entries = entries;
      this.map = MAPS[this.mapKey].build();
      const total = entries.reduce((s, e) => s + e.weight, 0);
      const scale = total > MAX_MARBLES ? MAX_MARBLES / total : 1;
      this.marbles = [];
      entries.forEach((e, i) => {
        const count = Math.max(1, Math.round(e.weight * scale));
        for (let k = 0; k < count; k++) this.marbles.push({ id: this.marbles.length, name: e.name, color: colorFor(i), x: 0, y: 0, vx: 0, vy: 0, done: false, best: 0, stuckSince: 0, warps: 0, warpCooldown: 0 });
      });
      this.placeInStartBox();
      this.gateClosed = true;
      this.arrivals = [];
      this.finishedMarbles = [];
      this.winnerName = null;
      this.time = 0;
      this.camY = 0;
    }

    /** 시작 상자(위쪽) 안에 구슬을 무작위로 흩어 놓는다. */
    placeInStartBox() {
      const cols = Math.floor((W - 80) / (MARBLE_R * 2.4));
      const rows = Math.ceil(this.marbles.length / cols);
      const rowGap = Math.min(MARBLE_R * 2.2, 175 / Math.max(1, rows - 1));
      const order = root.Common.shuffle(this.marbles.map((_, i) => i));
      order.forEach((idx, slot) => {
        const m = this.marbles[idx];
        m.x = 40 + (slot % cols) * MARBLE_R * 2.4 + randomFloat() * 3;
        m.y = 198 - Math.floor(slot / cols) * rowGap;
        m.best = m.y;
      });
    }

    nameCount() { return new Set(this.marbles.map((m) => m.name)).size; }

    start() {
      this.running = true;
      this.gateClosed = false;
      this.time = 0;
      (this.optionInputs || []).forEach((input) => { input.disabled = true; });
      return new Promise((resolve) => { this.resolve = resolve; });
    }

    // ---------- 한 걸음 ----------
    step() {
      const { map } = this;
      this.time += STEP;
      for (const s of map.spinners) s.a += s.w * STEP;
      for (const s of map.sliders) {
        // 위치와 속도를 함께 구해 두면, 부딪힐 때 막대가 밀어내는 힘을 줄 수 있다
        s.cx = s.x + s.amp * Math.sin(s.speed * this.time + s.phase);
        s.vx = s.amp * s.speed * Math.cos(s.speed * this.time + s.phase);
      }
      const active = this.marbles.filter((m) => !m.done);
      for (const b of active) {
        b.vy += GRAVITY * STEP;
        const sp = Math.hypot(b.vx, b.vy);
        if (sp > 950) { b.vx *= 950 / sp; b.vy *= 950 / sp; }
        b.x += b.vx * STEP; b.y += b.vy * STEP;
        this.collideMap(b);
      }
      this.collideMarbles(active);
      if (!this.running) return;
      for (const b of active) this.afterMove(b);
      this.checkResult();
    }

    collideMap(b) {
      const { map } = this;
      if (this.gateClosed) collideSegment(b, 20, 215, W - 20, 215, 4, 0.2);
      for (const w of map.walls) collideSegment(b, w.x1, w.y1, w.x2, w.y2, w.t, w.e);
      for (const p of map.pegs) collideCircle(b, p);
      for (const s of map.spinners) {
        const surface = (px, py) => [-s.w * (py - s.y), s.w * (px - s.x)];
        for (const [x1, y1, x2, y2] of spinnerArms(s)) collideSegment(b, x1, y1, x2, y2, 5, 0.5, surface);
      }
      for (const s of map.sliders) collideSegment(b, s.cx - s.len, s.y, s.cx + s.len, s.y, 6, 0.45, () => [s.vx, 0]);
      for (const g of map.gates) if (!gateOpen(g, this.time)) collideSegment(b, g.x1, g.y1, g.x2, g.y2, 5, 0.3);
      for (const k of map.boosters) {
        if (Math.hypot(b.x - k.x, b.y - k.y) < k.r) { b.vx += k.vx * STEP * 6; b.vy += k.vy * STEP * 6; }
      }
      if (b.warpCooldown > 0) b.warpCooldown -= STEP;
      else if (b.warps < MAX_WARPS) {
        for (const h of map.warps) {
          if (Math.hypot(b.x - h.x, b.y - h.y) < h.r) {
            b.x = h.tx + (randomFloat() - 0.5) * 60; b.y = h.ty; b.vx = (randomFloat() - 0.5) * 200; b.vy = 0;
            b.warps += 1; b.warpCooldown = 1.5; b.best = b.y; h.flash = 1;
            break;
          }
        }
      }
    }

    afterMove(b) {
      // 같은 자리에 오래 머물면(끼임) 살짝 흔든다. 문 앞에서 기다리는 건 정상이라 문이 닫혀 있을 땐 덜 흔든다
      if (b.y > b.best + 4) { b.best = b.y; b.stuckSince = this.time; }
      else if (this.time - b.stuckSince > 4) { b.vx += (randomFloat() - 0.5) * 500; b.vy -= 200; b.stuckSince = this.time; }
      if (b.y > this.map.finishY) {
        b.done = true;
        this.finishedMarbles.push(b);
        if (!this.arrivals.includes(b.name)) { this.arrivals.push(b.name); this.ui.tick(); }
      }
    }

    collideMarbles(active) {
      const cell = MARBLE_R * 2.2;
      const grid = new Map();
      for (const b of active) {
        const key = `${Math.floor(b.x / cell)},${Math.floor(b.y / cell)}`;
        (grid.get(key) || grid.set(key, []).get(key)).push(b);
      }
      for (const a of active) {
        const gx = Math.floor(a.x / cell), gy = Math.floor(a.y / cell);
        for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
          for (const b of grid.get(`${gx + ox},${gy + oy}`) || []) {
            if (b.id <= a.id) continue; // 각 쌍을 한 번만
            const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), minD = MARBLE_R * 2;
            if (d === 0 || d >= minD) continue;
            const nx = dx / d, ny = dy / d, push = (minD - d) / 2;
            a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
            const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
            if (rel < 0) { const k = -rel * 0.8; a.vx -= k * nx; a.vy -= k * ny; b.vx += k * nx; b.vy += k * ny; }
          }
        }
      }
    }

    /** 사람 기준 현재 순위: 도착한 사람(도착 순) → 아직 안 온 사람(가장 앞선 구슬 순). */
    standings() {
      const best = new Map();
      for (const m of this.marbles) if (!m.done && !this.arrivals.includes(m.name)) best.set(m.name, Math.max(best.get(m.name) ?? -Infinity, m.y));
      const racing = [...best.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
      return [...this.arrivals, ...racing];
    }

    /** 규칙상 당첨자를 정한다. 끝까지 진행 모드면 전원이 들어올 때(또는 시간 초과)까지 경주를 이어 간다. */
    checkResult() {
      const total = this.nameCount();
      const timeout = this.time > TIME_LIMIT;
      if (!this.winnerName) {
        let winner = rankWinner(this.arrivals, total, this.rankFrom, this.rankN);
        if (!winner && timeout) {
          const place = Math.max(1, Math.min(total, this.rankFrom === "front" ? this.rankN : total - this.rankN + 1));
          winner = this.standings()[place - 1];
        }
        if (winner) { this.winnerName = winner; if (this.fullRace) this.ui.status(`당첨 확정: ${winner} · 나머지 순위 진행 중`); }
      }
      const raceOver = !this.fullRace || this.arrivals.length >= total || timeout;
      if (this.winnerName && raceOver) {
        this.running = false;
        (this.optionInputs || []).forEach((input) => { input.disabled = false; });
        const result = { name: this.winnerName, order: this.fullRace ? this.standings() : null };
        const resolve = this.resolve;
        setTimeout(() => resolve(result), 1200);
      }
    }

    // ---------- 그리기 ----------
    focusY() {
      const left = this.marbles.filter((m) => !m.done);
      if (!left.length) return this.map.finishY;
      // 뒤에서 세는 규칙이면 꼴찌 쪽 싸움이 핵심이라, 누군가 들어온 뒤에는 뒤쪽 구슬을 따라간다
      if (this.rankFrom === "back" && this.arrivals.length) return Math.min(...left.map((m) => m.y));
      return Math.max(...left.map((m) => m.y));
    }

    draw() {
      const { ctx, width: VW, height: VH } = this.view;
      const map = this.map;
      const target = Math.max(0, Math.min(map.height - VH, (this.running || this.winnerName ? this.focusY() : 0) - VH * 0.45));
      this.camY += (target - this.camY) * 0.08;
      const dark = document.documentElement.dataset.theme === "dark" || (!document.documentElement.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches);
      ctx.fillStyle = dark ? "#121620" : "#eef2f8";
      ctx.fillRect(0, 0, VW, VH);
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, W, VH); ctx.clip();
      ctx.translate(0, -this.camY);
      const top = this.camY - 40, bottom = this.camY + VH + 40;
      const visible = (y1, y2 = y1) => Math.max(y1, y2) > top && Math.min(y1, y2) < bottom;

      for (let x = 20; x < W - 20; x += 20) { ctx.fillStyle = (x / 20) % 2 ? "#222" : "#fff"; ctx.fillRect(x, map.finishY, 20, 10); }
      ctx.lineCap = "round";
      for (const k of map.boosters) if (visible(k.y)) {
        ctx.beginPath(); ctx.arc(k.x, k.y, k.r, 0, TAU); ctx.fillStyle = "rgba(120,220,170,.35)"; ctx.fill();
        ctx.strokeStyle = "#5cc99a"; ctx.lineWidth = 2; ctx.stroke();
        const len = Math.hypot(k.vx, k.vy) || 1;
        ctx.beginPath(); ctx.moveTo(k.x, k.y); ctx.lineTo(k.x + (k.vx / len) * k.r * 0.8, k.y + (k.vy / len) * k.r * 0.8); ctx.stroke();
      }
      for (const h of map.warps) if (visible(h.y)) {
        h.flash = (h.flash || 0) * 0.93;
        const g = ctx.createRadialGradient(h.x, h.y, 2, h.x, h.y, h.r);
        g.addColorStop(0, "#1a1033"); g.addColorStop(1, `rgba(180,140,255,${0.5 + h.flash * 0.5})`);
        ctx.beginPath(); ctx.arc(h.x, h.y, h.r, 0, TAU); ctx.fillStyle = g; ctx.fill();
      }
      ctx.strokeStyle = dark ? "#8fa3c7" : "#45556f";
      for (const w of map.walls) if (visible(w.y1, w.y2)) { ctx.lineWidth = w.t * 2; ctx.beginPath(); ctx.moveTo(w.x1, w.y1); ctx.lineTo(w.x2, w.y2); ctx.stroke(); }
      for (const g of map.gates) if (visible(g.y1, g.y2)) {
        const open = gateOpen(g, this.time);
        ctx.setLineDash(open ? [6, 10] : []);
        ctx.strokeStyle = open ? "rgba(255,154,162,.5)" : "#ff9aa2"; ctx.lineWidth = 8;
        ctx.beginPath(); ctx.moveTo(g.x1, g.y1); ctx.lineTo(g.x2, g.y2); ctx.stroke();
        ctx.setLineDash([]);
      }
      if (this.gateClosed) { ctx.strokeStyle = "#ff9aa2"; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(20, 215); ctx.lineTo(W - 20, 215); ctx.stroke(); }
      for (const p of map.pegs) if (visible(p.y)) {
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU);
        if (p.bumper) { p.flash *= 0.9; ctx.fillStyle = `rgb(${255},${170 + 60 * p.flash},${180 - 60 * p.flash})`; }
        else ctx.fillStyle = dark ? "#aab6cc" : "#5b6b85";
        ctx.fill();
      }
      ctx.strokeStyle = "#7cc6e4";
      for (const s of map.spinners) if (visible(s.y)) {
        ctx.lineWidth = 10;
        for (const [x1, y1, x2, y2] of spinnerArms(s)) { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
        ctx.beginPath(); ctx.arc(s.x, s.y, 6, 0, TAU); ctx.fillStyle = "#3d8fb3"; ctx.fill();
      }
      ctx.strokeStyle = "#a0b4e8";
      for (const s of map.sliders) if (visible(s.y)) {
        ctx.lineWidth = 12; ctx.beginPath(); ctx.moveTo(s.cx - s.len, s.y); ctx.lineTo(s.cx + s.len, s.y); ctx.stroke();
      }
      const showAll = this.marbles.length <= 60;
      const leaders = new Set(this.standings().slice(0, 5));
      for (const m of this.marbles) {
        if (!visible(m.y)) continue;
        ctx.beginPath(); ctx.arc(m.x, m.y, MARBLE_R, 0, TAU); ctx.fillStyle = m.color; ctx.fill();
        ctx.lineWidth = 1.5; ctx.strokeStyle = "rgba(0,0,0,.25)"; ctx.stroke(); // 파스텔 구슬이 밝은 배경에 묻히지 않게
        if (m.name === this.winnerName) { ctx.lineWidth = 4; ctx.strokeStyle = "#f2b705"; ctx.stroke(); }
        if (showAll || leaders.has(m.name) || m.name === this.winnerName) {
          ctx.font = "700 12px sans-serif"; ctx.textAlign = "center";
          ctx.fillStyle = dark ? "#fff" : "#111";
          ctx.fillText(fitText(ctx, m.name, 90), m.x, m.y - MARBLE_R - 3);
        }
      }
      ctx.restore();
      this.drawMinimap(dark);
      this.drawBoard(dark);
    }

    drawMinimap(dark) {
      const { ctx, width: VW, height: VH } = this.view;
      const h = VH - 20, scale = h / this.map.height, w = W * scale, x0 = VW - w - 10, y0 = 10;
      ctx.fillStyle = dark ? "rgba(255,255,255,.08)" : "rgba(0,0,0,.06)";
      ctx.fillRect(x0, y0, w, h);
      ctx.strokeStyle = "#7cc6e4"; ctx.lineWidth = 1;
      ctx.strokeRect(x0, y0 + this.camY * scale, w, VH * scale);
      for (const hole of this.map.warps) { ctx.fillStyle = "#b48cff"; ctx.fillRect(x0 + hole.x * scale - 2, y0 + hole.y * scale - 2, 4, 4); }
      for (const m of this.marbles) { ctx.fillStyle = m.color; ctx.fillRect(x0 + m.x * scale - 1, y0 + m.y * scale - 1, 2, 2); }
      ctx.fillStyle = "#f2b705"; ctx.fillRect(x0, y0 + this.map.finishY * scale, w, 2);
    }

    drawBoard(dark) {
      const { ctx } = this.view;
      const total = this.nameCount();
      const place = Math.max(1, Math.min(total, this.rankFrom === "front" ? this.rankN : total - this.rankN + 1));
      const order = this.standings();
      // 당첨 순위 근처를 보여 준다: 앞에서 세면 위쪽, 뒤에서 세면 당첨 자리 주변
      const startAt = Math.max(0, Math.min(order.length - 6, place - 3));
      const rows = order.slice(startAt, startAt + 6);
      ctx.fillStyle = dark ? "rgba(0,0,0,.55)" : "rgba(255,255,255,.85)";
      ctx.fillRect(28, 10, 190, 40 + rows.length * 18);
      ctx.fillStyle = dark ? "#fff" : "#111";
      ctx.font = "700 12px sans-serif"; ctx.textAlign = "left";
      ctx.fillText(`당첨: ${this.rankFrom === "front" ? "앞에서" : "뒤에서"} ${this.rankN}번째 (${place}위)`, 36, 26);
      ctx.fillText(`도착 ${this.arrivals.length}/${total}명`, 36, 42);
      rows.forEach((name, i) => {
        const rank = startAt + i + 1;
        const y = 58 + i * 18;
        if (rank === place) { ctx.fillStyle = "rgba(255,218,193,.9)"; ctx.fillRect(32, y - 12, 182, 17); }
        ctx.fillStyle = dark && rank !== place ? "#fff" : "#111";
        ctx.fillText(`${rank}. ${fitText(ctx, name, 130)}${this.arrivals.includes(name) ? " ✓" : ""}`, 36, y);
      });
    }

    loop(now) {
      const dt = Math.min(0.05, (now - this.prev) / 1000);
      this.prev = now;
      if (this.running) {
        const steps = Math.round(dt / STEP);
        for (let i = 0; i < steps && this.running; i++) this.step();
        this.ui.status(`${Math.floor(this.time)}초 · 도착 ${this.arrivals.length}/${this.nameCount()}명${this.winnerName ? ` · 당첨 ${this.winnerName}` : ""}`);
      }
      this.draw();
      this.raf = requestAnimationFrame(this.loop);
    }

    destroy() { cancelAnimationFrame(this.raf); }
  }

  root.DrawEngines.Pinball = Pinball;
  root.DrawEngines.PINBALL_MAPS = MAPS;
  root.DrawEngines.rankWinner = rankWinner;
})(window);
