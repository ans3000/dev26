/* 추첨 화면: 명단 관리, 엔진 전환, 당첨자 기록, 중복 당첨 방지. */
(function () {
  "use strict";
  const { el, $, $$, store, toast, weightedPick } = Common;
  const Engines = DrawEngines;
  const SAVE_KEY = "draw-v1";
  const ENGINE_CLASSES = { wheel: Engines.Wheel, garapon: Engines.Garapon, slot: Engines.Slot, pinball: Engines.Pinball };

  const saved = store.get(SAVE_KEY, {});
  const state = {
    text: saved.text ?? "아미야\n켈시\n엑시아\n텍사스\n스카디\n첸\n이프리트\n사리아",
    entries: saved.entries || [],
    winners: saved.winners || [],
    noDup: saved.noDup ?? true,
    sound: saved.sound ?? false,
    engineKey: saved.engineKey || "wheel",
    engine: null,
    busy: false,
  };
  const save = () => store.set(SAVE_KEY, {
    text: state.text, entries: state.entries, winners: state.winners, noDup: state.noDup, sound: state.sound, engineKey: state.engineKey,
  });

  /** 아직 추첨 대상인 사람. 중복 방지가 켜져 있으면 당첨자를 뺀다. */
  function remaining() {
    if (!state.noDup) return state.entries;
    const won = new Set(state.winners.map((w) => w.name));
    return state.entries.filter((e) => !won.has(e.name));
  }

  // ---------- 효과음(작은 '틱' 소리) ----------
  let audio = null;
  let lastTick = 0;
  function tick() {
    if (!state.sound) return;
    const now = performance.now();
    if (now - lastTick < 45) return; // 너무 잦으면 소리가 뭉개진다
    lastTick = now;
    try {
      audio = audio || new AudioContext();
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.frequency.value = 1400;
      gain.gain.setValueAtTime(0.06, audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.05);
      osc.connect(gain).connect(audio.destination);
      osc.start(); osc.stop(audio.currentTime + 0.05);
    } catch { /* 오디오를 못 쓰는 환경은 조용히 넘어간다 */ }
  }
  // 엔진이 앱에 부탁하는 일: 소리, 상태 글, 그리고 가라폰처럼 버튼 없이 시작하는 추첨
  const ui = {
    tick,
    status: (text) => { $("#stageStatus").textContent = text; },
    requestDraw: (play) => runDraw(play) || Promise.resolve(),
  };

  // ---------- 그리기 ----------
  function renderEntries() {
    const won = new Set(state.winners.map((w) => w.name));
    const total = state.entries.reduce((s, e) => s + e.weight, 0);
    $("#entryCount").textContent = `${state.entries.length}명 · 추첨공 ${total}개 · 남은 인원 ${remaining().length}명`;
    $("#entryList").replaceChildren(...state.entries.slice(0, 2000).map((e) => el("li", { class: state.noDup && won.has(e.name) ? "won" : "" },
      e.name, e.weight > 1 ? el("span", { class: "w" }, `×${e.weight}`) : null)));
  }

  function renderWinners() {
    $("#winnerList").replaceChildren(...state.winners.map((w) => el("li", {}, w.name, el("small", {}, `${w.method} · ${w.time}`))));
  }

  const METHOD_LABEL = { wheel: "룰렛", garapon: "가라폰", slot: "슬롯머신", pinball: "핀볼" };

  function mountEngine() {
    if (state.engine) state.engine.destroy();
    $$("#engineTabs button").forEach((b) => b.classList.toggle("active", b.dataset.engine === state.engineKey));
    state.engine = new ENGINE_CLASSES[state.engineKey]($("#stage"), ui);
    $("#engineOptions").replaceChildren(...(state.engine.options ? state.engine.options() : []));
    $("#engineHelp").textContent = state.engine.help;
    state.engine.setEntries(remaining());
    setControls("idle");
    ui.status("");
  }

  function refreshAll() { save(); renderEntries(); renderWinners(); if (!state.busy) state.engine.setEntries(remaining()); }

  // ---------- 추첨 ----------
  /**
   * 추첨 한 번을 돌린다. play(preset)은 엔진의 연출을 시작하고 결과(이름 또는 {name, order})로 끝나는 Promise.
   * 핀볼은 물리로 정하고, 나머지는 가중치(추첨공 수) 비율로 먼저 뽑은 뒤 그 결과로 멈추는 연출을 한다.
   */
  async function runDraw(play) {
    if (state.busy) return;
    const pool = remaining();
    if (!pool.length) { toast(state.entries.length ? "남은 참가자가 없습니다. 당첨자를 초기화하세요" : "명단을 먼저 넣어 주세요"); return; }
    state.busy = true;
    setControls("running");
    const preset = state.engineKey === "pinball" ? null : weightedPick(pool, (e) => e.weight);
    try {
      const result = await play(preset);
      const { name, order } = typeof result === "string" ? { name: result, order: null } : result;
      state.winners.push({ name, method: METHOD_LABEL[state.engineKey], time: new Date().toLocaleTimeString() });
      save();
      renderWinners();
      renderEntries();
      showWinner(name, order);
    } finally {
      state.busy = false;
      setControls("idle");
    }
  }

  /** START 한 번: 돌기 시작. 다시 누르면(STOP) 멈추기 시작한다(룰렛·슬롯). */
  function onStartButton() {
    if (!state.busy) {
      state.engine.setEntries(remaining());
      runDraw((preset) => state.engine.start(preset));
      if (state.busy && state.engine.canStop) setControls("stoppable");
    } else if (state.engine.canStop) {
      state.engine.stop();
      setControls("running");
    }
  }

  function setControls(mode) {
    const start = $("#startBtn");
    start.classList.toggle("hidden", Boolean(state.engine.noButton));
    start.textContent = mode === "stoppable" ? "STOP" : "START";
    start.disabled = mode === "running";
    const running = mode !== "idle";
    $$("#engineTabs button").forEach((b) => { b.disabled = running; });
    $("#applyText").disabled = running;
    $("#fileInput").disabled = running;
  }

  // ---------- 당첨 팝업 + 꽃가루 ----------
  function showWinner(name, order) {
    $("#winnerName").textContent = name;
    // 핀볼 '끝까지 진행'이면 전체 순위도 보여 준다
    $("#orderList").classList.toggle("hidden", !order);
    $("#orderList").replaceChildren(...(order || []).map((n) => el("li", { class: n === name ? "win" : "" }, n)));
    $("#winnerModal").classList.remove("hidden");
    confetti();
    $("#closeModal").focus();
  }
  function closeWinner() {
    $("#winnerModal").classList.add("hidden");
    state.engine.setEntries(remaining());
  }

  function confetti() {
    const canvas = $("#confetti");
    const ctx = canvas.getContext("2d");
    canvas.width = innerWidth; canvas.height = innerHeight;
    const pieces = Array.from({ length: 160 }, () => ({
      x: innerWidth / 2, y: innerHeight / 2, vx: (Math.random() - 0.5) * 16, vy: Math.random() * -16 - 4,
      size: 5 + Math.random() * 6, color: `hsl(${Math.random() * 360} 85% 60%)`, spin: Math.random() * 6,
    }));
    let frame = 0;
    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const p of pieces) {
        p.vy += 0.35; p.x += p.vx; p.y += p.vy; p.vx *= 0.99; p.spin += 0.2;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.spin); ctx.fillStyle = p.color; ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2); ctx.restore();
      }
      if (++frame < 180 && !$("#winnerModal").classList.contains("hidden")) requestAnimationFrame(draw);
      else ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
    draw();
  }

  // ---------- 명단 입력 ----------
  function setEntries(entries, info) {
    state.entries = DrawParse.mergeEntries(entries.filter((e) => e.name));
    $("#parseInfo").textContent = info ? `${info} → ${state.entries.length}명` : "";
    refreshAll();
  }

  async function onFile(file) {
    try {
      const buffer = await file.arrayBuffer();
      const { entries, info } = await DrawParse.parseFile(file.name, buffer);
      if (!entries.length) { toast("파일에서 이름을 찾지 못했습니다"); return; }
      state.text = entries.map((e) => (e.weight > 1 ? `${e.name}*${e.weight}` : e.name)).join("\n");
      $("#nameInput").value = state.text;
      setEntries(entries, `${file.name}: ${info}`);
    } catch (err) {
      toast(err.message || "파일을 읽지 못했습니다");
    }
  }

  function bindEvents() {
    $("#nameInput").value = state.text;
    $("#noDup").checked = state.noDup;
    $("#sound").checked = state.sound;
    $("#applyText").addEventListener("click", () => {
      state.text = $("#nameInput").value;
      setEntries(DrawParse.parseText(state.text), "붙여 넣은 글");
    });
    $("#clearNames").addEventListener("click", () => { state.text = ""; $("#nameInput").value = ""; setEntries([], ""); });
    $("#fileInput").addEventListener("change", (e) => { if (e.target.files[0]) onFile(e.target.files[0]); e.target.value = ""; });
    $("#noDup").addEventListener("change", (e) => { state.noDup = e.target.checked; refreshAll(); });
    $("#sound").addEventListener("change", (e) => { state.sound = e.target.checked; save(); });
    $("#resetWinners").addEventListener("click", () => { if (!state.busy) { state.winners = []; refreshAll(); } });
    $("#copyWinners").addEventListener("click", async () => {
      const text = state.winners.map((w, i) => `${i + 1}. ${w.name}`).join("\n");
      try { await navigator.clipboard.writeText(text); toast("당첨자 목록을 복사했습니다"); } catch { toast("복사하지 못했습니다"); }
    });
    $$("#engineTabs button").forEach((b) => b.addEventListener("click", () => {
      if (state.busy) return;
      state.engineKey = b.dataset.engine; save(); mountEngine();
    }));
    $("#startBtn").addEventListener("click", onStartButton);
    $("#closeModal").addEventListener("click", closeWinner);
    $("#winnerModal").addEventListener("click", (e) => { if (e.target.id === "winnerModal") closeWinner(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#winnerModal").classList.contains("hidden")) closeWinner(); });
  }

  bindEvents();
  if (!state.entries.length) state.entries = DrawParse.mergeEntries(DrawParse.parseText(state.text));
  mountEngine();
  refreshAll();
})();
