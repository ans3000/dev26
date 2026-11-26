/* 추첨 화면: 명단 관리, 엔진 전환, 당첨자 기록, 중복 당첨 방지. */
(function () {
  "use strict";
  const { el, $, $$, store, toast, weightedPick } = Common;
  const Engines = DrawEngines;
  const SAVE_KEY = "draw-v1";
  const ENGINE_CLASSES = { wheel: Engines.Wheel, garapon: Engines.Garapon, slot: Engines.Slot, pinball: Engines.Pinball, team: Engines.TeamMaker };

  const saved = store.get(SAVE_KEY, {});
  const state = {
    entries: saved.entries || DrawParse.parseText("아미야, 켈시, 엑시아, 텍사스, 스카디, 첸, 이프리트, 사리아"),
    winners: saved.winners || [],
    noDup: saved.noDup ?? true,
    sound: saved.sound ?? false,
    engineKey: saved.engineKey || "wheel",
    engine: null,
    busy: false,
  };
  const save = () => store.set(SAVE_KEY, {
    entries: state.entries, winners: state.winners, noDup: state.noDup, sound: state.sound, engineKey: state.engineKey,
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
    // 팀 나누기: 명단 전체를 쓴다(결과 리스트에는 남기지 않음)
    allEntries: () => state.entries,
  };

  // ---------- 그리기 ----------
  const MAX_ROWS = 1000; // 줄마다 입력칸이 있어 너무 많으면 화면이 느려진다

  /** 명단 = 하나의 목록. 줄마다 이름·추첨공을 바로 고치고 ×로 뺀다. */
  function renderEntries() {
    const won = new Set(state.winners.map((w) => w.name));
    const total = state.entries.reduce((s, e) => s + e.weight, 0);
    // 팀 나누기는 한 사람 = 한 명이고 모두가 들어가므로 추첨공 개수·중복 당첨 방지가 필요 없다
    const teamMode = Boolean(state.engine && state.engine.isTeam);
    $("#entryCount").textContent = teamMode ? `${state.entries.length}명`
      : `${state.entries.length}명 · 추첨공 ${total}개 · 남은 ${remaining().length}명`;
    document.body.classList.toggle("team-mode", teamMode); // 설명도 탭에 맞는 것만 보이게
    $("#addWeight").classList.toggle("hidden", teamMode);
    $("#noDup").closest("label").classList.toggle("hidden", teamMode);
    $("#resultPanel").classList.toggle("hidden", teamMode); // 팀 편성은 화면의 팀 카드가 곧 결과
    // 팀 나누기 탭에서만 티어 칸을 보여 준다
    const showTier = Boolean(state.engine && state.engine.showsTier);
    $("#entryList").classList.toggle("with-tier", showTier);
    $("#entryList").classList.toggle("team-mode", teamMode);
    const rows = state.entries.slice(0, MAX_ROWS).map((e, i) => {
      const nameInput = el("input", { type: "text", value: e.name, class: "nm", "aria-label": "이름" });
      nameInput.addEventListener("change", () => renameEntry(i, nameInput.value));
      const weightInput = el("input", { type: "number", min: "1", max: "10000", value: String(e.weight), title: "추첨공 개수", "aria-label": "추첨공 개수" });
      weightInput.addEventListener("change", () => setWeight(i, weightInput.value));
      let tierSelect = null;
      if (showTier) {
        tierSelect = el("select", { title: "티어(1이 가장 강함)", "aria-label": "티어" },
          el("option", { value: "" }, "-"), [1, 2, 3, 4, 5].map((t) => el("option", { value: t, selected: e.tier === t }, String(t))));
        tierSelect.addEventListener("change", () => setTier(i, tierSelect.value));
      }
      return el("li", { class: state.noDup && won.has(e.name) && !showTier ? "won" : "" },
        el("span", { class: "no" }, i + 1), nameInput, tierSelect, teamMode ? null : weightInput,
        el("button", { class: "del", type: "button", title: "빼기", onclick: () => removeEntry(i) }, "×"));
    });
    if (state.entries.length > MAX_ROWS) rows.push(el("li", { class: "empty" }, `… 외 ${state.entries.length - MAX_ROWS}명 (추첨에는 모두 들어갑니다)`));
    if (!rows.length) rows.push(el("li", { class: "empty" }, "명단이 비었습니다. 위 칸에 이름을 넣거나 파일을 올리세요."));
    $("#entryList").replaceChildren(...rows);
  }

  // ---------- 명단 편집 ----------
  function addEntries(entries, info) {
    state.entries = DrawParse.mergeEntries([...state.entries, ...entries.filter((e) => e.name)]);
    $("#parseInfo").textContent = info ? `${info} → ${entries.length}명 추가` : "";
    refreshAll();
  }
  function renameEntry(i, name) {
    const clean = name.trim();
    if (!clean) { removeEntry(i); return; }
    state.entries[i] = { ...state.entries[i], name: clean };
    state.entries = DrawParse.mergeEntries(state.entries); // 같은 이름이 되면 추첨공을 합친다
    refreshAll();
  }
  function setWeight(i, value) {
    state.entries[i] = { ...state.entries[i], weight: Math.max(1, Math.min(10000, Math.floor(Number(value) || 1))) };
    refreshAll();
  }
  function removeEntry(i) { state.entries.splice(i, 1); refreshAll(); }
  function setTier(i, value) {
    const { tier, ...rest } = state.entries[i];
    state.entries[i] = value ? { ...rest, tier: Number(value) } : rest;
    save();
  }

  /** 추가 칸의 글을 명단에 넣는다. "이름*3"이 아니면 옆 칸의 추첨공 개수를 쓴다. */
  function addFromText(text) {
    const weight = Math.max(1, Math.floor(Number($("#addWeight").value) || 1));
    const entries = DrawParse.parseText(text).map((e) => (e.weight > 1 ? e : { ...e, weight }));
    if (!entries.length) return;
    addEntries(entries, entries.length > 1 ? "붙여 넣은 글" : "");
    $("#addName").value = "";
  }

  /** 결과 리스트: 순번 · 이름 · 방식/시간 · ×. 핀볼 '끝까지 진행'이면 전체 순위를 펼쳐 볼 수 있다. */
  function renderWinners() {
    $("#resultCount").textContent = state.winners.length ? `${state.winners.length}건` : "";
    const rows = state.winners.map((w, i) => el("li", {},
      el("span", { class: "no" }, i + 1),
      el("span", { class: "nm" }, w.name),
      el("span", { class: "meta" }, `${w.method} · ${w.time}`),
      el("button", { class: "del", type: "button", title: "이 결과 지우기", onclick: () => removeResult(i) }, "×"),
      w.order ? el("details", {}, el("summary", {}, w.method === "팀 나누기" ? "팀 편성 보기" : `전체 순위 ${w.order.length}명`), el("ol", {}, w.order.map((n) => el("li", {}, n)))) : null));
    if (!rows.length) rows.push(el("li", { class: "empty" }, "아직 결과가 없습니다."));
    $("#winnerList").replaceChildren(...rows);
  }

  function removeResult(i) {
    if (state.busy) return;
    state.winners.splice(i, 1);
    refreshAll();
  }

  /** 엑셀에서 바로 열리게 BOM을 붙인 CSV로 내려받는다. */
  function downloadCsv() {
    if (!state.winners.length) { toast("결과가 없습니다"); return; }
    const quote = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [["순번", "이름", "방식", "시간", "전체 순위"].map(quote).join(",")]
      .concat(state.winners.map((w, i) => [i + 1, w.name, w.method, w.time, (w.order || []).join(" > ")].map(quote).join(",")));
    const blob = new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    window.Snapshot.download(blob, `추첨결과_${new Date().toISOString().slice(0, 10)}.csv`);
    toast("CSV를 저장했습니다");
  }

  /** 저장 버튼: 결과 이미지 미리보기 팝업에서 이미지 저장·복사 또는 CSV 저장을 고른다. */
  function openSaveDialog() {
    if (!state.winners.length) { toast("결과가 없습니다"); return; }
    const list = el("ol", { class: "snap-list" }, state.winners.map((w) =>
      el("li", {}, el("b", {}, w.name), el("span", {}, [w.method, w.time].filter(Boolean).join(" · ")))));
    window.Snapshot.openDialog({
      title: `추첨 결과 · ${state.winners.length}명`, filename: "추첨결과", width: 520,
      nodes: [el("section", { class: "panel" }, list)],
      extra: [{ label: "CSV 저장", onClick: downloadCsv }],
    });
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
    renderEntries(); // 티어 칸이 엔진에 따라 생기거나 사라진다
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
    if (!pool.length) { toast(state.entries.length ? "남은 참가자가 없습니다. 결과를 초기화하세요" : "명단을 먼저 넣어 주세요"); return; }
    state.busy = true;
    setControls("running");
    const preset = state.engineKey === "pinball" ? null : weightedPick(pool, (e) => e.weight);
    try {
      const result = await play(preset);
      const { name, order } = typeof result === "string" ? { name: result, order: null } : result;
      state.winners.push({ name, method: METHOD_LABEL[state.engineKey], time: new Date().toLocaleTimeString(), order: order || null });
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
    $("#addBtn").disabled = running;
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

  // ---------- 파일 ----------
  async function onFile(file) {
    try {
      const buffer = await file.arrayBuffer();
      const { entries, info } = await DrawParse.parseFile(file.name, buffer);
      if (!entries.length) { toast("파일에서 이름을 찾지 못했습니다"); return; }
      addEntries(entries, `${file.name}: ${info}`);
    } catch (err) {
      toast(err.message || "파일을 읽지 못했습니다");
    }
  }

  function bindEvents() {
    $("#noDup").checked = state.noDup;
    $("#sound").checked = state.sound;
    $("#addBtn").addEventListener("click", () => addFromText($("#addName").value));
    $("#addName").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); addFromText($("#addName").value); } });
    // 여러 줄을 붙여 넣으면(한 줄 입력칸은 줄바꿈을 지워 버려서) 바로 나눠서 넣는다
    $("#addName").addEventListener("paste", (e) => {
      const text = e.clipboardData.getData("text");
      if (/[\n\r\t]/.test(text)) { e.preventDefault(); addFromText(text); }
    });
    $("#clearNames").addEventListener("click", () => {
      if (state.entries.length && !confirm("명단을 전부 지울까요?")) return;
      state.entries = []; $("#parseInfo").textContent = ""; refreshAll();
    });
    $("#fileInput").addEventListener("change", (e) => { if (e.target.files[0]) onFile(e.target.files[0]); e.target.value = ""; });
    $("#noDup").addEventListener("change", (e) => { state.noDup = e.target.checked; refreshAll(); });
    $("#sound").addEventListener("change", (e) => { state.sound = e.target.checked; save(); });
    $("#resetWinners").addEventListener("click", () => {
      if (state.busy || !state.winners.length || !confirm("결과를 모두 지울까요? 모든 사람이 다시 추첨 대상이 됩니다.")) return;
      state.winners = []; refreshAll();
    });
    $("#saveWinners").addEventListener("click", openSaveDialog);
    $("#copyWinners").addEventListener("click", async () => {
      const text = state.winners.map((w, i) => `${i + 1}. ${w.name}`).join("\n");
      try { await navigator.clipboard.writeText(text); toast("결과 목록을 복사했습니다"); } catch { toast("복사하지 못했습니다"); }
    });
    $$("#engineTabs button").forEach((b) => b.addEventListener("click", () => {
      if (state.busy || b.dataset.engine === state.engineKey) return;
      // 다른 방식으로 넘어가면 결과를 비워 모두가 다시 추첨 대상이 되게 한다(방식마다 새로 시작)
      state.winners = [];
      state.engineKey = b.dataset.engine; mountEngine(); refreshAll();
    }));
    $("#startBtn").addEventListener("click", onStartButton);
    $("#closeModal").addEventListener("click", closeWinner);
    $("#winnerModal").addEventListener("click", (e) => { if (e.target.id === "winnerModal") closeWinner(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#winnerModal").classList.contains("hidden")) closeWinner(); });
  }

  bindEvents();
  mountEngine();
  refreshAll();
})();
