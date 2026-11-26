/*
 * 사다리타기 · 제비뽑기 (추첨 페이지의 두 탭).
 * 둘 다 앱이 미리 당첨자를 뽑지 않고(selfDecides) 엔진이 스스로 결과를 정해 돌려준다.
 *   사다리: START → 위쪽 이름을 눌러 한 명씩 타거나(자동이면 모두 차례로) → { name, names, pairs }
 *   제비:   리스트 항목이 제비 내용(추첨공 수 = 장 수). 하나 골라 연다 → { name(내용), lot(번호), lose }
 */
(function (root) {
  "use strict";
  const { el, store, randomFloat, shuffle } = root.Common;
  const DE = root.DrawEngines || {};
  const LOSE = "꽝";
  const MAX_LADDER = 20;
  const MAX_LOTS = 200;  // 제비 카드가 너무 많으면 화면이 느려진다 // 넘으면 세로줄이 너무 촘촘해 이름을 못 읽는다
  const LEVELS = 12;     // 가로줄을 놓을 수 있는 층 수
  const clampInt = (v, min, max, fallback) => Math.max(min, Math.min(max, Math.floor(Number(v) || fallback)));
  const isDark = () => document.documentElement.dataset.theme === "dark" ||
    (!document.documentElement.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches);

  // ---------- 순수 계산(테스트 대상) ----------
  /**
   * 층마다 이웃한 세로줄 c와 c+1을 잇는 가로줄 목록. 같은 층에서 가로줄이 붙어 있으면 갈림길이 생겨서 막는다.
   * 이웃한 두 줄 사이에 가로줄이 하나도 없으면 그 둘은 영영 안 섞이므로 하나는 꼭 놓는다.
   */
  function makeRungs(cols, levels = LEVELS, rng = randomFloat) {
    const rows = Array.from({ length: levels }, () => new Set());
    for (const row of rows) for (let c = 0; c < cols - 1; c++) if (!row.has(c - 1) && rng() < 0.45) row.add(c);
    for (let c = 0; c < cols - 1; c++) {
      if (rows.some((row) => row.has(c))) continue;
      const free = rows.filter((row) => !row.has(c - 1) && !row.has(c + 1));
      if (free.length) free[Math.floor(rng() * free.length)].add(c);
    }
    return rows.map((row) => [...row].sort((a, b) => a - b));
  }

  /** start 줄에서 내려가며 가로줄을 만나면 옆으로 건넌다. points는 [세로줄, 높이칸] (높이칸 0=위, levels+1=아래). */
  function tracePath(rungs, start) {
    let c = start;
    const points = [[c, 0]];
    rungs.forEach((row, l) => {
      if (row.includes(c)) { points.push([c, l + 1], [c + 1, l + 1]); c += 1; }
      else if (row.includes(c - 1)) { points.push([c, l + 1], [c - 1, l + 1]); c -= 1; }
    });
    points.push([c, rungs.length + 1]);
    return { end: c, points };
  }

  // ---------- 사다리타기 ----------
  class Ladder {
    constructor(stage, ui) {
      this.ui = ui;
      Object.assign(this, DE.makeCanvas(stage, 840, 520));
      const saved = store.get("ladder-settings", {});
      this.winCount = clampInt(saved.winCount, 1, MAX_LADDER - 1, 1);
      this.selfDecides = true;
      this.autoNoCount = true; // 자동은 되지만 횟수는 없다(한 판에 모두가 타므로)
      this.help = `참가자마다 세로줄 하나(최대 ${MAX_LADDER}명). START 후 위쪽 이름을 누르면 사다리를 타고 내려가 아래 결과를 엽니다. '자동'을 켜면 START 한 번으로 모두 차례로 탑니다.`;
      this.entries = [];
      this.people = [];
      this.traces = [];
      this.running = false;
      this.canvas.addEventListener("pointerdown", (e) => this.onPointer(e));
      this.loop = this.loop.bind(this);
      this.prev = performance.now();
      this.raf = requestAnimationFrame(this.loop);
    }

    options() {
      const input = el("input", { type: "number", min: "1", max: String(MAX_LADDER - 1), value: String(this.winCount), style: "width:56px", "aria-label": "당첨 개수" });
      input.addEventListener("change", () => {
        this.winCount = clampInt(input.value, 1, MAX_LADDER - 1, 1);
        input.value = this.winCount;
        store.set("ladder-settings", { winCount: this.winCount });
        this.setEntries(this.entries);
      });
      this.optionInputs = [input];
      return [el("label", { class: "inline" }, "당첨 ", input, "개")];
    }

    setEntries(entries) {
      if (this.running) return;
      this.entries = entries;
      this.people = entries.slice(0, MAX_LADDER).map((e) => e.name);
      const n = this.people.length;
      this.rungs = makeRungs(n);
      const wins = Math.min(this.winCount, Math.max(1, n - 1));
      this.labels = shuffle(Array.from({ length: n }, (_, i) => (i < wins ? "당첨" : LOSE)));
      this.traces = [];
      this.revealed = new Set();
      this.ui.status(entries.length > MAX_LADDER ? `사다리는 ${MAX_LADDER}명까지예요 · 앞의 ${MAX_LADDER}명만 탑니다` : "");
    }

    // 좌표
    colX(c) { const n = this.people.length; return n <= 1 ? this.width / 2 : 70 + (c * (this.width - 140)) / (n - 1); }
    get top() { return 70; }
    get bottom() { return this.height - 70; }
    rowY(i) { return this.top + (i * (this.bottom - this.top)) / (LEVELS + 1); }

    start() {
      this.running = true;
      this.auto = false;
      (this.optionInputs || []).forEach((input) => { input.disabled = true; });
      this.ui.status("위쪽 이름을 눌러 사다리를 타세요");
      return new Promise((resolve) => { this.resolve = resolve; });
    }

    /** 자동: 왼쪽부터 한 명씩 차례로 탄다. */
    autoStart() {
      const play = this.start();
      this.auto = true;
      this.ui.status("자동으로 모두 타는 중…");
      this.nextAuto();
      return play;
    }

    nextAuto() {
      const c = this.people.findIndex((_, i) => !this.traces.some((t) => t.col === i));
      if (c >= 0) this.ride(c);
    }

    onPointer(e) {
      if (!this.people.length) return;
      if (!this.running) { this.ui.status("START를 누른 뒤 이름을 고르세요"); return; }
      if (this.auto) return;
      const { x } = DE.pointerPos(this.canvas, this.width, e);
      let best = 0;
      this.people.forEach((_, i) => { if (Math.abs(this.colX(i) - x) < Math.abs(this.colX(best) - x)) best = i; });
      this.ride(best);
    }

    ride(col) {
      if (this.traces.some((t) => t.col === col)) return;
      const { end, points } = tracePath(this.rungs, col);
      const xy = points.map(([c, i]) => [this.colX(c), this.rowY(i)]);
      let length = 0;
      for (let i = 1; i < xy.length; i++) length += Math.hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]);
      this.traces.push({ col, end, xy, length, t: 0, done: false, color: DE.colorFor(col) });
    }

    update(dt) {
      for (const tr of this.traces) {
        if (tr.done) continue;
        tr.t = Math.min(tr.length, tr.t + 520 * dt);
        if (tr.t >= tr.length) {
          tr.done = true;
          this.revealed.add(tr.end);
          this.ui.tick();
          if (this.auto) this.autoTimer = setTimeout(() => this.nextAuto(), 250);
          if (this.traces.length === this.people.length && this.traces.every((t) => t.done)) this.finish();
        }
      }
    }

    finish() {
      this.running = false;
      (this.optionInputs || []).forEach((input) => { input.disabled = false; });
      const pairs = this.people.map((name, i) => [name, this.labels[tracePath(this.rungs, i).end]]);
      const winners = pairs.filter(([, label]) => label !== LOSE).map(([name]) => name);
      this.ui.status(`당첨: ${winners.join(", ") || "없음"}`);
      const resolve = this.resolve;
      setTimeout(() => resolve({ name: winners.join(", ") || "당첨 없음", names: winners, pairs, lose: !winners.length }), 800);
    }

    draw() {
      const { ctx, width: W, height: H } = this;
      const dark = isDark();
      const n = this.people.length;
      ctx.clearRect(0, 0, W, H);
      if (!n) {
        ctx.fillStyle = "#888"; ctx.font = "16px sans-serif"; ctx.textAlign = "center";
        ctx.fillText("리스트를 넣어 주세요", W / 2, H / 2);
        return;
      }
      const line = dark ? "#8fa3c7" : "#45556f";
      ctx.lineCap = "round";
      ctx.strokeStyle = line; ctx.lineWidth = 4;
      for (let c = 0; c < n; c++) { ctx.beginPath(); ctx.moveTo(this.colX(c), this.top); ctx.lineTo(this.colX(c), this.bottom); ctx.stroke(); }
      this.rungs.forEach((row, l) => row.forEach((c) => {
        const y = this.rowY(l + 1);
        ctx.beginPath(); ctx.moveTo(this.colX(c), y); ctx.lineTo(this.colX(c + 1), y); ctx.stroke();
      }));
      // 지나온 길: 사람 색으로 굵게
      for (const tr of this.traces) {
        ctx.strokeStyle = tr.color; ctx.lineWidth = 8;
        ctx.beginPath(); ctx.moveTo(...tr.xy[0]);
        let left = tr.t;
        for (let i = 1; i < tr.xy.length && left > 0; i++) {
          const [x0, y0] = tr.xy[i - 1], [x1, y1] = tr.xy[i];
          const seg = Math.hypot(x1 - x0, y1 - y0);
          const k = Math.min(1, left / (seg || 1));
          ctx.lineTo(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k);
          left -= seg;
        }
        ctx.stroke();
      }
      const boxW = Math.min(90, (W - 40) / n - 4);
      ctx.font = "700 13px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      this.people.forEach((name, c) => {
        const x = this.colX(c);
        const used = this.traces.some((t) => t.col === c);
        ctx.fillStyle = DE.colorFor(c);
        ctx.globalAlpha = this.running && !used ? 1 : 0.85;
        roundRect(ctx, x - boxW / 2, this.top - 46, boxW, 32, 8); ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = "#111"; ctx.fillText(DE.fitText(ctx, name, boxW - 8), x, this.top - 30);
      });
      this.labels.forEach((label, c) => {
        const x = this.colX(c);
        const open = this.revealed.has(c);
        const win = label !== LOSE;
        ctx.fillStyle = open ? (win ? "#f2b705" : (dark ? "#3a3f4b" : "#e3e5ea")) : (dark ? "#2a2f3a" : "#cfd6e2");
        roundRect(ctx, x - boxW / 2, this.bottom + 14, boxW, 32, 8); ctx.fill();
        ctx.fillStyle = open && win ? "#111" : (dark ? "#fff" : "#111");
        ctx.fillText(open ? DE.fitText(ctx, label, boxW - 8) : "?", x, this.bottom + 30);
      });
      ctx.textBaseline = "alphabetic";
    }

    loop(now) {
      const dt = Math.min(0.05, (now - this.prev) / 1000);
      this.prev = now;
      this.update(dt);
      this.draw();
      this.raf = requestAnimationFrame(this.loop);
    }

    destroy() { cancelAnimationFrame(this.raf); clearTimeout(this.autoTimer); }
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  // ---------- 제비뽑기 ----------
  /** 리스트 → 제비 목록. 항목 이름이 제비 내용, 추첨공 수가 그 제비 장 수(최대 MAX_LOTS장). */
  function lotsFromEntries(entries, max = MAX_LOTS) {
    const lots = [];
    for (const e of entries) for (let k = 0; k < e.weight && lots.length < max; k++) lots.push(e.name);
    return lots;
  }

  class Lots {
    constructor(stage, ui) {
      this.stage = stage;
      this.ui = ui;
      this.noButton = true;    // 제비를 직접 눌러 뽑는다
      this.selfDecides = true;
      this.ownsPool = true;    // 리스트는 제비 내용이라 '중복 당첨 방지'·남은 사람 계산을 쓰지 않는다
      this.help = `리스트의 항목이 제비 내용이 됩니다. 추첨공 수가 그 제비의 장 수예요(예: 당첨*1, 꽝*9 → 10장, 최대 ${MAX_LOTS}장). 제비를 눌러 펼치고, '꽝'이 아닌 제비는 당첨으로 칩니다. 섞기를 누르면 모두 접어 다시 섞습니다.`;
      this.key = "";
      this.busy = false;
      this.lots = [];
    }

    options() {
      return [el("button", { class: "btn small", type: "button", onclick: () => this.reset(true) }, "섞기")];
    }

    /** 리스트가 바뀌었을 때만 제비를 새로 만든다(한 장 뽑을 때마다 다시 섞이지 않게). */
    setEntries() {
      const entries = this.ui.allEntries();
      const key = entries.map((e) => `${e.name}*${e.weight}`).join("|");
      if (key !== this.key) { this.key = key; this.reset(false); } else this.updateStatus();
    }

    reset(animate) {
      if (this.busy) return;
      this.lots = shuffle(lotsFromEntries(this.ui.allEntries())).map((label) => ({ label, open: false }));
      this.render(animate);
      this.updateStatus();
    }

    updateStatus() {
      const total = this.ui.allEntries().reduce((s, e) => s + e.weight, 0);
      const left = this.lots.filter((l) => !l.open).length;
      if (!this.lots.length) this.ui.status("리스트에 제비 내용을 넣어 주세요 (예: 당첨*1, 꽝*9)");
      else if (!left) this.ui.status("제비를 다 뽑았어요. 섞기를 눌러 다시 시작하세요");
      else this.ui.status(`제비를 하나 고르세요 · 남은 제비 ${left}/${this.lots.length}장${total > MAX_LOTS ? ` (최대 ${MAX_LOTS}장)` : ""}`);
    }

    render(animate) {
      if (!this.lots.length) { this.stage.replaceChildren(el("div", { class: "team-empty muted" }, "리스트에 제비 내용을 넣어 주세요. 예: 당첨*1, 꽝*9")); this.cards = []; return; }
      this.cards = this.lots.map((lot, i) => el("button", {
        type: "button",
        class: `lot${lot.open ? " open" : ""}${lot.open && lot.label !== LOSE ? " hit" : ""}`,
        disabled: lot.open, title: lot.open ? lot.label : `${i + 1}번 제비`,
        onclick: () => this.pick(i),
      }, el("span", { class: "lot-no" }, i + 1), el("span", { class: "lot-label" }, lot.open ? lot.label : "?")));
      this.stage.replaceChildren(el("div", { class: `lots-grid${animate ? " shuffling" : ""}` }, this.cards));
    }

    pick(i) {
      if (this.busy || this.lots[i].open) return;
      this.ui.requestDraw(() => this.open(i));
    }

    open(i) {
      const lot = this.lots[i];
      this.busy = true;
      this.cards[i].classList.add("flipping");
      return new Promise((resolve) => setTimeout(() => {
        lot.open = true;
        this.busy = false;
        this.render(false);
        this.updateStatus();
        this.ui.tick();
        resolve({ name: lot.label, lot: i + 1, lose: lot.label === LOSE, noPool: true });
      }, 700));
    }

    destroy() {}
  }

  const api = { Ladder, Lots, makeRungs, tracePath, lotsFromEntries, LOSE };
  if (root.DrawEngines) Object.assign(root.DrawEngines, api);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
