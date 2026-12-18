/*
 * 추첨 애니메이션: 룰렛 · 슬롯머신 · 가라폰. (핀볼은 draw-pinball.js)
 * 모든 엔진은 같은 모양을 따른다:
 *   new Engine(stage, ui) → setEntries(list) → start(winner) : Promise<당첨 이름> → (stop()) → destroy()
 *   canStop=true인 엔진(룰렛·슬롯)은 START로 돌기 시작해 STOP(stop())으로 멈춘다.
 *   가라폰은 버튼 없이 손잡이로 진행하고, 다 돌리면 ui.requestDraw(play)로 앱에 추첨을 요청한다.
 * 당첨자는 앱이 가중치 추첨으로 먼저 정하고, 엔진은 그 결과로 '멈추는 연출'만 한다(가라폰·룰렛·슬롯).
 */
(function (root) {
  "use strict";
  const { randomFloat, shuffle } = root.Common;
  const TAU = Math.PI * 2;

  // ---------- 공통 도구 ----------
  function makeCanvas(stage, width, height) {
    const canvas = document.createElement("canvas");
    const dpr = Math.min(2, root.devicePixelRatio || 1);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.aspectRatio = `${width} / ${height}`;
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);
    stage.replaceChildren(canvas);
    return { canvas, ctx, width, height };
  }

  /** 화면에서 줄어든 캔버스 위 좌표를 논리 좌표로 바꾼다. */
  function pointerPos(canvas, width, event) {
    const rect = canvas.getBoundingClientRect();
    const scale = width / rect.width;
    return { x: (event.clientX - rect.left) * scale, y: (event.clientY - rect.top) * scale };
  }

  // 파스텔 톤: 채도는 낮추고 밝기는 올려 글자가 잘 보이게 한다
  const colorFor = (i) => `hsl(${(i * 137.508) % 360} 65% 80%)`;
  const isDark = () => document.documentElement.dataset.theme === "dark" ||
    (!document.documentElement.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches);

  function fitText(ctx, text, maxWidth) {
    if (ctx.measureText(text).width <= maxWidth) return text;
    let s = text;
    while (s.length > 1 && ctx.measureText(`${s}…`).width > maxWidth) s = s.slice(0, -1);
    return `${s}…`;
  }

  const easeOutCubic = (t) => 1 - (1 - t) ** 3;
  const mod = (n, m) => ((n % m) + m) % m;
  const randomBetween = (min, max) => min + randomFloat() * (max - min);

  // ---------- 룰렛 ----------
  class Wheel {
    constructor(stage, ui) {
      this.ui = ui;
      Object.assign(this, makeCanvas(stage, 560, 560));
      this.entries = [];
      this.angle = 0;
      this.phase = "idle"; // idle → spin → stopping → idle
      this.canStop = true;
      this.frame = this.frame.bind(this);
      this.help = "START를 누르면 돌기 시작하고, STOP을 누르면 4~6초 동안 천천히 멈춥니다. 칸 크기는 추첨공 개수에 비례합니다.";
    }

    setEntries(entries) { this.entries = entries; this.draw(); }

    segments() {
      const total = this.entries.reduce((s, e) => s + e.weight, 0);
      let start = 0;
      return this.entries.map((e, i) => {
        const size = (e.weight / total) * TAU;
        const seg = { entry: e, start, end: start + size, color: colorFor(i) };
        start += size;
        return seg;
      });
    }

    /** 바늘(12시 방향)이 가리키는 칸. */
    segmentAtPointer(segs, angle) {
      const local = (((-Math.PI / 2 - angle) % TAU) + TAU) % TAU;
      return segs.find((s) => local >= s.start && local < s.end) || segs[segs.length - 1];
    }

    draw(highlight) {
      const { ctx, width: W } = this;
      const cx = W / 2, cy = W / 2 + 10, R = W / 2 - 34;
      ctx.clearRect(0, 0, W, W);
      const segs = this.segments();
      ctx.save();
      ctx.translate(cx, cy);
      ctx.shadowColor = "rgba(0,0,0,.35)"; ctx.shadowBlur = 18;
      ctx.beginPath(); ctx.arc(0, 0, R + 10, 0, TAU); ctx.fillStyle = isDark() ? "#3a3f4b" : "#ffffff"; ctx.fill();
      ctx.shadowBlur = 0;
      ctx.rotate(this.angle);
      for (const s of segs) {
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, R, s.start, s.end); ctx.closePath();
        ctx.fillStyle = s === highlight ? "#fff6c9" : s.color; ctx.fill();
        if (segs.length < 200) { ctx.strokeStyle = "rgba(255,255,255,.7)"; ctx.lineWidth = 1.5; ctx.stroke(); }
        const arc = s.end - s.start;
        if (arc > 0.045) {
          ctx.save();
          ctx.rotate((s.start + s.end) / 2);
          ctx.fillStyle = "#3a3a46";
          ctx.font = `700 ${Math.max(10, Math.min(20, arc * 120))}px sans-serif`;
          ctx.textAlign = "right"; ctx.textBaseline = "middle";
          ctx.fillText(fitText(ctx, s.entry.name, R * 0.72), R - 12, 0);
          ctx.restore();
        }
      }
      ctx.restore();
      // 가운데 단추와 바늘
      ctx.beginPath(); ctx.arc(cx, cy, 26, 0, TAU); ctx.fillStyle = "#ffffff"; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = "#d9dce3"; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx - 16, 6); ctx.lineTo(cx + 16, 6); ctx.lineTo(cx, 48); ctx.closePath();
      ctx.fillStyle = "#ff9aa2"; ctx.fill(); ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.stroke();
      if (!segs.length) { ctx.fillStyle = "#888"; ctx.font = "16px sans-serif"; ctx.textAlign = "center"; ctx.fillText("리스트를 넣어 주세요", cx, cy + 60); }
    }

    start(winner) {
      this.winner = winner;
      this.segs = this.segments();
      this.phase = "spin";
      this.speed = 0;
      this.lastSeg = null;
      this.prev = performance.now();
      this.raf = requestAnimationFrame(this.frame);
      return new Promise((resolve) => { this.resolve = resolve; });
    }

    /**
     * STOP: 당첨 칸 안의 무작위 지점이 바늘 아래에서 멈추도록 감속 계획을 세운다.
     * easeOutCubic의 처음 속도는 3×이동량÷시간이라, 이동량을 정한 뒤 시간을 거꾸로 맞추면 속도가 끊기지 않는다.
     */
    stop() {
      if (this.phase !== "spin") return;
      const target = this.segs.find((seg) => seg.entry.name === this.winner.name);
      const point = target.start + (target.end - target.start) * randomBetween(0.1, 0.9);
      const minTotal = (this.speed * randomBetween(4, 6)) / 3;
      const wanted = -Math.PI / 2 - point;
      this.from = this.angle;
      this.total = minTotal + mod(wanted - (this.from + minTotal), TAU);
      this.duration = (3 * this.total) / this.speed;
      this.stopStart = performance.now();
      this.phase = "stopping";
    }

    frame(now) {
      const dt = Math.min(0.05, (now - this.prev) / 1000);
      this.prev = now;
      if (this.phase === "spin") {
        const maxSpeed = 2.2 * TAU;
        this.speed = Math.min(maxSpeed, this.speed + (maxSpeed * dt) / 0.6);
        this.angle += this.speed * dt;
        this.ui.status("STOP을 누르면 멈춥니다");
      } else if (this.phase === "stopping") {
        const t = Math.min(1, (now - this.stopStart) / 1000 / this.duration);
        this.angle = this.from + this.total * easeOutCubic(t);
        if (t >= 1) { this.finish(); return; }
      }
      const seg = this.segmentAtPointer(this.segs, this.angle);
      if (seg !== this.lastSeg) { this.lastSeg = seg; this.ui.tick(); }
      if (this.phase === "stopping") this.ui.status(seg.entry.name);
      this.draw();
      this.raf = requestAnimationFrame(this.frame);
    }

    finish() {
      this.phase = "idle";
      this.angle = mod(this.angle, TAU);
      this.draw(this.segmentAtPointer(this.segs, this.angle));
      this.resolve(this.winner.name);
    }

    destroy() { cancelAnimationFrame(this.raf); }
  }

  // ---------- 슬롯머신 ----------
  class Slot {
    constructor(stage, ui) {
      this.ui = ui;
      Object.assign(this, makeCanvas(stage, 660, 400));
      this.entries = [];
      this.reels = [];
      this.rowHeight = 74;
      this.phase = "idle";
      this.canStop = true;
      this.frame = this.frame.bind(this);
      this.help = "START를 누르면 세 릴이 돌고, STOP을 누르면 왼쪽부터 차례로 멈춥니다. 멈춘 릴은 세 릴이 다 설 때까지 뿌옇게 가려져 있다가 한꺼번에 공개돼요.";
    }

    setEntries(entries) {
      this.entries = entries;
      // 릴마다 순서를 다르게 섞어 같은 줄이 계속 맞지 않게 한다
      this.reels = [0, 1, 2].map(() => ({ order: shuffle(entries.map((e) => e.name)), pos: 0 }));
      this.stoppedCount = 0;
      this.draw();
    }

    draw(jackpot) {
      const { ctx, width: W, height: H, rowHeight: RH } = this;
      const dark = isDark();
      ctx.clearRect(0, 0, W, H);
      // 본체: 둥근 흰 판 + 옅은 그림자. 장식 없이 릴만 돋보이게 한다
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,.12)"; ctx.shadowBlur = 24; ctx.shadowOffsetY = 6;
      roundRect(ctx, 16, 16, W - 32, H - 32, 28); ctx.fillStyle = dark ? "#23262e" : "#ffffff"; ctx.fill();
      ctx.restore();
      ctx.fillStyle = dark ? "#e8eaee" : "#2d2f36"; ctx.font = "700 22px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
      ctx.fillText(jackpot ? "WINNER" : "SLOT", W / 2, 62);
      const reelW = 186, gap = 14, top = 90, viewH = RH * 3;
      const left = (W - (reelW * 3 + gap * 2)) / 2;
      this.reels.forEach((reel, r) => {
        const x = left + r * (reelW + gap);
        ctx.save();
        roundRect(ctx, x, top, reelW, viewH, 16); ctx.fillStyle = dark ? "#2e323c" : "#f4f5f8"; ctx.fill(); ctx.clip();
        const n = reel.order.length;
        if (n) {
          const base = Math.floor(reel.pos);
          const frac = reel.pos - base;
          const ink = dark ? "#e8eaee" : "#2d2f36";
          // 한 릴만 멈춰도 당첨자가 보이므로(세 릴이 같은 이름에 멈춤) 감속~멈춤 동안은 뿌옇게 가린다
          const blurred = this.blurred && this.blurred[r];
          for (let k = -2; k <= 2; k++) {
            const name = reel.order[(((base + k) % n) + n) % n];
            const y = top + RH * 1.5 + (k - frac) * RH;
            ctx.font = "700 24px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
            const text = fitText(ctx, name, reelW - 18);
            if (blurred) {
              // ctx.filter를 못 쓰는 브라우저도 있어 그림자 흐림으로 가린다: 글자는 화면 밖에 그리고 흐린 그림자만 릴 안에 보인다
              // 그림자 값은 ctx.scale(dpr)을 따르지 않아 배율을 곱한다
              const s = ctx.getTransform().a;
              ctx.save();
              ctx.shadowColor = ink; ctx.shadowBlur = 14 * s; ctx.shadowOffsetX = 10000 * s;
              ctx.fillStyle = ink; ctx.fillText(text, x + reelW / 2 - 10000, y);
              ctx.restore();
            } else {
              ctx.fillStyle = ink; ctx.fillText(text, x + reelW / 2, y);
            }
          }
        }
        // 위아래를 배경색으로 흐리게 해 가운데 줄에 시선이 가게 한다
        const bg = dark ? "46,50,60" : "244,245,248";
        const fade = ctx.createLinearGradient(0, top, 0, top + viewH);
        fade.addColorStop(0, `rgba(${bg},1)`); fade.addColorStop(0.32, `rgba(${bg},0)`);
        fade.addColorStop(0.68, `rgba(${bg},0)`); fade.addColorStop(1, `rgba(${bg},1)`);
        ctx.fillStyle = fade; ctx.fillRect(x, top, reelW, viewH);
        ctx.restore();
      });
      // 당첨 줄: 파스텔 선 하나
      ctx.strokeStyle = jackpot ? "#ffb5a7" : "#a8d8ea"; ctx.lineWidth = 3;
      roundRect(ctx, left - 8, top + RH - 2, reelW * 3 + gap * 2 + 16, RH + 4, 14); ctx.stroke();
      // 진행 점 3개: 멈춘 릴 수만큼 채운다
      const stopped = this.stoppedCount || 0;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath(); ctx.arc(W / 2 - 24 + i * 24, H - 50, 6, 0, TAU);
        ctx.fillStyle = i < stopped || jackpot ? "#b5ead7" : (dark ? "#3a3f4b" : "#e3e5ea"); ctx.fill();
      }
    }

    start(winner) {
      this.winner = winner;
      this.phase = "spin";
      this.speed = 0;
      this.stoppedCount = 0;
      this.blurred = null;
      this.lastRow = [0, 0, 0];
      this.prev = performance.now();
      this.raf = requestAnimationFrame(this.frame);
      return new Promise((resolve) => { this.resolve = resolve; });
    }

    /**
     * STOP: 릴마다 '일정 속도로 조금 더 돌다가 1초 동안 등감속'하는 계획을 세운다.
     * 일정 속도 구간을 살짝 늘려서, 멈춘 자리에 당첨 이름이 정확히 가운데 오게 맞춘다.
     */
    stop() {
      if (this.phase !== "spin") return;
      const v = this.speed;
      const decel = 1;
      const now = performance.now();
      this.plans = this.reels.map((reel, i) => {
        const n = reel.order.length;
        const stopAt = [0.9, 1.7, 2.6][i] + randomBetween(0, 0.3);
        const from = reel.pos;
        const rough = v * (stopAt - decel) + (v * decel) / 2;
        const extra = mod(reel.order.indexOf(this.winner.name) - (from + rough), n);
        const cruise = stopAt - decel + extra / v;
        return { from, cruise, end: cruise + decel, at: (t) => (t < cruise ? from + v * t : from + v * cruise + v * Math.min(t - cruise, decel) - (v * Math.min(t - cruise, decel) ** 2) / (2 * decel)) };
      });
      this.stopStart = now;
      this.phase = "stopping";
    }

    frame(now) {
      const dt = Math.min(0.05, (now - this.prev) / 1000);
      this.prev = now;
      if (this.phase === "spin") {
        this.speed = Math.min(14, this.speed + (14 * dt) / 0.5);
        for (const reel of this.reels) reel.pos += this.speed * dt;
        this.ui.status("STOP을 누르면 멈춥니다");
      } else if (this.phase === "stopping") {
        const t = (now - this.stopStart) / 1000;
        this.reels.forEach((reel, i) => { reel.pos = this.plans[i].at(Math.min(t, this.plans[i].end)); });
        this.blurred = this.plans.map((plan) => t >= plan.cruise); // 감속에 들어간 릴부터 가린다
        this.stoppedCount = this.plans.filter((plan) => t >= plan.end).length;
        this.ui.status(`멈춘 릴 ${this.stoppedCount}/3`);
        if (this.stoppedCount === 3) { this.finish(); return; }
      }
      this.reels.forEach((reel, i) => {
        if (Math.floor(reel.pos) !== this.lastRow[i]) { this.lastRow[i] = Math.floor(reel.pos); if (i === this.stoppedCount) this.ui.tick(); }
      });
      this.draw();
      this.raf = requestAnimationFrame(this.frame);
    }

    finish() {
      this.phase = "idle";
      this.blurred = null; // 세 릴이 다 멈추면 한꺼번에 공개
      this.reels.forEach((reel, i) => { reel.pos = Math.round(this.plans[i].at(this.plans[i].end)); });
      this.draw(true);
      this.resolve(this.winner.name);
    }

    destroy() { cancelAnimationFrame(this.raf); }
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  // ---------- 가라폰(추첨 드럼) ----------
  class Garapon {
    constructor(stage, ui) {
      this.ui = ui;
      Object.assign(this, makeCanvas(stage, 620, 470));
      this.cx = 250; this.cy = 215; this.R = 160;
      this.drumAngle = 0; this.omega = 0; this.progress = 0;
      this.balls = []; this.out = null; this.entries = [];
      this.releasing = false; this.dragging = false; this.lastPointerAngle = 0; this.lastMoveTime = 0;
      this.noButton = true; // START 버튼 없이 손잡이로만 진행
      this.help = "손잡이를 마우스나 손가락으로 잡고 한 바퀴 이상 돌린 뒤 멈추거나 손을 떼면 공이 나옵니다.";
      this.bindPointer();
      this.loop = this.loop.bind(this);
      this.prev = performance.now();
      this.raf = requestAnimationFrame(this.loop);
    }

    setEntries(entries) {
      this.entries = entries;
      const total = entries.reduce((s, e) => s + e.weight, 0);
      const count = Math.min(46, Math.max(8, total));
      this.balls = Array.from({ length: count }, (_, i) => {
        const a = randomFloat() * TAU, d = randomFloat() * (this.R - 30);
        // 공 색은 추첨공 비율대로 섞어 칠한다(보기용)
        const entryIndex = entries.length ? pickIndexByWeight(entries, (i + 0.5) / count) : 0;
        return { x: this.cx + Math.cos(a) * d, y: this.cy + Math.sin(a) * d, vx: 0, vy: 0, color: colorFor(entryIndex) };
      });
      this.out = null;
    }

    bindPointer() {
      const angleOf = (e) => { const p = pointerPos(this.canvas, this.width, e); return Math.atan2(p.y - this.cy, p.x - this.cx); };
      this.canvas.addEventListener("pointerdown", (e) => {
        if (this.releasing) return;
        this.dragging = true; this.progress = 0; this.out = null;
        this.lastPointerAngle = angleOf(e); this.lastMoveTime = performance.now();
        this.canvas.setPointerCapture(e.pointerId);
      });
      this.canvas.addEventListener("pointermove", (e) => {
        if (!this.dragging) return;
        const a = angleOf(e);
        let delta = a - this.lastPointerAngle;
        if (delta > Math.PI) delta -= TAU;
        if (delta < -Math.PI) delta += TAU;
        this.lastPointerAngle = a;
        const now = performance.now();
        const dt = Math.max(8, now - this.lastMoveTime) / 1000;
        if (Math.abs(delta) > 0.01) this.lastMoveTime = now; // 거의 안 움직이면 '멈춤'으로 센다
        this.drumAngle += delta;
        this.omega = this.omega * 0.6 + (delta / dt) * 0.4;
        this.progress += Math.abs(delta);
        if (Math.floor(this.drumAngle / (TAU / 8)) !== this.lastClack) { this.lastClack = Math.floor(this.drumAngle / (TAU / 8)); this.ui.tick(); }
        this.ui.status(this.progress >= TAU ? "멈추거나 손을 떼면 공이 나옵니다" : `한 바퀴까지 ${Math.round((this.progress / TAU) * 100)}%`);
      });
      const end = () => { if (this.dragging) { this.dragging = false; this.tryRelease(); } };
      this.canvas.addEventListener("pointerup", end);
      this.canvas.addEventListener("pointercancel", end);
    }

    /** 한 바퀴 이상 돌렸으면 앱에 추첨을 요청한다. 덜 돌렸으면 처음부터 다시. */
    tryRelease() {
      if (this.progress < TAU) {
        if (this.progress > 0.2) this.ui.status("한 바퀴 이상 돌려 주세요");
        this.progress = 0;
        return;
      }
      this.progress = 0;
      this.releasing = true;
      this.ui.requestDraw((winner) => this.release(winner)).finally(() => { this.releasing = false; });
    }

    /** 배출구에서 당첨 공이 굴러 나온다. 공이 접시에 닿을 무렵 끝난다. */
    release(winner) {
      if (this.balls.length) this.balls.pop();
      const winnerIndex = this.entries.findIndex((e) => e.name === winner.name);
      const exit = this.exitPoint();
      this.out = { x: exit.x, y: exit.y, vx: 60, vy: 0, color: colorFor(Math.max(0, winnerIndex)), name: winner.name };
      this.ui.status("공이 나왔습니다!");
      return new Promise((resolve) => setTimeout(() => resolve(winner.name), 1600));
    }

    /** 자동 추첨: 손잡이 대신 드럼을 잠깐 돌린 뒤 공을 내보낸다. */
    autoStart(winner) {
      this.releasing = true; // 도는 동안 손잡이를 못 잡게
      this.out = null;
      const until = performance.now() + 1400;
      return new Promise((resolve) => {
        const spin = () => {
          if (performance.now() < until) { this.omega = 9; this.ui.tick(); this.spinTimer = setTimeout(spin, 60); return; }
          resolve(this.release(winner).finally(() => { this.releasing = false; }));
        };
        spin();
      });
    }

    exitPoint() { return { x: this.cx + this.R * 0.62, y: this.cy + this.R * 0.82 }; }


    physics(dt) {
      if (this.dragging && this.progress >= TAU && performance.now() - this.lastMoveTime > 400) { this.dragging = false; this.tryRelease(); }
      const { cx, cy } = this;
      const inner = this.R * 0.9 - 12;
      if (!this.dragging) this.omega *= 0.97;
      if (!this.dragging) this.drumAngle += this.omega * dt;
      for (const b of this.balls) {
        b.vy += 1100 * dt;
        b.x += b.vx * dt; b.y += b.vy * dt;
        const dx = b.x - cx, dy = b.y - cy, d = Math.hypot(dx, dy) || 1;
        if (d > inner) {
          const nx = dx / d, ny = dy / d;
          b.x = cx + nx * inner; b.y = cy + ny * inner;
          const vn = b.vx * nx + b.vy * ny;
          if (vn > 0) { b.vx -= 1.45 * vn * nx; b.vy -= 1.45 * vn * ny; }
          // 드럼 벽이 공을 끌고 올라가게: 벽의 접선 속도 쪽으로 공 속도를 당긴다
          const tx = -ny, ty = nx, wall = this.omega * inner, vt = b.vx * tx + b.vy * ty;
          const pull = (wall - vt) * 0.35;
          b.vx += pull * tx; b.vy += pull * ty;
        }
      }
      for (let i = 0; i < this.balls.length; i++) {
        for (let j = i + 1; j < this.balls.length; j++) {
          const a = this.balls[i], b = this.balls[j];
          const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
          if (d > 0 && d < 24) {
            const nx = dx / d, ny = dy / d, push = (24 - d) / 2;
            a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
            const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
            if (rel < 0) { const k = -rel * 0.85; a.vx -= k * nx; a.vy -= k * ny; b.vx += k * nx; b.vy += k * ny; }
          }
        }
      }
      if (this.out) {
        // 받침 경사로를 따라 오른쪽 아래 접시로 굴러간다
        const o = this.out, rampY = (x) => this.cy + this.R * 0.82 + (x - this.exitPoint().x) * 0.28;
        o.vy += 900 * dt; o.x += o.vx * dt; o.y += o.vy * dt;
        if (o.x < 560 && o.y > rampY(o.x) - 13) { o.y = rampY(o.x) - 13; o.vy = -Math.abs(o.vy) * 0.25; o.vx += 120 * dt; }
        if (o.x > 548) { o.x = 548; o.vx = -o.vx * 0.3; }
        if (o.y > 440) { o.y = 440; o.vy = -o.vy * 0.35; o.vx *= 0.9; }
      }
    }

    draw() {
      const { ctx, width: W, height: H, cx, cy, R } = this;
      const dark = isDark();
      const line = dark ? "#4a505d" : "#d9dce3";
      ctx.clearRect(0, 0, W, H);
      // 받침: 얇은 다리 두 개와 바닥 선
      ctx.strokeStyle = line; ctx.lineWidth = 8; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(cx - 70, cy + R + 18); ctx.lineTo(cx, cy); ctx.lineTo(cx + 70, cy + R + 18); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx - 110, cy + R + 22); ctx.lineTo(cx + 110, cy + R + 22); ctx.stroke();
      // 경사로와 접시
      const ex = this.exitPoint();
      ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(ex.x - 6, ex.y + 2); ctx.lineTo(560, ex.y + (560 - ex.x) * 0.28 + 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(470, 456); ctx.lineTo(570, 456); ctx.stroke();
      // 드럼: 속이 보이지 않는 불투명한 판(구슬은 그리지 않고 물리 계산만 한다)
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(this.drumAngle);
      ctx.beginPath();
      for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + TAU / 16; ctx[i ? "lineTo" : "moveTo"](Math.cos(a) * R, Math.sin(a) * R); }
      ctx.closePath();
      ctx.shadowColor = "rgba(0,0,0,.10)"; ctx.shadowBlur = 20;
      ctx.fillStyle = dark ? "#2e323c" : "#ffffff";
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = 6; ctx.lineJoin = "round"; ctx.strokeStyle = "#c7ceea"; ctx.stroke();
      // 속이 안 보여도 돌아가는 게 보이도록 면 무늬를 옅게 그린다
      for (let i = 0; i < 8; i += 2) { const a = (i / 8) * TAU + TAU / 16; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * R * 0.9, Math.sin(a) * R * 0.9); ctx.strokeStyle = line; ctx.lineWidth = 2; ctx.stroke(); }
      ctx.restore();
      // 손잡이
      const hx = cx + Math.cos(this.drumAngle) * (R * 0.75), hy = cy + Math.sin(this.drumAngle) * (R * 0.75);
      ctx.strokeStyle = dark ? "#8a90a0" : "#9aa0ad"; ctx.lineWidth = 8; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(hx, hy); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, 10, 0, TAU); ctx.fillStyle = dark ? "#8a90a0" : "#9aa0ad"; ctx.fill();
      ctx.beginPath(); ctx.arc(hx, hy, 17, 0, TAU); ctx.fillStyle = this.dragging ? "#ffdac1" : (dark ? "#3a3f4b" : "#eef0f4"); ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = this.dragging ? "#ffb38a" : line; ctx.stroke();
      if (this.dragging && this.progress > 0) {
        ctx.beginPath(); ctx.arc(cx, cy, R + 18, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, this.progress / TAU));
        ctx.strokeStyle = "#a8d8ea"; ctx.lineWidth = 5; ctx.stroke();
      }
      if (this.out) {
        drawBall(ctx, this.out.x, this.out.y, 13, this.out.color);
        ctx.fillStyle = dark ? "#e8eaee" : "#2d2f36"; ctx.font = "700 20px sans-serif"; ctx.textAlign = "center";
        ctx.fillText(fitText(ctx, this.out.name, 200), Math.min(500, this.out.x), this.out.y - 24);
      }
    }

    loop(now) {
      const dt = Math.min(0.033, (now - this.prev) / 1000);
      this.prev = now;
      for (let i = 0; i < 3; i++) this.physics(dt / 3);
      this.draw();
      this.raf = requestAnimationFrame(this.loop);
    }

    destroy() { cancelAnimationFrame(this.raf); clearTimeout(this.spinTimer); }
  }

  /** 캡슐 한 개. open(0~1)이 커질수록 윗반쪽이 떨어져 나간다. */
  function drawCapsule(ctx, x, y, r, color, angle, open = 0) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    const half = (from, to, fill) => {
      ctx.beginPath(); ctx.arc(0, 0, r, from, to); ctx.closePath();
      ctx.fillStyle = fill; ctx.fill();
      ctx.lineWidth = 1.5; ctx.strokeStyle = "rgba(0,0,0,.2)"; ctx.stroke();
    };
    half(0, Math.PI, "#f6f7fb"); // 아랫반쪽
    ctx.save();
    if (open) { ctx.translate(-open * r * 0.9, -open * r * 1.4); ctx.rotate(-open * 0.7); }
    half(Math.PI, TAU, color); // 윗반쪽
    ctx.restore();
    if (!open) {
      ctx.beginPath(); ctx.arc(-r * 0.35, -r * 0.4, r * 0.22, 0, TAU);
      ctx.fillStyle = "rgba(255,255,255,.65)"; ctx.fill();
    }
    ctx.restore();
  }

  class Capsule {
    constructor(stage, ui) {
      this.ui = ui;
      Object.assign(this, makeCanvas(stage, 620, 470));
      this.cx = 310; this.cy = 165; this.R = 135;
      this.balls = []; this.entries = []; this.out = null;
      this.knob = 0; this.stir = false; this.timers = [];
      this.noButton = true; // START 버튼 없이 레버를 눌러 진행
      this.pulling = false;
      this.help = "레버를 누르면 캡슐이 하나 나옵니다. 나온 캡슐을 눌러서 열어 보세요.";
      this.canvas.addEventListener("pointerdown", (e) => {
        const p = pointerPos(this.canvas, this.width, e);
        const o = this.out;
        if (o && o.state === "waiting" && Math.hypot(p.x - o.x, p.y - o.y) < 46) { this.open(); return; }
        if (Math.hypot(p.x - 250, p.y - 372) < 50) this.pull();
      });
      this.loop = this.loop.bind(this);
      this.prev = performance.now();
      this.raf = requestAnimationFrame(this.loop);
    }

    setEntries(entries) {
      this.entries = entries;
      const total = entries.reduce((s, e) => s + e.weight, 0);
      const count = Math.min(40, Math.max(8, total));
      this.balls = Array.from({ length: count }, (_, i) => {
        const a = randomFloat() * TAU, d = randomFloat() * (this.R - 30);
        const idx = entries.length ? pickIndexByWeight(entries, (i + 0.5) / count) : 0;
        return { x: this.cx + Math.cos(a) * d, y: this.cy + Math.sin(a) * d, vx: 0, vy: 0, ang: randomFloat() * TAU, color: colorFor(idx) };
      });
      this.settle();
      this.out = null;
    }

    /** 레버를 눌러 앱에 추첨을 요청한다. 진행 중이면 무시. */
    pull() {
      if (this.pulling) return;
      this.pulling = true;
      this.ui.requestDraw((winner) => this.start(winner)).finally(() => { this.pulling = false; });
    }

    later(fn, ms) { this.timers.push(setTimeout(fn, ms)); }

    /** 캡슐을 섞고 하나 내보낸 뒤, 사용자가 열면(자동은 저절로) 당첨 이름으로 끝나는 Promise. */
    start(winner, { auto = false } = {}) {
      return new Promise((resolve) => {
        this.finish = resolve; this.winner = winner; this.auto = auto; this.out = null;
        if (this.balls.length) this.balls.pop();
        this.ui.status("캡슐을 뽑는 중…");
        // 레버는 초당 반 바퀴 남짓(4 rad/s)으로 정확히 한 바퀴만 돈다
        this.stir = true;
        this.knobFrom = this.knob % TAU;
        this.knobT0 = performance.now();
        this.knobDur = (TAU / 4) * 1000;
        const until = this.knobT0 + this.knobDur;
        const spin = () => {
          if (performance.now() < until) { this.ui.tick(); this.later(spin, 90); return; }
          this.stir = false;
          this.knob = this.knobFrom + TAU;
          this.drop();
        };
        spin();
      });
    }

    autoStart(winner) { return this.start(winner, { auto: true }); }

    drop() {
      const idx = this.entries.findIndex((e) => e.name === this.winner.name);
      this.out = { x: 410, y: 380, vy: -140, ang: -0.35, color: colorFor(Math.max(0, idx)), name: this.winner.name, state: "falling", open: 0 };
    }

    open() {
      const o = this.out;
      if (!o || o.state !== "waiting") return;
      o.state = "opening"; o.t0 = performance.now();
      this.ui.tick();
      this.later(() => this.finish(o.name), 1900);
    }

    /** 통 안 캡슐을 바닥에 가라앉힌다. 처음 한 번만 돌리고, 이후엔 움직이지 않는다. */
    settle() {
      for (let i = 0; i < 240; i++) this.stepBalls(1 / 120);
      for (const b of this.balls) { b.vx = 0; b.vy = 0; }
    }

    stepBalls(dt) {
      const { cx, cy } = this;
      const inner = this.R - 14;
      for (const b of this.balls) {
        b.vy += 1100 * dt;
        b.x += b.vx * dt; b.y += b.vy * dt; 
        const dx = b.x - cx, dy = b.y - cy, d = Math.hypot(dx, dy) || 1;
        if (d > inner) {
          const nx = dx / d, ny = dy / d;
          b.x = cx + nx * inner; b.y = cy + ny * inner;
          const vn = b.vx * nx + b.vy * ny;
          if (vn > 0) { b.vx -= 1.5 * vn * nx; b.vy -= 1.5 * vn * ny; }
        }
      }
      for (let i = 0; i < this.balls.length; i++) {
        for (let j = i + 1; j < this.balls.length; j++) {
          const a = this.balls[i], b = this.balls[j];
          const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
          if (d > 0 && d < 28) {
            const nx = dx / d, ny = dy / d, push = (28 - d) / 2;
            a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
            const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
            if (rel < 0) { const k = -rel * 0.8; a.vx -= k * nx; a.vy -= k * ny; b.vx += k * nx; b.vy += k * ny; }
          }
        }
      }
    }

    physics(dt) {
      if (this.stir) this.knob = this.knobFrom + TAU * Math.min(1, (performance.now() - this.knobT0) / this.knobDur);
      const o = this.out;
      if (o && o.state === "falling") {
        o.vy += 1500 * dt; o.y += o.vy * dt;
        if (o.y > 412) {
          o.y = 412; o.vy = -o.vy * 0.38;
          if (Math.abs(o.vy) < 60) {
            o.vy = 0; o.state = "waiting"; o.ang = -0.2;
            // 이 캡슐에만 걸리는 타이머(앞 판의 늦은 타이머가 다음 캡슐을 미리 열지 않게)
            const openThis = () => { if (this.out === o) this.open(); };
            if (this.auto) this.later(openThis, 700);
            else { this.ui.status("캡슐을 눌러서 열어 보세요"); this.later(openThis, 8000); }
          }
        }
      }
    }

    draw() {
      const { ctx, width: W, height: H, cx, cy, R } = this;
      const dark = isDark();
      const line = dark ? "#4a505d" : "#d9dce3";
      ctx.clearRect(0, 0, W, H);
      // 몸통
      const body = dark ? "#3a3f4b" : "#ffdac1";
      ctx.fillStyle = body;
      ctx.beginPath(); ctx.roundRect(170, 292, 280, 164, 26); ctx.fill();
      ctx.lineWidth = 4; ctx.strokeStyle = line; ctx.stroke();
      // 투명 통과 안의 캡슐
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU);
      ctx.fillStyle = dark ? "rgba(255,255,255,.06)" : "rgba(168,216,234,.2)"; ctx.fill();
      for (const b of this.balls) drawCapsule(ctx, b.x, b.y, 14, b.color, b.ang);
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU);
      ctx.lineWidth = 6; ctx.strokeStyle = dark ? "#8a90a0" : "#c7ceea"; ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, R - 14, Math.PI * 1.1, Math.PI * 1.35);
      ctx.lineWidth = 7; ctx.lineCap = "round"; ctx.strokeStyle = "rgba(255,255,255,.55)"; ctx.stroke();
      // 노브
      const kx = 250, ky = 372;
      ctx.beginPath(); ctx.arc(kx, ky, 40, 0, TAU);
      ctx.fillStyle = dark ? "#2e323c" : "#fff"; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = line; ctx.stroke();
      ctx.save(); ctx.translate(kx, ky); ctx.rotate(this.knob);
      ctx.beginPath(); ctx.moveTo(-28, 0); ctx.lineTo(28, 0);
      ctx.lineWidth = 12; ctx.lineCap = "round"; ctx.strokeStyle = "#ffb38a"; ctx.stroke();
      ctx.restore();
      // 배출구
      ctx.fillStyle = dark ? "#23262e" : "#7a6a66";
      ctx.beginPath(); ctx.roundRect(370, 366, 80, 80, 14); ctx.fill();
      const o = this.out;
      if (o) {
        let p = 0;
        if (o.state === "opening") p = easeOutCubic(Math.min(1, (performance.now() - o.t0) / 600));
        drawCapsule(ctx, o.x, o.y, 26, o.color, o.ang * (1 - p), p);
        if (p > 0) {
          ctx.globalAlpha = p;
          ctx.fillStyle = dark ? "#e8eaee" : "#2d2f36"; ctx.font = "700 24px sans-serif"; ctx.textAlign = "center";
          ctx.fillText(fitText(ctx, o.name, 200), o.x, o.y - 48);
          ctx.globalAlpha = 1;
        }
      }
    }

    loop(now) {
      const dt = Math.min(0.033, (now - this.prev) / 1000);
      this.prev = now;
      for (let i = 0; i < 3; i++) this.physics(dt / 3);
      this.draw();
      this.raf = requestAnimationFrame(this.loop);
    }

    destroy() { cancelAnimationFrame(this.raf); this.timers.forEach(clearTimeout); }
  }

  function pickIndexByWeight(entries, fraction) {
    const total = entries.reduce((s, e) => s + e.weight, 0);
    let point = fraction * total;
    for (let i = 0; i < entries.length; i++) { point -= entries[i].weight; if (point < 0) return i; }
    return entries.length - 1;
  }

  function drawBall(ctx, x, y, r, color) {
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.2, x, y, r);
    g.addColorStop(0, "#fff"); g.addColorStop(0.45, color); g.addColorStop(1, "rgba(0,0,0,.18)");
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = g; ctx.fill();
  }

  root.DrawEngines = { Wheel, Slot, Garapon, Capsule, makeCanvas, pointerPos, colorFor, fitText, drawBall };
})(window);
