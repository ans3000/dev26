/*
 * 코인 토스 · 주사위 화면. 뽑기 명단과 상관없이 혼자 동작한다.
 *   코인: CSS 3D(앞·뒷면 + 두께 층)를 자바스크립트로 띄우고 돌린다. 결과는 먼저 정하고 그 면으로 내려앉는 연출.
 *   주사위: 캔버스에 다면체를 직접 그린다(정사영 + 면 음영). 결과 면을 먼저 뽑고, 그 면이 위로 오는 회전으로 굴러가 멈춘다.
 */
(function () {
  "use strict";
  const { el, $, $$, store, toast, randomInt, randomFloat } = Common;
  const D = DiceCore;
  const SAVE_KEY = "dice-v1";
  const TAU = Math.PI * 2;
  const MAX_DICE = 6;
  const saved = store.get(SAVE_KEY, {});
  const state = {
    mode: location.hash === "#dice" ? "dice" : location.hash === "#coin" ? "coin" : saved.mode || "coin",
    coinLog: Array.isArray(saved.coinLog) ? saved.coinLog : [], // "front" | "back", 최근 것이 앞
    pool: Array.isArray(saved.pool) ? saved.pool.filter((k) => D.TYPES[k]).slice(0, MAX_DICE) : ["d6", "d6"],
    diceLog: Array.isArray(saved.diceLog) ? saved.diceLog : [],
  };
  const save = () => store.set(SAVE_KEY, { mode: state.mode, coinLog: state.coinLog.slice(0, 200), pool: state.pool, diceLog: state.diceLog.slice(0, 30) });
  const easeOutCubic = (t) => 1 - (1 - t) ** 3;
  const clamp01 = (t) => Math.max(0, Math.min(1, t));
  const mod = (n, m) => ((n % m) + m) % m;

  // ---------- 탭 ----------
  function setMode(mode) {
    state.mode = mode;
    $$("#modeTabs button").forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
    $("#coinPanel").classList.toggle("hidden", mode !== "coin");
    $("#dicePanel").classList.toggle("hidden", mode !== "dice");
    history.replaceState(null, "", `#${mode}`);
    save();
    if (mode === "dice") tray.draw();
  }

  // ================= 코인 =================
  const COIN_FACE = { front: "앞", back: "뒤" }; // 앞 = 로도스 아일랜드, 뒤 = 다이아
  const RIM_LAYERS = 14;     // 두께를 얇은 원판 여러 장으로 쌓아 옆면처럼 보이게
  const THICK = 14;          // px
  const coin = {
    angle: 0, tossing: false,
    build() {
      const box = $("#coinBtn");
      for (let i = 0; i < RIM_LAYERS; i++) {
        const z = -THICK / 2 + (i * THICK) / (RIM_LAYERS - 1);
        box.prepend(el("span", { class: `coin-rim${i % 2 ? " alt" : ""}`, style: `transform: translateZ(${z.toFixed(2)}px)` }));
      }
      this.set(0, 0, 0);
    },
    /** y(위로 뜬 높이 px) · 뒤집힌 각도 · 살짝 기운 각도를 한 번에 적용하고 그림자를 맞춘다. */
    set(y, angle, tiltZ) {
      $("#coinBtn").style.transform = `translateY(${-y}px) rotateX(${angle}deg) rotateZ(${tiltZ}deg)`;
      const k = 1 - Math.min(0.6, y / 400);
      $("#coinShadow").style.transform = `scale(${k})`;
      $("#coinShadow").style.opacity = String(0.35 + 0.65 * k);
    },
    toss() {
      if (this.tossing) return;
      this.tossing = true;
      $("#tossBtn").disabled = true;
      const result = randomInt(2) ? "back" : "front";
      const turns = 4 + randomInt(3);
      const from = this.angle;
      // 몇 바퀴 돌고 결과 면(앞 0° = 로도스 아일랜드, 뒤 180° = 다이아)으로 끝나게
      const to = from - mod(from, 360) + turns * 360 + (result === "back" ? 180 : 0);
      const height = 140 + randomFloat() * 30, flight = 1500, settle = 450; // 칸 위로 넘치지 않을 만큼
      const tiltDir = randomFloat() < 0.5 ? -1 : 1;
      $("#tossResult").textContent = "…";
      $("#tossResult").classList.remove("pop");
      const t0 = performance.now();
      const frame = (now) => {
        const ms = now - t0;
        if (ms < flight) {
          const t = ms / flight;
          const y = height * 4 * t * (1 - t); // 포물선
          const spin = 1 - (1 - t) ** 1.6;    // 처음엔 빠르게, 잡힐 무렵 천천히
          this.set(y, from + (to - from) * spin, tiltDir * 10 * Math.sin(t * Math.PI));
        } else if (ms < flight + settle) {
          // 떨어진 뒤 살짝 튀고 흔들리다 멈춘다
          const t = (ms - flight) / settle;
          const decay = (1 - t) ** 2;
          this.set(Math.abs(Math.sin(t * Math.PI * 2)) * 14 * decay, to + Math.sin(t * Math.PI * 3) * 16 * decay, 0);
        } else {
          this.set(0, to, 0);
          this.angle = to;
          this.tossing = false;
          $("#tossBtn").disabled = false;
          state.coinLog.unshift(result);
          save();
          renderCoin(true);
          return;
        }
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    },
  };

  function renderCoin(justTossed = false) {
    const log = state.coinLog;
    const front = log.filter((r) => r === "front").length;
    const back = log.length - front;
    if (justTossed && log.length) {
      const res = $("#tossResult");
      res.replaceChildren(el("b", {}, COIN_FACE[log[0]]));
      void res.offsetWidth; // 애니메이션 다시 시작
      res.classList.add("pop");
    }
    $("#tossCount").textContent = log.length
      ? `${log.length}번 · 앞 ${front} (${Math.round((front / log.length) * 100)}%) · 뒤 ${back} (${Math.round((back / log.length) * 100)}%)`
      : "아직 기록이 없습니다.";
    $("#tossHistory").replaceChildren(...log.slice(0, 40).map((r) => el("li", { class: r, title: COIN_FACE[r] }, r === "front" ? "앞" : "뒤")));
  }

  // ================= 주사위 =================
  const W = 760, H = 420;
  const LIGHT = D.norm([-0.45, 0.6, 0.85]);
  const HALF = D.norm([LIGHT[0], LIGHT[1], LIGHT[2] + 1]); // 하이라이트용(보는 방향 +z와 빛의 중간)

  function hexRgb(hex) { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }

  const tray = {
    dice: [], rolling: false, raf: 0,
    init() {
      const canvas = document.createElement("canvas");
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = W * dpr; canvas.height = H * dpr;
      canvas.style.aspectRatio = `${W} / ${H}`;
      canvas.setAttribute("aria-label", "주사위 판 (누르면 굴립니다)");
      this.ctx = canvas.getContext("2d");
      this.ctx.scale(dpr, dpr);
      canvas.addEventListener("click", () => roll());
      $("#diceTray").replaceChildren(canvas);
      this.layoutIdle();
    },
    /** 주사위 수에 맞춰 판 위 자리를 나눈다(3개까지 한 줄, 그 이상은 두 줄). */
    slots(n) {
      const cols = n <= 3 ? n : Math.ceil(n / 2), rows = n <= 3 ? 1 : 2;
      const out = [];
      for (let i = 0; i < n; i++) {
        const r = Math.floor(i / cols), inRow = r === rows - 1 ? n - cols * (rows - 1) : cols, c = i - r * cols;
        out.push([(W / (inRow + 1)) * (c + 1) + (randomFloat() - 0.5) * 30, (H / (rows + 1)) * (r + 1) + (randomFloat() - 0.5) * 24]);
      }
      return out;
    },
    radius(type) { return (this.dice.length > 3 ? 56 : 66) * D.TYPES[type].size; },
    /** 굴리기 전: 고른 주사위를 판 위에 가만히 놓아 보여 준다(결과 아님). */
    layoutIdle() {
      const slots = this.slots(state.pool.length);
      this.dice = state.pool.map((type, i) => {
        const solid = D.solid(type);
        const face = solid.picks[solid.picks.length - 1];
        const rot = D.faceUpRotation(face, (randomFloat() - 0.5) * 0.8, 0.45);
        return { type, solid, face, target: rot, axis: [1, 0, 0], spin: 0, start: slots[i], end: slots[i], delay: 0, dur: 1, bounces: 0, idle: true };
      });
      this.t0 = performance.now() - 10;
      this.draw();
    },
    roll() {
      const slots = this.slots(state.pool.length);
      this.dice = state.pool.map((type, i) => {
        const solid = D.solid(type);
        const face = solid.picks[randomInt(solid.picks.length)]; // 면(d4는 꼭짓점)마다 같은 확률
        const fromLeft = randomFloat() < 0.5;
        return {
          type, solid, face,
          target: D.faceUpRotation(face, (randomFloat() - 0.5) * 0.9, 0.3 + randomFloat() * 0.15),
          axis: D.norm([randomFloat() - 0.5, randomFloat() - 0.5, randomFloat() - 0.5]),
          spin: (3 + randomFloat() * 3) * TAU,
          start: [fromLeft ? -90 : W + 90, H * (0.2 + randomFloat() * 0.6)],
          end: slots[i],
          delay: i * 90, dur: 1400 + randomFloat() * 500, bounces: 2 + randomInt(2),
        };
      });
      this.rolling = true;
      this.t0 = performance.now();
      const frame = () => {
        this.draw();
        const done = this.dice.every((d) => performance.now() - this.t0 >= d.delay + d.dur);
        if (done) { this.rolling = false; this.draw(); onRolled(this.dice); return; }
        this.raf = requestAnimationFrame(frame);
      };
      cancelAnimationFrame(this.raf);
      this.raf = requestAnimationFrame(frame);
    },
    draw() {
      const { ctx } = this;
      if (!ctx) return;
      // 판: 짙은 초록 펠트 + 가장자리 나무 테
      const g = ctx.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, W * 0.65);
      g.addColorStop(0, "#2f7a5f"); g.addColorStop(1, "#173f31");
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = "rgba(0,0,0,.35)"; ctx.lineWidth = 10; ctx.strokeRect(5, 5, W - 10, H - 10);
      if (!this.dice.length) {
        ctx.fillStyle = "rgba(255,255,255,.75)"; ctx.font = "600 18px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText("위에서 주사위를 골라 넣으세요 (최대 6개)", W / 2, H / 2);
        return;
      }
      const now = performance.now();
      const frames = this.dice.map((d) => {
        const t = clamp01((now - this.t0 - d.delay) / d.dur);
        const e = easeOutCubic(t);
        const x = d.start[0] + (d.end[0] - d.start[0]) * e;
        const y = d.start[1] + (d.end[1] - d.start[1]) * e - Math.sin(Math.PI * e) * 30;
        const h = d.bounces ? Math.abs(Math.sin(Math.PI * d.bounces * e)) * (1 - e) ** 1.4 : 0; // 위로 튀는 높이(0~1)
        const rot = d.spin ? D.mul(d.target, D.axisAngle(d.axis, d.spin * (1 - e))) : d.target;
        return { d, x, y, h, rot, R: this.radius(d.type) * (1 + h * 0.35) };
      });
      // 그림자 먼저(높이 뜰수록 멀리·옅게), 그다음 낮은 것부터 주사위
      for (const f of frames) {
        const sx = f.x + 8 + f.h * 30, sy = f.y + 12 + f.h * 40, r = f.R * 0.95;
        const sg = ctx.createRadialGradient(sx, sy, r * 0.2, sx, sy, r);
        sg.addColorStop(0, `rgba(0,0,0,${0.45 * (1 - f.h * 0.6)})`); sg.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(sx, sy, r, 0, TAU); ctx.fill();
      }
      frames.sort((a, b) => a.h - b.h).forEach((f) => drawDie(ctx, f));
    },
  };

  /**
   * 면 위 글자 하나. 글자의 오른쪽(rw)·위(uw) 방향을 화면에 투영해 그대로 변환으로 쓴다(정사영이라 정확).
   * at·rw·uw는 회전된 주사위 좌표, (x, y)는 화면 중심, R은 반지름(px).
   */
  function drawLabel(ctx, text, at, rw, uw, px, x, y, R, ink, dotted) {
    ctx.save();
    ctx.transform(rw[0], -rw[1], -uw[0], uw[1], x + at[0] * R, y - at[1] * R);
    ctx.font = `800 ${px.toFixed(1)}px system-ui, sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = ink;
    ctx.fillText(text, 0, px * 0.04);
    if (dotted) {
      const w = ctx.measureText(text).width;
      ctx.beginPath(); ctx.arc(w / 2 + px * 0.13, px * 0.3, Math.max(1.2, px * 0.075), 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  /** 다면체 하나: 보이는 면(+z 쪽)만 음영으로 칠하고, 각 면에 숫자를 그 면 기울기대로 찍는다. */
  function drawDie(ctx, { d, x, y, rot, R }) {
    const { solid } = d;
    const base = hexRgb(D.TYPES[d.type].color), ink = D.TYPES[d.type].ink;
    const pts = solid.verts.map((v) => D.apply(rot, v));
    const scr = (p) => [x + p[0] * R, y - p[1] * R];
    ctx.lineJoin = "round";
    for (const face of solid.faces) {
      const n = D.apply(rot, face.normal);
      if (n[2] <= 0.001) continue; // 뒤를 보는 면은 안 보인다(볼록이라 이것만으로 충분)
      const diff = Math.max(0, D.dot(n, LIGHT)), spec = Math.max(0, D.dot(n, HALF)) ** 24;
      const shade = 0.42 + 0.58 * diff;
      const [r, g, b] = base.map((c) => Math.min(255, Math.round(c * shade + 255 * spec * 0.45)));
      ctx.beginPath();
      face.idx.forEach((i, k) => { const [sx, sy] = scr(pts[i]); if (k) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy); });
      ctx.closePath();
      ctx.fillStyle = `rgb(${r},${g},${b})`; ctx.fill();
      ctx.strokeStyle = "rgba(20,24,36,.45)"; ctx.lineWidth = 1.4; ctx.stroke();
      const alpha = clamp01((n[2] - 0.12) / 0.35);
      if (!alpha) continue;
      ctx.globalAlpha = alpha;
      if (d.type === "d4") {
        // d4: 면의 세 모서리에 그 꼭짓점 숫자를, 글자 윗부분이 꼭짓점을 향하게 적는다(위 꼭짓점 숫자가 결과)
        const c = D.apply(rot, face.center);
        for (const vi of face.idx) {
          const v = pts[vi], toV = [v[0] - c[0], v[1] - c[1], v[2] - c[2]];
          const k = D.dot(toV, n);
          const up = D.norm([toV[0] - n[0] * k, toV[1] - n[1] * k, toV[2] - n[2] * k]);
          const at = [c[0] + toV[0] * 0.56, c[1] + toV[1] * 0.56, c[2] + toV[2] * 0.56];
          drawLabel(ctx, String(solid.picks[vi].label), at, D.cross(up, n), up, face.inr * R * 0.62, x, y, R, ink, false);
        }
      } else {
        const label = face.label;
        const px = face.inr * R * (label.length > 1 ? 0.78 : d.type === "d6" ? 0.95 : 1.02);
        // 6과 9는 뒤집혀도 헷갈리지 않게 점을 찍는다(6. 9.) — 숫자만 쓰는 d6는 빼고
        const dotted = (label === "6" || label === "9") && d.type !== "d6";
        drawLabel(ctx, label, D.apply(rot, face.center), D.apply(rot, face.right), D.apply(rot, face.up), px, x, y, R, ink, dotted);
      }
      ctx.globalAlpha = 1;
    }
  }

  // ---------- 주사위 화면 ----------
  const dieVars = (key) => `--die:${D.TYPES[key].color};--ink:${D.TYPES[key].ink}`;
  function renderPicker() {
    $("#dicePicker").replaceChildren(...D.TYPE_ORDER.map((key) => {
      const t = D.TYPES[key];
      return el("button", { class: "die-btn", type: "button", style: `--die:${t.color}`, title: `${t.name} 추가`, onclick: () => addDie(key) },
        el("b", {}, t.short || t.name), el("small", {}, t.title));
    }));
  }
  function renderPool() {
    $("#poolCount").textContent = `${state.pool.length} / ${MAX_DICE}`;
    $("#dicePool").replaceChildren(...(state.pool.length ? state.pool.map((key, i) => el("li", {},
      el("button", { type: "button", style: dieVars(key), title: "빼기", onclick: () => removeDie(i) }, D.TYPES[key].short || D.TYPES[key].name, " ×")))
      : [el("li", { class: "muted" }, "비어 있음")]));
    $("#rollBtn").disabled = !state.pool.length || tray.rolling;
    $$(".die-btn").forEach((b) => { b.disabled = state.pool.length >= MAX_DICE || tray.rolling; });
  }
  function addDie(key) {
    if (tray.rolling) return;
    if (state.pool.length >= MAX_DICE) { toast(`한 번에 ${MAX_DICE}개까지 굴릴 수 있어요`); return; }
    state.pool.push(key); afterPoolChange();
  }
  function removeDie(i) { if (tray.rolling) return; state.pool.splice(i, 1); afterPoolChange(); }
  function afterPoolChange() { save(); renderPool(); $("#diceResult").replaceChildren(); tray.layoutIdle(); }

  function roll() {
    if (tray.rolling) return;
    if (!state.pool.length) { toast("주사위를 먼저 골라 주세요"); return; }
    $("#diceResult").replaceChildren(el("span", { class: "muted" }, "데구르르…"));
    tray.roll();
    renderPool();
  }

  function onRolled(dice) {
    const rolls = dice.map((d) => ({ type: d.type, value: d.face.value, label: d.face.label }));
    const { total, percentile } = D.summarize(rolls);
    $("#diceResult").replaceChildren(...[ // replaceChildren은 null을 글자 "null"로 넣어서 걸러 낸다
      el("ul", { class: "dice-chips" }, rolls.map((r) => el("li", { style: dieVars(r.type) },
        el("small", {}, D.TYPES[r.type].short || D.TYPES[r.type].name), el("b", {}, r.label)))),
      rolls.length > 1 ? el("p", { class: "dice-total" }, "합계 ", el("b", {}, total)) : null,
      percentile !== null ? el("p", { class: "dice-total" }, "백분위 (d10 두 개) ", el("b", {}, percentile)) : null].filter(Boolean));
    state.diceLog.unshift({ time: new Date().toLocaleTimeString(), text: rolls.map((r) => `${D.TYPES[r.type].short || D.TYPES[r.type].name} ${r.label}`).join(" · ") + (rolls.length > 1 ? ` = ${total}` : "") });
    save();
    renderDiceLog();
    renderPool();
  }
  function renderDiceLog() {
    $("#diceHistory").replaceChildren(...(state.diceLog.length
      ? state.diceLog.slice(0, 30).map((h) => el("li", {}, el("span", { class: "muted" }, h.time), " ", h.text))
      : [el("li", { class: "muted" }, "아직 기록이 없습니다.")]));
  }

  // ---------- 시작 ----------
  function bind() {
    $$("#modeTabs button").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));
    window.addEventListener("hashchange", () => { if (location.hash === "#coin" || location.hash === "#dice") setMode(location.hash.slice(1)); });
    $("#coinBtn").addEventListener("click", () => coin.toss());
    $("#tossBtn").addEventListener("click", () => coin.toss());
    $("#tossReset").addEventListener("click", () => {
      if (!state.coinLog.length || !confirm("코인 기록을 지울까요?")) return;
      state.coinLog = []; save(); renderCoin(); $("#tossResult").textContent = "동전을 누르거나 '던지기'를 누르세요.";
    });
    $("#rollBtn").addEventListener("click", roll);
    $("#poolClear").addEventListener("click", () => { if (tray.rolling) return; state.pool = []; afterPoolChange(); });
  }

  coin.build();
  renderCoin();
  renderPicker();
  tray.init();
  renderPool();
  renderDiceLog();
  bind();
  setMode(state.mode);
})();
